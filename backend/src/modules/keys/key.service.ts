import { uuidv7 } from 'uuidv7';
import { createHash } from 'node:crypto';
import { StatusCodes } from 'http-status-codes';

import { CustomError, Logger } from '@shared';
import { IKeyProvider, IProviderKey, IProviderKeyVersion, issueCertificate } from '@core/sign';
import {
    IKeyAuditInput,
    IKeyContext,
    IKeyRepository,
    IKeyVersionRecord,
    IKeyVersionView,
    IPublicKeyBundle,
    RevokeReason,
} from './key.types';

export interface IKeyServiceDeps {
    repository: IKeyRepository;
    provider: IKeyProvider;
    newId?: () => string;
    now?: () => Date;
}

/** Same derivation the auth module uses for session refs: the raw session ID is never stored. */
const hashSessionId = (sessionId: string): string =>
    createHash('sha256').update(sessionId).digest('base64url').slice(0, 22);

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const toView = (record: IKeyVersionRecord): IKeyVersionView => ({
    keyId: record.keyId,
    keyVersion: record.keyVersion,
    ...(record.name ? { name: record.name } : {}),
    ...(record.tags?.length ? { tags: record.tags } : {}),
    status: record.status,
    publicKey: record.publicKey,
    createdAt: record.createdAt,
    ...(record.retiredAt ? { retiredAt: record.retiredAt } : {}),
    ...(record.revokedAt ? { revokedAt: record.revokedAt } : {}),
});

const toBundle = (record: IKeyVersionRecord): IPublicKeyBundle => ({
    keyId: record.keyId,
    keyVersion: record.keyVersion,
    algorithm: 'ed25519',
    publicKey: record.publicKey,
    status: record.status,
    ...(record.retiredAt ? { retiredAt: record.retiredAt } : {}),
    ...(record.revokedAt ? { revokedAt: record.revokedAt } : {}),
    certificate: record.certificate,
});

export const createKeyService = (deps: IKeyServiceDeps) => {
    const { repository, provider } = deps;
    const newId = deps.newId ?? uuidv7;
    const now = deps.now ?? (() => new Date());

    /** Any failure from the signing backend becomes a non-operational 503; details go to the log only. */
    const callProvider = async <T>(operation: string, run: () => Promise<T>): Promise<T> => {
        try {
            return await run();
        } catch (error) {
            Logger.error(`Signing key operation failed: ${operation}`, { error: errorMessage(error) });
            throw new CustomError('Signing service unavailable', StatusCodes.SERVICE_UNAVAILABLE, false);
        }
    };

    const latestVersionOf = (key: IProviderKey): IProviderKeyVersion => {
        const latest = key.versions.find((version) => version.version === key.latestVersion);
        if (!latest) {
            Logger.error('Signing backend returned a key without its latest version', {});
            throw new CustomError('Signing service unavailable', StatusCodes.SERVICE_UNAVAILABLE, false);
        }
        return latest;
    };

    /** Audit failures are logged loudly but never undo an operation that already happened. */
    const audit = async (
        ctx: IKeyContext,
        input: Pick<IKeyAuditInput, 'keyId' | 'keyVersion' | 'action' | 'reason' | 'newKeyVersion'>,
    ): Promise<void> => {
        try {
            await repository.addAuditEvent({
                userId: ctx.userId,
                sessionRef: hashSessionId(ctx.sessionId),
                ip: ctx.ip,
                userAgent: ctx.userAgent,
                ...input,
            });
        } catch (error) {
            Logger.error('Failed to write key audit event', { action: input.action, error: errorMessage(error) });
        }
    };

    const certify = (userId: string, keyId: string, version: IProviderKeyVersion) =>
        callProvider('issueCertificate', () =>
            issueCertificate(provider, {
                certificateId: newId(),
                userId,
                keyId,
                keyVersion: version.version,
                publicKey: version.publicKey,
                createdAt: now(),
            }),
        );

    const MAX_ACTIVE_KEYS_PER_USER = 25;

    /**
     * Creates a brand-new signing key (keyId) in the backend, certifies it, and inserts its v1 record.
     */
    const createNewKey = async (
        ctx: IKeyContext,
        options?: { name?: string; tags?: string[] },
    ): Promise<IKeyVersionRecord> => {
        const keyId = newId();
        const key = await callProvider('ensureUserKey', () => provider.ensureUserKey(keyId));
        const version = latestVersionOf(key);
        const certificate = await certify(ctx.userId, keyId, version);

        const inserted = await repository.insertVersion({
            keyId,
            userId: ctx.userId,
            ...(ctx.orgId ? { orgId: ctx.orgId } : {}),
            keyVersion: version.version,
            ...(options?.name ? { name: options.name } : {}),
            ...(options?.tags?.length ? { tags: options.tags } : {}),
            publicKey: version.publicKey,
            certificate,
        });

        if (!inserted) {
            throw new CustomError('Could not create the signing key; try again', StatusCodes.CONFLICT);
        }

        await audit(ctx, { keyId, keyVersion: inserted.keyVersion, action: 'key.created' });
        Logger.info('Signing key created', { userId: ctx.userId, keyId });
        return inserted;
    };

    /**
     * Replaces the active version with a new one (rotation or revocation). Order matters:
     * backend rotation and certificate first, then retire the old version (conditional on it
     * still being active, so only one concurrent caller wins), then insert the new one.
     */
    const replaceActiveVersion = async (
        ctx: IKeyContext,
        active: IKeyVersionRecord,
        mode: 'rotate' | 'revoke',
        reason?: RevokeReason,
    ): Promise<{ old: IKeyVersionRecord; created: IKeyVersionRecord }> => {
        const key = await callProvider('rotateUserKey', () => provider.rotateUserKey(active.keyId));
        const version = latestVersionOf(key);
        const certificate = await certify(ctx.userId, active.keyId, version);

        const old = await repository.transitionFromActive(
            active.keyVersionId,
            mode === 'revoke' ? 'revoked' : 'retired',
            reason,
        );
        if (!old) {
            throw new CustomError('Signing key was changed by another request; try again', StatusCodes.CONFLICT);
        }

        // After a failed insert a rotation is undone (the old key is active again). A revocation is NOT
        // undone: the key stays revoked, and the next signing request creates a fresh key.
        const undoIfRotation = async (): Promise<void> => {
            if (mode !== 'rotate') return;
            try {
                await repository.restoreActive(old.keyVersionId);
            } catch (error) {
                Logger.error('Could not restore the active key after a failed rotation', {
                    userId: ctx.userId,
                    error: errorMessage(error),
                });
            }
        };

        let created: IKeyVersionRecord | null;
        try {
            created = await repository.insertVersion({
                keyId: active.keyId,
                userId: ctx.userId,
                ...(active.orgId ? { orgId: active.orgId } : {}),
                keyVersion: version.version,
                ...(active.name ? { name: active.name } : {}),
                ...(active.tags?.length ? { tags: active.tags } : {}),
                publicKey: version.publicKey,
                certificate,
            });
        } catch (error) {
            await undoIfRotation();
            throw error;
        }
        if (!created) {
            await undoIfRotation();
            throw new CustomError('Signing key was changed by another request; try again', StatusCodes.CONFLICT);
        }

        await audit(ctx, {
            keyId: active.keyId,
            keyVersion: old.keyVersion,
            newKeyVersion: created.keyVersion,
            action: mode === 'revoke' ? 'key.revoked' : 'key.rotated',
            ...(reason ? { reason } : {}),
        });
        Logger.info(mode === 'revoke' ? 'Signing key revoked and replaced' : 'Signing key rotated', {
            userId: ctx.userId,
            keyId: active.keyId,
            newKeyVersion: created.keyVersion,
        });
        return { old, created };
    };

    return {
        /**
         * Returns the requested active signing key (or the most recent active key if keyId is omitted).
         * When no keyId is specified and the user has no active keys yet, creates a default first key.
         */
        async getActiveSigningKey(ctx: IKeyContext, keyId?: string): Promise<IKeyVersionRecord> {
            if (keyId) {
                const selected = await repository.findActiveByUser(ctx.userId, keyId, ctx.orgId);
                if (!selected) {
                    throw new CustomError('Selected signing key is not active or not found', StatusCodes.BAD_REQUEST);
                }
                return selected;
            }
            return (
                (await repository.findActiveByUser(ctx.userId, undefined, ctx.orgId)) ??
                (await createNewKey(ctx, { name: ctx.orgId ? 'Organisation signing key' : 'Default signing key' }))
            );
        },

        /** Creates a brand-new active signing key with optional custom name and tags. */
        async createKey(
            ctx: IKeyContext,
            options?: { name?: string; tags?: string[] },
        ): Promise<IKeyVersionView> {
            const activeKeys = await repository.listActiveByUser(ctx.userId, ctx.orgId);
            if (activeKeys.length >= MAX_ACTIVE_KEYS_PER_USER) {
                throw new CustomError(
                    `Maximum of ${MAX_ACTIVE_KEYS_PER_USER} active signing keys reached`,
                    StatusCodes.BAD_REQUEST,
                );
            }
            const created = await createNewKey(ctx, options);
            return toView(created);
        },

        /** Updates custom name and/or tags on a user's or org's key. */
        async updateKeyMetadata(
            ctx: IKeyContext,
            keyId: string,
            metadata: { name?: string; tags?: string[] },
        ): Promise<IKeyVersionView> {
            const updated = await repository.updateKeyMetadata(ctx.userId, keyId, metadata, ctx.orgId);
            if (!updated) {
                throw new CustomError('Signing key not found', StatusCodes.NOT_FOUND);
            }
            await audit(ctx, { keyId, keyVersion: updated.keyVersion, action: 'key.updated' });
            return toView(updated);
        },

        /** Rotates the specified (or latest active) key. With no key yet and no keyId, creates the first one. */
        async rotateKey(ctx: IKeyContext, keyId?: string): Promise<{ key: IKeyVersionView; created: boolean }> {
            const active = await repository.findActiveByUser(ctx.userId, keyId, ctx.orgId);
            if (!active) {
                if (keyId) throw new CustomError('Signing key not found or not active', StatusCodes.NOT_FOUND);
                return {
                    key: toView(
                        await createNewKey(ctx, { name: ctx.orgId ? 'Organisation signing key' : 'Default signing key' }),
                    ),
                    created: true,
                };
            }

            const { created } = await replaceActiveVersion(ctx, active, 'rotate');
            return { key: toView(created), created: false };
        },

        /** Revokes the specified (or latest active) key version and immediately replaces it, so signing keeps working. */
        async revokeActiveKey(
            ctx: IKeyContext,
            reason: RevokeReason,
            keyId?: string,
        ): Promise<{ revoked: IKeyVersionView; active: IKeyVersionView }> {
            const active = await repository.findActiveByUser(ctx.userId, keyId, ctx.orgId);
            if (!active) throw new CustomError('No signing key to revoke', StatusCodes.NOT_FOUND);

            const { old, created } = await replaceActiveVersion(ctx, active, 'revoke', reason);
            return { revoked: toView(old), active: toView(created) };
        },

        async listKeyVersions(userId: string, orgId?: string): Promise<IKeyVersionView[]> {
            return (await repository.listByUser(userId, orgId)).map(toView);
        },

        /** Public lookup for external verifiers. Null if the key version doesn't exist. */
        async getPublicKeyBundle(keyId: string, keyVersion: number): Promise<IPublicKeyBundle | null> {
            const record = await repository.findVersion(keyId, keyVersion);
            return record ? toBundle(record) : null;
        },
    };
};

export type IKeyService = ReturnType<typeof createKeyService>;
