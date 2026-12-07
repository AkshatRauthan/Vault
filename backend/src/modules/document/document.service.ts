import { uuidv7 } from 'uuidv7';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { CustomError, Logger } from '@shared';
import { StatusCodes } from 'http-status-codes';

import {
    buildManifest,
    buildPdfParagraphManifest,
    DOCX_PARAGRAPH_PROFILE,
    PDF_PARAGRAPH_PROFILE,
    PPTX_SLIDE_PROFILE,
    XLSX_SHEET_PROFILE,
    manifestSigningBytes,
    type IDocumentHandler,
    type IPreflightAcceptance,
    type IProof,
} from '@core/sign';
import { ChunkFingerprinter, canonicalBytes, type IFingerprintResult } from '@core/crypto';
import { createDocumentHandlerRegistry, type IDocumentHandlerRegistry } from '@core/documents';
import { extractVaultProofFromPdf } from '@core/pdf';
import { extractVaultProofFromZip } from '@core/ooxml/zip-proof';

import { uploadDocument, deleteDocument as removeStoredDocument, deleteDocuments as removeStoredDocuments } from '@vault/infra/storage';
import { IKeyContext, IKeyService } from '@vault/modules/keys';
import { OrganisationService } from '@vault/modules/organisation';
import { INewProofInput, IProofRecord, ProofRepository } from '@vault/modules/proof';
import { documentOpsTotal } from '@vault/modules/health';

import {
    IDocumentRecord,
    IDocumentVersionRecord,
    IUploadRejection,
} from './document.types';
import { DocumentRepository } from './document.repository';

export interface IUploadRequest {
    ownerId: string;
    sessionId: string;
    ip: string;
    userAgent: string;
    fileBuffer: Buffer;
    /** Required when creating a brand new document. */
    displayName?: string;
    /** Present when uploading a new version of an existing document the caller already owns. */
    documentId?: string;
    /** Optional organisation id when creating a document inside an organisation workspace. */
    orgId?: string;
    /** Optional custom labels/tags to distinguish this version. */
    labels?: string[];
    /** Optional signing key ID; defaults to the user's most recent active key. */
    keyId?: string;
}

export interface IUploadResult {
    accepted: true;
    document: IDocumentRecord;
    version: IDocumentVersionRecord;
    manifest: IProof['manifest'];
    proof: IProofRecord;
}

const PREFLIGHT_HEAD_BYTES = 4096;
const MAX_PARAGRAPH_INDEX_JSON_BYTES = 64 * 1024 * 1024;
const MAX_COMPRESSED_PARAGRAPH_INDEX_BYTES = 10 * 1024 * 1024;
const gzipAsync = promisify(gzip);

const rejection = (reason: IUploadRejection['reason'], detail?: string): IUploadRejection => ({
    accepted: false,
    reason,
    ...(detail ? { detail } : {}),
});

/** Signs bytes with a specific, already-resolved key version. Kept separate from IKeyService so the
 * document service depends only on "can sign", never on how keys are created, rotated or stored. */
export type SignManifestFn = (keyId: string, keyVersion: number, data: Uint8Array) => Promise<Buffer>;

export interface IDocumentServiceDeps {
    registry: IDocumentHandlerRegistry;
    keyService: IKeyService;
    signManifest: SignManifestFn;
    proofRepository: typeof ProofRepository;
    documentRepository: typeof DocumentRepository;
    /** Transit encryption; plaintext paragraph indexes are never persisted to MongoDB. */
    encryptTextIndex: (plaintext: Uint8Array) => Promise<string>;
}

/** Registers every supported format's handler. Adding XLSX/DOCX later means one more line here. */
export const createDefaultHandlerRegistry = (...handlers: IDocumentHandler[]): IDocumentHandlerRegistry => {
    const registry = createDocumentHandlerRegistry();
    for (const handler of handlers) {
        registry.register(handler);
    }
    return registry;
};

export const createDocumentService = (deps: IDocumentServiceDeps) => {
    const { registry, keyService, signManifest, proofRepository, documentRepository, encryptTextIndex } = deps;

    const resolveOrCreateDocument = async (
        req: Pick<IUploadRequest, 'ownerId' | 'documentId' | 'displayName' | 'orgId'>,
    ): Promise<IDocumentRecord> => {
        if (!req.documentId) {
            if (!req.displayName) {
                throw new CustomError('displayName is required when creating a new document', StatusCodes.BAD_REQUEST);
            }
            if (req.orgId) {
                await OrganisationService.requireRole(req.orgId, req.ownerId, ['owner', 'admin', 'member']);
            }
            return documentRepository.createDocument({
                ownerId: req.ownerId,
                ...(req.orgId ? { orgId: req.orgId } : {}),
                displayName: req.displayName,
            });
        }

        const existing = await documentRepository.findDocumentById(req.documentId);
        if (!existing) throw new CustomError('Document not found', StatusCodes.NOT_FOUND);
        if (existing.orgId) {
            await OrganisationService.requireRole(existing.orgId, req.ownerId, ['owner', 'admin', 'member']);
        } else if (existing.ownerId !== req.ownerId) {
            throw new CustomError('Document not found', StatusCodes.NOT_FOUND);
        }
        return existing;
    };

    /** Builds and signs the manifest. Never silently downgrades: the caller always learns the profile used. */
    const buildAndSign = async (params: {
        documentId: string;
        versionId: string;
        fingerprint: IFingerprintResult;
        acceptance: IPreflightAcceptance;
        keyCtx: IKeyContext;
        keyId?: string;
    }): Promise<{ proof: IProof; profile: string; downgraded: boolean; downgradeReason?: string }> => {
        const { documentId, versionId, fingerprint, acceptance, keyCtx, keyId } = params;

        const keyRecord = await keyService.getActiveSigningKey(keyCtx, keyId);
        const sharedInput = {
            documentId,
            versionId,
            fingerprint,
            mediaType: acceptance.mediaType,
            preflight: { policy: acceptance.policy, parser: acceptance.parser },
            signerUserId: keyCtx.userId,
            key: { keyId: keyRecord.keyId, keyVersion: keyRecord.keyVersion },
        };

        if (
            acceptance.contentEvidence &&
            acceptance.contentEvidence.profile !== PDF_PARAGRAPH_PROFILE &&
            acceptance.contentEvidence.profile !== DOCX_PARAGRAPH_PROFILE &&
            acceptance.contentEvidence.profile !== XLSX_SHEET_PROFILE &&
            acceptance.contentEvidence.profile !== PPTX_SLIDE_PROFILE
        ) {
            throw new CustomError('Unsupported content-evidence profile', StatusCodes.SERVICE_UNAVAILABLE, false);
        }
        const manifest = acceptance.contentEvidence
            ? buildPdfParagraphManifest({
                ...sharedInput,
                profile: acceptance.contentEvidence.profile as
                    | typeof PDF_PARAGRAPH_PROFILE
                    | typeof DOCX_PARAGRAPH_PROFILE
                    | typeof XLSX_SHEET_PROFILE
                    | typeof PPTX_SLIDE_PROFILE,
                textEvidence: {
                    pageCount: acceptance.contentEvidence.unitCount,
                    segmentCount: acceptance.contentEvidence.segmentCount ?? 0,
                    root: acceptance.contentEvidence.root,
                },
            })
            : buildManifest(sharedInput);

        let signature: Buffer;
        try {
            signature = await signManifest(keyRecord.keyId, keyRecord.keyVersion, manifestSigningBytes(manifest));
        } catch (error) {
            Logger.error('Signing failed', { error: error instanceof Error ? error.message : String(error) });
            throw new CustomError('Signing service unavailable', StatusCodes.SERVICE_UNAVAILABLE, false);
        }

        return {
            proof: { manifest, signature: signature.toString('base64'), certificate: keyRecord.certificate },
            profile: manifest.profile,
            downgraded: !acceptance.contentEvidence,
            ...(acceptance.contentEvidenceUnavailableReason ? { downgradeReason: acceptance.contentEvidenceUnavailableReason } : {}),
        };
    };

    return {
        /**
         * Upload + preflight + fingerprint + sign, as one request. Rejections (encrypted, malformed,
         * unsupported type, ...) persist nothing. A text-eligible document is signed under
         * vault-pdf-paragraph-v1; otherwise it is signed under vault-strict-v1 and the response says so
         * explicitly via `downgraded`/`downgradeReason` — never silently.
         */
        async upload(req: IUploadRequest): Promise<IUploadResult | IUploadRejection> {
            // Segregate any existing Vault embedded proof/signature before preflight and fingerprinting.
            const isZip = req.fileBuffer.length >= 4 && req.fileBuffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
            const rawBytes = isZip
                ? extractVaultProofFromZip(req.fileBuffer).rawZip
                : extractVaultProofFromPdf(req.fileBuffer).rawPdf;
            const handler = registry.resolve(rawBytes);
            if (!handler) {
                documentOpsTotal.inc({ operation: 'sign', media_type: 'unknown', outcome: 'rejected' });
                return rejection('unsupported-media-type', `Supported types: ${registry.supportedMediaTypes().join(', ')}`);
            }

            const acceptance = await handler.preflight(rawBytes);
            if (!acceptance.accepted) {
                documentOpsTotal.inc({ operation: 'sign', media_type: handler.mediaType, outcome: 'rejected' });
                return rejection(acceptance.reason, acceptance.detail);
            }

            const fp = new ChunkFingerprinter();
            fp.update(rawBytes);
            const fingerprint = fp.finalize();

            // Encrypt the retained paragraph index before signing. If OpenBao is unavailable, do not
            // create a paragraph proof whose localization index could not be stored for later verification.
            let encryptedTextRecords: string | undefined;
            const contentEvidence = acceptance.contentEvidence;
            if (
                contentEvidence &&
                (contentEvidence.profile === PDF_PARAGRAPH_PROFILE ||
                    contentEvidence.profile === DOCX_PARAGRAPH_PROFILE ||
                    contentEvidence.profile === XLSX_SHEET_PROFILE ||
                    contentEvidence.profile === PPTX_SLIDE_PROFILE)
            ) {
                if (contentEvidence.rawUnits === undefined) {
                    throw new CustomError('Paragraph index is unavailable; document was not signed', StatusCodes.SERVICE_UNAVAILABLE, false);
                }
                try {
                    const serializedIndex = Buffer.from(JSON.stringify(contentEvidence.rawUnits), 'utf8');
                    // Keep the stored and transmitted payload within the same decompression limit used by verification.
                    if (serializedIndex.length > MAX_PARAGRAPH_INDEX_JSON_BYTES) {
                        throw new CustomError('Paragraph index is too large to process safely', StatusCodes.REQUEST_TOO_LONG, false);
                    }
                    const compressedIndex = await gzipAsync(serializedIndex);
                    // MongoDB documents have a 16 MiB BSON limit. Keep the ciphertext safely below it
                    // after Transit base64 expansion and the rest of the proof fields.
                    if (compressedIndex.length > MAX_COMPRESSED_PARAGRAPH_INDEX_BYTES) {
                        throw new CustomError('Paragraph index is too large to store safely', StatusCodes.REQUEST_TOO_LONG, false);
                    }
                    encryptedTextRecords = await encryptTextIndex(compressedIndex);
                } catch (error) {
                    if (error instanceof CustomError) throw error;
                    Logger.error('Could not protect the paragraph index with OpenBao; document was not signed', {
                        error: error instanceof Error ? error.message : String(error),
                    });
                    throw new CustomError('Text index encryption service unavailable', StatusCodes.SERVICE_UNAVAILABLE, false);
                }
            }

            // Resolve/create the document only after the index has been successfully encrypted, so an
            // OpenBao outage cannot leave an empty document shell behind.
            const document = await resolveOrCreateDocument(req);
            const versionNumber = await documentRepository.nextVersionNumber(document.documentId);
            if (versionNumber === null) throw new CustomError('Document not found', StatusCodes.NOT_FOUND);
            const versionId = uuidv7();

            const keyCtx: IKeyContext = {
                userId: req.ownerId,
                ...(document.orgId ? { orgId: document.orgId } : {}),
                sessionId: req.sessionId,
                ip: req.ip,
                userAgent: req.userAgent,
            };
            const signed = await buildAndSign({
                documentId: document.documentId,
                versionId,
                fingerprint,
                acceptance,
                keyCtx,
                ...(req.keyId ? { keyId: req.keyId } : {}),
            });
            documentOpsTotal.inc({ operation: 'sign', media_type: acceptance.mediaType, outcome: 'accepted' });

            const proof = await proofRepository.insertProof({
                documentId: document.documentId,
                versionId,
                manifestCanonical: canonicalBytes(signed.proof.manifest).toString('base64'),
                manifest: signed.proof.manifest,
                signature: signed.proof.signature,
                certificate: signed.proof.certificate,
                signedByUserId: req.ownerId,
                ...(encryptedTextRecords ? { encryptedTextRecords } : {}),
            } satisfies INewProofInput);

            await proofRepository.insertSegmentIndex({
                proofId: proof.proofId,
                versionId,
                chunkCount: fingerprint.chunkCount,
                chunkSize: fingerprint.chunkSize,
                fileSize: fingerprint.fileSize,
                leaves: fingerprint.leaves,
            });

            // Storage is for download/history only; its failure never invalidates the signature already made.
            let storageAvailable = true;
            let storagePath: string | undefined;
            try {
                const stored = await uploadDocument(
                    {
                        userId: req.ownerId,
                        ...(document.orgId ? { orgId: document.orgId } : {}),
                        documentId: document.documentId,
                        versionId,
                    },
                    rawBytes,
                );
                storagePath = stored.path;
            } catch (error) {
                if (error instanceof CustomError && error.errorCode === StatusCodes.CONFLICT) throw error; // a path collision is a real bug
                Logger.error('Document stored signature succeeded but file storage failed', {
                    documentId: document.documentId,
                    versionId,
                    error: error instanceof Error ? error.message : String(error),
                });
                storageAvailable = false;
            }

            const version = await documentRepository.insertVersion({
                versionId,
                documentId: document.documentId,
                versionNumber,
                ownerId: req.ownerId,
                ...(document.orgId ? { orgId: document.orgId } : {}),
                mediaType: acceptance.mediaType,
                sizeBytes: fingerprint.fileSize,
                sha256: fingerprint.fileSha256,
                profile: signed.profile,
                profileDowngraded: signed.downgraded,
                ...(signed.downgradeReason ? { downgradeReason: signed.downgradeReason } : {}),
                proofId: proof.proofId,
                storageAvailable,
                ...(storagePath ? { storagePath } : {}),
                labels: req.labels ?? [],
            });

            await documentRepository.advanceLatestVersion(document.documentId, versionNumber, versionId);

            Logger.info('Document version signed', {
                documentId: document.documentId,
                versionId,
                versionNumber,
                ownerId: req.ownerId,
                profile: signed.profile,
                storageAvailable,
            });

            if (document.orgId) {
                await OrganisationService.recordAudit({
                    orgId: document.orgId,
                    actorUserId: req.ownerId,
                    action: 'document.signed',
                    targetId: versionId,
                    detail: `${document.displayName} (v${versionNumber})`,
                });
            }

            return { accepted: true, document, version, manifest: signed.proof.manifest, proof };
        },

        async deleteDocument(documentId: string, actorUserId: string) {
            const document = await documentRepository.findDocumentById(documentId);
            if (!document) {
                throw new CustomError('Document not found', StatusCodes.NOT_FOUND);
            }
            if (document.orgId) {
                await OrganisationService.requireRole(document.orgId, actorUserId, ['owner', 'admin']);
            } else if (document.ownerId !== actorUserId) {
                throw new CustomError('Document not found', StatusCodes.NOT_FOUND);
            }
            const versions = await documentRepository.listVersionsByDocument(documentId);
            const paths = versions.map((v) => v.storagePath).filter((p): p is string => Boolean(p));
            await removeStoredDocuments(paths);
            await proofRepository.deleteByDocument(
                documentId,
                versions.map((v) => v.versionId),
            );
            await documentRepository.deleteDocumentAndVersions(documentId);
            Logger.info('Document deleted', { documentId, actorUserId, deletedVersionsCount: versions.length });
            if (document.orgId) {
                await OrganisationService.recordAudit({
                    orgId: document.orgId,
                    actorUserId,
                    action: 'document.deleted',
                    targetId: documentId,
                    detail: document.displayName,
                });
            }
            return { deletedDocumentId: documentId, deletedVersionsCount: versions.length };
        },

        async deleteVersion(documentId: string, versionId: string, actorUserId: string) {
            const version = await documentRepository.findVersionById(documentId, versionId);
            if (!version) {
                throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);
            }
            if (version.orgId) {
                await OrganisationService.requireRole(version.orgId, actorUserId, ['owner', 'admin']);
            } else if (version.ownerId !== actorUserId) {
                throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);
            }
            if (version.storagePath) {
                await removeStoredDocument(version.storagePath);
            }
            await proofRepository.deleteByVersion(versionId);
            await documentRepository.deleteVersion(documentId, versionId);
            const updatedDoc = await documentRepository.syncLatestVersion(documentId);
            if (!updatedDoc) {
                await documentRepository.deleteDocumentAndVersions(documentId);
                Logger.info('Last document version deleted; document removed', { documentId, versionId, actorUserId });
                if (version.orgId) {
                    await OrganisationService.recordAudit({
                        orgId: version.orgId,
                        actorUserId,
                        action: 'document.version_deleted',
                        targetId: versionId,
                        detail: `Version ${version.versionNumber} (document removed)`,
                    });
                }
                return { deletedVersionId: versionId, deletedDocument: true };
            }
            Logger.info('Document version deleted', { documentId, versionId, actorUserId });
            if (version.orgId) {
                await OrganisationService.recordAudit({
                    orgId: version.orgId,
                    actorUserId,
                    action: 'document.version_deleted',
                    targetId: versionId,
                    detail: `Version ${version.versionNumber}`,
                });
            }
            return { deletedVersionId: versionId, deletedDocument: false, document: updatedDoc };
        },
    };
};

export type IDocumentService = ReturnType<typeof createDocumentService>;