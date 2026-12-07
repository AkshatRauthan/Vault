import { StatusCodes } from 'http-status-codes';

import { manifestSigningBytes } from '@core/sign';
import { CustomError, Logger } from '@shared';
import { OpenBaoKeyProvider } from '@vault/infra/openbao';
import { MailService } from '@vault/infra/mail';
import { DocumentRepository } from '@vault/modules/document';
import { KeyService, type IKeyContext } from '@vault/modules/keys';
import { OrganisationService } from '@vault/modules/organisation';
import { ProofRepository } from '@vault/modules/proof';
import { UsersService, type IPublicUser } from '@vault/modules/user';

import { CosignRepository } from './cosign.repository';
import type { ISignatureRequestDoc } from './cosign.model';
import type { IPublicCoSignature, ISignatureRequestView } from './cosign.types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const resolveUserByIdentifier = async (identifier: string): Promise<IPublicUser | null> => {
    const clean = identifier.trim().replace(/^@/, '');
    if (UUID_RE.test(clean)) {
        return UsersService.findUserById(clean);
    }
    const creds = await UsersService.findCredentialsByIdentifier(clean);
    return creds ? creds.user : null;
};

const hydrateRequests = async (rows: ISignatureRequestDoc[]): Promise<ISignatureRequestView[]> => {
    if (rows.length === 0) return [];
    const userIds = [...new Set(rows.flatMap((r) => [r.requestedByUserId, r.signerUserId]))];
    const docIds = [...new Set(rows.map((r) => r.documentId))];

    const [users, docs] = await Promise.all([
        Promise.all(userIds.map((id) => UsersService.findUserById(id))),
        Promise.all(docIds.map((id) => DocumentRepository.findDocumentById(id))),
    ]);

    const userMap = new Map(users.filter((u): u is IPublicUser => u !== null).map((u) => [u.userId, u]));
    const docMap = new Map(docs.filter((d): d is NonNullable<typeof d> => d !== null).map((d) => [d.documentId, d]));

    return rows.map((r) => {
        const reqUser = userMap.get(r.requestedByUserId);
        const signer = userMap.get(r.signerUserId);
        const doc = docMap.get(r.documentId);
        return {
            requestId: r._id,
            documentId: r.documentId,
            versionId: r.versionId,
            orgId: r.orgId,
            ...(doc ? { documentName: doc.displayName } : {}),
            requestedByUserId: r.requestedByUserId,
            requestedByName: reqUser?.name ?? 'Unknown user',
            requestedByTag: reqUser?.tag ?? 'unknown',
            signerUserId: r.signerUserId,
            signerName: signer?.name ?? 'Unknown user',
            signerTag: signer?.tag ?? 'unknown',
            ...(signer?.avatarUrl ? { signerAvatarUrl: signer.avatarUrl } : {}),
            status: r.status,
            ...(r.note ? { note: r.note } : {}),
            ...(r.keyId ? { keyId: r.keyId } : {}),
            ...(r.keyVersion !== undefined ? { keyVersion: r.keyVersion } : {}),
            ...(r.signedAt ? { signedAt: r.signedAt } : {}),
            ...(r.declinedAt ? { declinedAt: r.declinedAt } : {}),
            ...(r.expiresAt ? { expiresAt: r.expiresAt } : {}),
            ...(r.lastRemindedAt ? { lastRemindedAt: r.lastRemindedAt } : {}),
            createdAt: r.createdAt,
        };
    });
};

export const CosignService = {
    async createRequest(
        requesterUserId: string,
        input: { documentId: string; versionId: string; identifier: string; note?: string; expiresAt?: Date },
    ): Promise<ISignatureRequestView> {
        const [document, version] = await Promise.all([
            DocumentRepository.findDocumentById(input.documentId),
            DocumentRepository.findVersionById(input.documentId, input.versionId),
        ]);
        if (!document || !version) {
            throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);
        }
        if (!document.orgId) {
            throw new CustomError('Co-signing is currently available for organisation documents only', StatusCodes.BAD_REQUEST);
        }

        await OrganisationService.requireRole(document.orgId, requesterUserId, ['owner', 'admin', 'member']);

        const targetUser = await resolveUserByIdentifier(input.identifier);
        if (!targetUser) {
            throw new CustomError('Target user not found', StatusCodes.NOT_FOUND);
        }
        if (targetUser.userId === requesterUserId) {
            throw new CustomError('You cannot request a co-signature from yourself', StatusCodes.BAD_REQUEST);
        }

        const isOrgMember = await OrganisationService.isMember(document.orgId, targetUser.userId);
        if (!isOrgMember) {
            throw new CustomError('Target user must be a member of this organisation', StatusCodes.BAD_REQUEST);
        }

        const existing = await CosignRepository.findByVersionAndSigner(input.versionId, targetUser.userId);
        if (existing) {
            if (existing.status === 'signed') {
                throw new CustomError('This member has already co-signed this version', StatusCodes.CONFLICT);
            }
            if (existing.status === 'pending') {
                throw new CustomError('A co-signature request is already pending for this member', StatusCodes.CONFLICT);
            }
            // If previously declined/revoked, remove old row before re-creating
            await CosignRepository.deletePending(existing._id);
        }

        const created = await CosignRepository.createRequest({
            documentId: input.documentId,
            versionId: input.versionId,
            orgId: document.orgId,
            requestedByUserId: requesterUserId,
            signerUserId: targetUser.userId,
            ...(input.note ? { note: input.note } : {}),
            ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
        });

        Logger.info('Co-signature requested', {
            requestId: created._id,
            documentId: input.documentId,
            versionId: input.versionId,
            orgId: document.orgId,
            signerUserId: targetUser.userId,
        });

        await OrganisationService.recordAudit({
            orgId: document.orgId,
            actorUserId: requesterUserId,
            action: 'cosign.requested',
            targetId: input.versionId,
            detail: `Requested @${targetUser.tag} on ${document.displayName} (v${version.versionNumber})`,
        });

        const [view] = await hydrateRequests([created]);
        return view;
    },

    async listInbox(userId: string): Promise<ISignatureRequestView[]> {
        const rows = await CosignRepository.listInbox(userId);
        return hydrateRequests(rows);
    },

    async listForVersion(documentId: string, versionId: string, userId: string): Promise<ISignatureRequestView[]> {
        const version = await DocumentRepository.findVersionById(documentId, versionId);
        if (!version) throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);
        if (version.orgId) {
            await OrganisationService.requireRole(version.orgId, userId, ['owner', 'admin', 'member', 'viewer']);
        } else if (version.ownerId !== userId) {
            throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);
        }
        const rows = await CosignRepository.listByVersion(versionId);
        return hydrateRequests(rows);
    },

    async remindRequest(requestId: string, actorUserId: string): Promise<ISignatureRequestView> {
        const reqRow = await CosignRepository.findById(requestId);
        if (!reqRow) throw new CustomError('Signature request not found', StatusCodes.NOT_FOUND);
        if (reqRow.status !== 'pending') {
            throw new CustomError('Only pending signature requests can be reminded', StatusCodes.BAD_REQUEST);
        }
        await OrganisationService.requireRole(reqRow.orgId, actorUserId, ['owner', 'admin', 'member']);
        const [doc, actor, signer] = await Promise.all([
            DocumentRepository.findDocumentById(reqRow.documentId),
            UsersService.findUserById(actorUserId),
            UsersService.findUserById(reqRow.signerUserId),
        ]);
        if (signer?.email) {
            await MailService.sendCosignReminderEmail({
                to: signer.email,
                signerName: signer.name,
                requesterName: actor?.name ?? 'A teammate',
                documentName: doc?.displayName ?? 'Organisation document',
                ...(reqRow.note ? { note: reqRow.note } : {}),
                ...(reqRow.expiresAt ? { expiresAt: reqRow.expiresAt } : {}),
            });
        }
        const updated = (await CosignRepository.touchReminded(requestId)) ?? reqRow;
        const [view] = await hydrateRequests([updated]);
        return view;
    },

    async signRequest(requestId: string, keyCtx: IKeyContext): Promise<ISignatureRequestView> {
        const reqDoc = await CosignRepository.findById(requestId);
        if (!reqDoc || reqDoc.signerUserId !== keyCtx.userId) {
            throw new CustomError('Signature request not found', StatusCodes.NOT_FOUND);
        }
        if (reqDoc.status !== 'pending') {
            throw new CustomError(`Signature request is already ${reqDoc.status}`, StatusCodes.CONFLICT);
        }

        const isMember = await OrganisationService.isMember(reqDoc.orgId, keyCtx.userId);
        if (!isMember) {
            throw new CustomError('You are no longer a member of this organisation', StatusCodes.FORBIDDEN);
        }

        const proof = await ProofRepository.findProofByVersion(reqDoc.versionId);
        if (!proof) throw new CustomError('Proof not found for this version', StatusCodes.NOT_FOUND);

        // Co-signers always sign with their personal Ed25519 key for individual accountability.
        const personalKeyCtx: IKeyContext = {
            userId: keyCtx.userId,
            sessionId: keyCtx.sessionId,
            ip: keyCtx.ip,
            userAgent: keyCtx.userAgent,
        };
        const activeKey = await KeyService.getActiveSigningKey(personalKeyCtx);
        const signingBytes = manifestSigningBytes(proof.manifest);
        const signatureBuf = await OpenBaoKeyProvider.signWithUserKey(activeKey.keyId, activeKey.keyVersion, signingBytes);
        const signature = signatureBuf.toString('base64');
        const signedAt = new Date();

        const updated = await CosignRepository.markSigned(requestId, keyCtx.userId, {
            keyId: activeKey.keyId,
            keyVersion: activeKey.keyVersion,
            signature,
            certificate: activeKey.certificate,
            signedAt,
        });
        if (!updated) {
            throw new CustomError('Signature request could not be completed', StatusCodes.CONFLICT);
        }

        Logger.info('Co-signature completed', {
            requestId,
            documentId: reqDoc.documentId,
            versionId: reqDoc.versionId,
            signerUserId: keyCtx.userId,
            keyId: activeKey.keyId,
        });

        await OrganisationService.recordAudit({
            orgId: reqDoc.orgId,
            actorUserId: keyCtx.userId,
            action: 'cosign.signed',
            targetId: reqDoc.versionId,
        });

        const [view] = await hydrateRequests([updated]);
        return view;
    },

    async declineRequest(requestId: string, userId: string): Promise<ISignatureRequestView> {
        const reqDoc = await CosignRepository.findById(requestId);
        if (!reqDoc || reqDoc.signerUserId !== userId) {
            throw new CustomError('Signature request not found', StatusCodes.NOT_FOUND);
        }
        if (reqDoc.status !== 'pending') {
            throw new CustomError(`Signature request is already ${reqDoc.status}`, StatusCodes.CONFLICT);
        }
        const updated = await CosignRepository.markDeclined(requestId, userId);
        if (!updated) throw new CustomError('Signature request could not be declined', StatusCodes.CONFLICT);

        await OrganisationService.recordAudit({
            orgId: reqDoc.orgId,
            actorUserId: userId,
            action: 'cosign.declined',
            targetId: reqDoc.versionId,
        });

        const [view] = await hydrateRequests([updated]);
        return view;
    },

    async cancelRequest(requestId: string, userId: string): Promise<void> {
        const reqDoc = await CosignRepository.findById(requestId);
        if (!reqDoc) throw new CustomError('Signature request not found', StatusCodes.NOT_FOUND);
        if (reqDoc.requestedByUserId !== userId) {
            await OrganisationService.requireRole(reqDoc.orgId, userId, ['owner', 'admin']);
        }
        const deleted = await CosignRepository.deletePending(requestId);
        if (!deleted) throw new CustomError('Only pending signature requests can be cancelled', StatusCodes.BAD_REQUEST);
    },

    async listPublicCoSignatures(versionId: string): Promise<IPublicCoSignature[]> {
        const signed = await CosignRepository.listSignedByVersion(versionId);
        if (signed.length === 0) return [];
        const users = await Promise.all(signed.map((s) => UsersService.findUserById(s.signerUserId)));
        return signed
            .filter((s) => Boolean(s.signature && s.certificate && s.keyId && s.keyVersion && s.signedAt))
            .map((s, idx) => {
                const u = users[idx];
                return {
                    coSignatureId: s._id,
                    signerUserId: s.signerUserId,
                    signerName: u?.name ?? 'Unknown user',
                    signerTag: u?.tag ?? 'unknown',
                    ...(u?.avatarUrl ? { signerAvatarUrl: u.avatarUrl } : {}),
                    keyId: s.keyId!,
                    keyVersion: s.keyVersion!,
                    signature: s.signature!,
                    certificate: s.certificate!,
                    signedAt: s.signedAt!.toISOString(),
                };
            });
    },
};
