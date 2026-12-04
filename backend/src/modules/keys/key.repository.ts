import { KeyAuditModel } from './key-audit.model';
import { IKeyVersionDoc, KeyVersionModel } from './key.model';
import { IKeyAuditInput, IKeyRepository, IKeyVersionRecord, INewKeyVersion, RevokeReason } from './key.types';

const MONGO_DUPLICATE_KEY_CODE = 11000;

const isDuplicateKeyError = (error: unknown): boolean =>
    typeof error === 'object' && error !== null && (error as { code?: number }).code === MONGO_DUPLICATE_KEY_CODE;

let legacyIndexChecked = false;
/** Drops the legacy single-active-key-per-user index if it still exists on an existing database. */
const ensureMultiKeyIndex = async (): Promise<void> => {
    if (legacyIndexChecked) return;
    legacyIndexChecked = true;
    try {
        await KeyVersionModel.collection.dropIndex('one_active_key_per_user');
    } catch {
        // Index does not exist or collection not created yet; safe to ignore.
    }
};

/** Plain objects out, so the service never touches Mongoose documents. */
const toRecord = (doc: IKeyVersionDoc): IKeyVersionRecord => ({
    keyVersionId: doc.keyVersionId,
    keyId: doc.keyId,
    userId: doc.userId,
    keyVersion: doc.keyVersion,
    ...(doc.name ? { name: doc.name } : {}),
    ...(doc.tags?.length ? { tags: doc.tags } : {}),
    publicKey: doc.publicKey,
    status: doc.status,
    certificate: doc.certificate,
    createdAt: doc.createdAt,
    ...(doc.retiredAt ? { retiredAt: doc.retiredAt } : {}),
    ...(doc.revokedAt ? { revokedAt: doc.revokedAt } : {}),
    ...(doc.revokeReason ? { revokeReason: doc.revokeReason } : {}),
});

/** Filters use _id (the stored field behind the keyVersionId alias): Mongoose doesn't translate aliases in filters. */
export const KeyRepository: IKeyRepository = {
    async findActiveByUser(userId: string, keyId?: string): Promise<IKeyVersionRecord | null> {
        const filter: Record<string, unknown> = { userId, status: 'active' };
        if (keyId) filter.keyId = keyId;
        const doc = await KeyVersionModel.findOne(filter).sort({ createdAt: -1 }).exec();
        return doc ? toRecord(doc) : null;
    },

    async listActiveByUser(userId: string): Promise<IKeyVersionRecord[]> {
        const docs = await KeyVersionModel.find({ userId, status: 'active' }).sort({ createdAt: -1 }).exec();
        return docs.map(toRecord);
    },

    async findVersion(keyId: string, keyVersion: number): Promise<IKeyVersionRecord | null> {
        const doc = await KeyVersionModel.findOne({ keyId, keyVersion }).exec();
        return doc ? toRecord(doc) : null;
    },

    async listByUser(userId: string): Promise<IKeyVersionRecord[]> {
        const docs = await KeyVersionModel.find({ userId }).sort({ createdAt: -1, keyVersion: -1 }).exec();
        return docs.map(toRecord);
    },

    async insertVersion(input: INewKeyVersion): Promise<IKeyVersionRecord | null> {
        await ensureMultiKeyIndex();
        try {
            return toRecord(await KeyVersionModel.create({ ...input, status: 'active' }));
        } catch (error) {
            if (isDuplicateKeyError(error)) return null;
            throw error;
        }
    },

    async updateKeyMetadata(
        userId: string,
        keyId: string,
        metadata: { name?: string; tags?: string[] },
    ): Promise<IKeyVersionRecord | null> {
        const setFields: Record<string, unknown> = {};
        const unsetFields: Record<string, unknown> = {};

        if (metadata.name !== undefined) {
            if (metadata.name) setFields.name = metadata.name;
            else unsetFields.name = 1;
        }
        if (metadata.tags !== undefined) {
            if (metadata.tags.length > 0) setFields.tags = metadata.tags;
            else unsetFields.tags = 1;
        }

        const updateOp: Record<string, unknown> = {};
        if (Object.keys(setFields).length > 0) updateOp.$set = setFields;
        if (Object.keys(unsetFields).length > 0) updateOp.$unset = unsetFields;

        if (Object.keys(updateOp).length > 0) {
            const res = await KeyVersionModel.updateMany({ userId, keyId }, updateOp).exec();
            if (res.matchedCount === 0) return null;
        }

        const active = await KeyVersionModel.findOne({ userId, keyId, status: 'active' }).exec();
        if (active) return toRecord(active);
        const latest = await KeyVersionModel.findOne({ userId, keyId }).sort({ keyVersion: -1 }).exec();
        return latest ? toRecord(latest) : null;
    },

    async transitionFromActive(
        keyVersionId: string,
        to: 'retired' | 'revoked',
        reason?: RevokeReason,
    ): Promise<IKeyVersionRecord | null> {
        const changes =
            to === 'retired'
                ? { status: 'retired' as const, retiredAt: new Date() }
                : { status: 'revoked' as const, revokedAt: new Date(), ...(reason ? { revokeReason: reason } : {}) };

        // Conditional on status: only one of several concurrent callers can move it.
        const doc = await KeyVersionModel.findOneAndUpdate(
            { _id: keyVersionId, status: 'active' },
            { $set: changes },
            { new: true },
        ).exec();
        return doc ? toRecord(doc) : null;
    },

    async restoreActive(keyVersionId: string): Promise<boolean> {
        const result = await KeyVersionModel.updateOne(
            { _id: keyVersionId, status: 'retired' },
            { $set: { status: 'active' }, $unset: { retiredAt: 1 } },
        ).exec();
        return result.matchedCount === 1;
    },

    async addAuditEvent(input: IKeyAuditInput): Promise<void> {
        await KeyAuditModel.create(input);
    },
};