import { StatusCodes } from 'http-status-codes';
import { Request, RequestHandler, Response } from 'express';

import { IKeyContext } from './key.types';
import { KeyService } from './key.instance';
import { OrganisationService } from '@vault/modules/organisation';
import { ISessionContext } from '../session';
import {
    CreateKeyBody,
    KeyIdParams,
    ListKeysQuery,
    PublicKeyParams,
    RevokeBody,
    RotateBody,
    UpdateKeyBody,
} from './key.schema';

type AsyncHandler = (req: Request, res: Response) => Promise<void>;

// Express 4 doesn't catch rejected promises, so forward them to the error handler.
const handle =
    (fn: AsyncHandler): RequestHandler =>
    (req, res, next) => {
        fn(req, res).catch(next);
    };

/** Routes using this sit behind requireSession, so req.session is always set. */
const keyContext = (req: Request, orgId?: string): IKeyContext => {
    const session = req.session as ISessionContext;
    return {
        userId: session.data.userId,
        ...(orgId ? { orgId } : {}),
        sessionId: session.id,
        ip: req.ip ?? 'unknown',
        userAgent: req.get('user-agent') ?? '',
    };
};

export const KeyController: Record<string, RequestHandler> = {
    create: handle(async (req, res) => {
        const { name, tags, orgId } = req.body as CreateKeyBody;
        const ctx = keyContext(req, orgId);
        if (orgId) await OrganisationService.requireRole(orgId, ctx.userId, ['owner', 'admin']);
        const key = await KeyService.createKey(ctx, {
            ...(name ? { name } : {}),
            ...(tags ? { tags } : {}),
        });
        if (orgId) {
            await OrganisationService.recordAudit({
                orgId,
                actorUserId: ctx.userId,
                action: 'key.created',
                targetId: key.keyId,
                detail: key.name || key.keyId,
            });
        }
        res.status(StatusCodes.CREATED).json({ key });
    }),

    updateMetadata: handle(async (req, res) => {
        const { keyId } = req.params as KeyIdParams;
        const { name, tags, orgId } = req.body as UpdateKeyBody;
        const ctx = keyContext(req, orgId);
        if (orgId) await OrganisationService.requireRole(orgId, ctx.userId, ['owner', 'admin']);
        const key = await KeyService.updateKeyMetadata(ctx, keyId, {
            ...(name !== undefined ? { name } : {}),
            ...(tags !== undefined ? { tags } : {}),
        });
        res.status(StatusCodes.OK).json({ key });
    }),

    /** 201 when this call created the user's/org's first key, 200 for a normal rotation. */
    rotate: handle(async (req, res) => {
        const { keyId, orgId } = (req.body ?? {}) as RotateBody;
        const ctx = keyContext(req, orgId);
        if (orgId) await OrganisationService.requireRole(orgId, ctx.userId, ['owner', 'admin']);
        const { key, created } = await KeyService.rotateKey(ctx, keyId);
        if (orgId) {
            await OrganisationService.recordAudit({
                orgId,
                actorUserId: ctx.userId,
                action: 'key.rotated',
                targetId: key.keyId,
                detail: `v${key.keyVersion}`,
            });
        }
        res.status(created ? StatusCodes.CREATED : StatusCodes.OK).json({ key });
    }),

    revoke: handle(async (req, res) => {
        const { reason, keyId, orgId } = req.body as RevokeBody;
        const ctx = keyContext(req, orgId);
        if (orgId) await OrganisationService.requireRole(orgId, ctx.userId, ['owner', 'admin']);
        const result = await KeyService.revokeActiveKey(ctx, reason, keyId);
        if (orgId) {
            await OrganisationService.recordAudit({
                orgId,
                actorUserId: ctx.userId,
                action: 'key.revoked',
                targetId: result.revoked.keyId,
                detail: `Reason: ${reason}`,
            });
        }
        res.status(StatusCodes.OK).json(result);
    }),

    listMine: handle(async (req, res) => {
        const { orgId } = req.query as ListKeysQuery;
        const userId = keyContext(req).userId;
        if (orgId) {
            await OrganisationService.requireRole(orgId, userId, ['owner', 'admin', 'member', 'viewer']);
        }
        const keys = await KeyService.listKeyVersions(userId, orgId);
        res.status(StatusCodes.OK).json({ keys });
    }),

    /** Public: no session. Lets an external verifier fetch a key version's public key and certificate. */
    getPublic: handle(async (req, res) => {
        const { keyId, keyVersion } = req.params as unknown as PublicKeyParams;
        const bundle = await KeyService.getPublicKeyBundle(keyId, keyVersion);
        if (!bundle) {
            res.status(StatusCodes.NOT_FOUND).json({ message: 'Key version not found' });
            return;
        }
        res.status(StatusCodes.OK).json(bundle);
    }),
};