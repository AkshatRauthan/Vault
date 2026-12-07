import multer from 'multer';
import { Request, RequestHandler, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { ZodError, ZodType } from 'zod';

import { CustomError } from '@shared';
import { PreflightConfig } from '@vault/config';

import { embedVaultProofInPdf, VAULT_EMBEDDED_PROOF_SCHEMA } from '@core/pdf';
import { DOCX_MEDIA_TYPE } from '@core/docx';
import { XLSX_MEDIA_TYPE } from '@core/xlsx';
import { PPTX_MEDIA_TYPE } from '@core/pptx';
import { embedVaultProofInZip } from '@core/ooxml/zip-proof';
import { ProofRepository } from '@vault/modules/proof';
import { downloadDocument } from '@vault/infra/storage';
import { CosignService } from '@vault/modules/cosign';
import { OrganisationService } from '@vault/modules/organisation';
import { ISessionContext } from '@vault/modules/session';

import { DocumentRepository } from './document.repository';
import { listVerificationEvents } from './verification-event.model';
import { DocumentService, DocumentVerifyService } from './document.instance';
import {
    documentParamsSchema,
    listDocumentsQuerySchema,
    updateLabelsBodySchema,
    uploadBodySchema,
    versionParamsSchema,
    type DocumentParams,
    type ListDocumentsQuery,
    type UpdateLabelsBody,
    type UploadBody,
    type VersionParams,
} from './document.schema';

type AsyncHandler = (req: Request, res: Response) => Promise<void>;

// Express 4 doesn't catch rejected promises, so forward them to the error handler.
const handle =
    (fn: AsyncHandler): RequestHandler =>
        (req, res, next) => {
            fn(req, res).catch(next);
        };

/** Routes using this sit behind requireSession, so req.session is always set. */
const session = (req: Request): ISessionContext => req.session as ISessionContext;

/**
 * The route-level `validate` middleware runs before multer, so req.body is still empty for multipart
 * requests at that point. Multipart fields and params/queries are therefore validated here instead,
 * after multer has populated req.body and req.file.
 */
const parse = <T>(schema: ZodType<T>, value: unknown): T => {
    try {
        return schema.parse(value);
    } catch (error) {
        if (error instanceof ZodError) {
            const message = error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
            throw new CustomError(message, StatusCodes.BAD_REQUEST);
        }
        throw error;
    }
};

const fileUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: PreflightConfig.maxFileSizeBytes },
}).single('file');

export const DocumentController: Record<string, RequestHandler> = {
    /** Parses the multipart body before DocumentController.upload runs. */
    uploadMiddleware: fileUpload as RequestHandler,

    upload: handle(async (req, res) => {
        if (!req.file) throw new CustomError('A file is required', StatusCodes.BAD_REQUEST);
        const body = parse(uploadBodySchema, req.body) as UploadBody;
        const s = session(req);

        const result = await DocumentService.upload({
            ownerId: s.data.userId,
            sessionId: s.id,
            ip: req.ip ?? 'unknown',
            userAgent: req.get('user-agent') ?? '',
            fileBuffer: req.file.buffer,
            ...(body.displayName ? { displayName: body.displayName } : {}),
            ...(body.documentId ? { documentId: body.documentId } : {}),
            ...(body.orgId ? { orgId: body.orgId } : {}),
            ...(body.labels ? { labels: body.labels } : {}),
            ...(body.keyId ? { keyId: body.keyId } : {}),
        });

        // A rejection is not a server error: the request was well-formed, the document just can't be
        // signed. 422 (not 400) reflects that, and the body always states the reason explicitly.
        res.status(result.accepted ? StatusCodes.CREATED : StatusCodes.UNPROCESSABLE_ENTITY).json(result);
    }),

    listMine: handle(async (req, res) => {
        const { orgId } = parse(listDocumentsQuerySchema, req.query) as ListDocumentsQuery;
        const userId = session(req).data.userId;
        if (orgId) {
            await OrganisationService.requireRole(orgId, userId, ['owner', 'admin', 'member', 'viewer']);
            const documents = await DocumentRepository.listDocumentsByOrg(orgId);
            res.status(StatusCodes.OK).json({ documents });
            return;
        }
        const documents = await DocumentRepository.listDocumentsByOwner(userId);
        res.status(StatusCodes.OK).json({ documents });
    }),

    listVersions: handle(async (req, res) => {
        const { documentId } = parse(documentParamsSchema, req.params) as DocumentParams;
        const document = await DocumentRepository.findDocumentById(documentId);
        if (!document) {
            throw new CustomError('Document not found', StatusCodes.NOT_FOUND);
        }
        const userId = session(req).data.userId;
        if (document.orgId) {
            await OrganisationService.requireRole(document.orgId, userId, ['owner', 'admin', 'member', 'viewer']);
        } else if (document.ownerId !== userId) {
            throw new CustomError('Document not found', StatusCodes.NOT_FOUND);
        }
        const versions = await DocumentRepository.listVersionsByDocument(documentId);
        res.status(StatusCodes.OK).json({ versions });
    }),

    updateLabels: handle(async (req, res) => {
        const { documentId, versionId } = parse(versionParamsSchema, req.params) as VersionParams;
        const { labels } = parse(updateLabelsBodySchema, req.body) as UpdateLabelsBody;
        const existing = await DocumentRepository.findVersionById(documentId, versionId);
        if (!existing) throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);
        const userId = session(req).data.userId;
        if (existing.orgId) {
            await OrganisationService.requireRole(existing.orgId, userId, ['owner', 'admin', 'member']);
        } else if (existing.ownerId !== userId) {
            throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);
        }
        const version = await DocumentRepository.updateVersionLabels(documentId, versionId, labels);
        if (!version) throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);
        res.status(StatusCodes.OK).json({ version });
    }),

    /**
     * Public: anyone holding this URL can retrieve the proof. The proof carries its own key certificate
     * and is self-verifying against the publicly pinned platform key (see /verify) — it needs no
     * session and no trust in this server beyond "this is the manifest and signature that were stored".
     */
    getProof: handle(async (req, res) => {
        const { documentId, versionId } = parse(versionParamsSchema, req.params) as VersionParams;
        const version = await DocumentRepository.findVersionById(documentId, versionId);
        if (!version) throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);

        const proof = await ProofRepository.findProofByVersion(versionId);
        if (!proof) throw new CustomError('Proof not found for this version', StatusCodes.NOT_FOUND);

        const [organisation, coSignatures] = await Promise.all([
            version.orgId ? OrganisationService.getPublicAttribution(version.orgId) : Promise.resolve(null),
            CosignService.listPublicCoSignatures(versionId),
        ]);

        res.status(StatusCodes.OK).json({
            manifest: proof.manifest,
            signature: proof.signature,
            certificate: proof.certificate,
            ...(organisation ? { organisation } : {}),
            ...(coSignatures.length > 0 ? { coSignatures } : {}),
        });
    }),

    download: handle(async (req, res) => {
        const { documentId, versionId } = parse(versionParamsSchema, req.params) as VersionParams;
        const version = await DocumentRepository.findVersionById(documentId, versionId);
        if (!version) {
            throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);
        }
        const userId = session(req).data.userId;
        if (version.orgId) {
            await OrganisationService.requireRole(version.orgId, userId, ['owner', 'admin', 'member', 'viewer']);
        } else if (version.ownerId !== userId) {
            throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);
        }
        if (!version.storageAvailable || !version.storagePath) {
            throw new CustomError('The original file is no longer available for download', StatusCodes.GONE);
        }

        const rawBytes = await downloadDocument(version.storagePath, version.sha256);
        let outputBytes = rawBytes;
        if (req.query.raw !== '1') {
            const [proof, segmentIndex, encryptedTextRecords, coSignatures] = await Promise.all([
                ProofRepository.findProofByVersion(versionId),
                ProofRepository.findSegmentIndexByVersion(versionId),
                ProofRepository.findEncryptedTextRecords(versionId),
                CosignService.listPublicCoSignatures(versionId),
            ]);
            if (proof && segmentIndex) {
                const payload = {
                    schema: VAULT_EMBEDDED_PROOF_SCHEMA,
                    documentId,
                    versionId,
                    manifest: proof.manifest,
                    signature: proof.signature,
                    certificate: proof.certificate,
                    segmentIndex: {
                        chunkCount: segmentIndex.chunkCount,
                        chunkSize: segmentIndex.chunkSize,
                        fileSize: segmentIndex.fileSize,
                        leavesBase64: segmentIndex.leaves.toString('base64'),
                    },
                    ...(encryptedTextRecords ? { encryptedTextRecords } : {}),
                    ...(coSignatures.length > 0
                        ? {
                              coSignatures: coSignatures.map((c) => ({
                                  coSignatureId: c.coSignatureId,
                                  signerUserId: c.signerUserId,
                                  keyId: c.keyId,
                                  keyVersion: c.keyVersion,
                                  signature: c.signature,
                                  certificate: c.certificate,
                                  signedAt: c.signedAt,
                              })),
                          }
                        : {}),
                };
                const isOoxml =
                    version.mediaType === DOCX_MEDIA_TYPE ||
                    version.mediaType === XLSX_MEDIA_TYPE ||
                    version.mediaType === PPTX_MEDIA_TYPE;
                outputBytes = isOoxml
                    ? embedVaultProofInZip(rawBytes, payload)
                    : embedVaultProofInPdf(rawBytes, payload);
            }
        }
        const ext =
            version.mediaType === DOCX_MEDIA_TYPE
                ? 'docx'
                : version.mediaType === XLSX_MEDIA_TYPE
                  ? 'xlsx'
                  : version.mediaType === PPTX_MEDIA_TYPE
                    ? 'pptx'
                    : 'pdf';
        res.set('Content-Type', version.mediaType);
        res.set('Content-Disposition', `attachment; filename="${documentId}-v${version.versionNumber}.${ext}"`);
        res.status(StatusCodes.OK).send(outputBytes);
    }),

    deleteDocument: handle(async (req, res) => {
        const { documentId } = parse(documentParamsSchema, req.params) as DocumentParams;
        const result = await DocumentService.deleteDocument(documentId, session(req).data.userId);
        res.status(StatusCodes.OK).json(result);
    }),

    deleteVersion: handle(async (req, res) => {
        const { documentId, versionId } = parse(versionParamsSchema, req.params) as VersionParams;
        const result = await DocumentService.deleteVersion(documentId, versionId, session(req).data.userId);
        res.status(StatusCodes.OK).json(result);
    }),

    listVerifications: handle(async (req, res) => {
        const { documentId, versionId } = parse(versionParamsSchema, req.params) as VersionParams;
        const userId = session(req).data.userId;
        const version = await DocumentRepository.findVersionById(documentId, versionId);
        if (!version) throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);
        if (version.orgId) {
            await OrganisationService.requireRole(version.orgId, userId, ['owner', 'admin', 'member', 'viewer']);
        } else if (version.ownerId !== userId) {
            throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);
        }
        const events = await listVerificationEvents(versionId);
        res.status(StatusCodes.OK).json({ events });
    }),

    /** Public: verification must work for anyone holding a copy of the document, not just its owner. */
    verify: handle(async (req, res) => {
        if (!req.file) throw new CustomError('A file is required', StatusCodes.BAD_REQUEST);
        const { documentId, versionId } = parse(versionParamsSchema, req.params) as VersionParams;
        try {
            const result = await DocumentVerifyService.verify(documentId, versionId, req.file.buffer, req.session?.data.userId);
            res.status(StatusCodes.OK).json(result);
        } finally {
            req.file.buffer.fill(0);
        }
    }),

    verifyEmbedded: handle(async (req, res) => {
        if (!req.file) throw new CustomError('A file is required', StatusCodes.BAD_REQUEST);
        try {
            const result = await DocumentVerifyService.verifyEmbedded(req.file.buffer, req.session?.data.userId);
            res.status(StatusCodes.OK).json(result);
        } finally {
            req.file.buffer.fill(0);
        }
    }),

    verifyMiddleware: fileUpload as RequestHandler,
};