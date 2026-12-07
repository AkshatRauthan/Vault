import { Readable } from 'node:stream';
import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { CustomError, Logger } from '@shared';
import { recordVerificationEvent } from './verification-event.model';
import { StatusCodes } from 'http-status-codes';

import { PlatformTrustConfig, PreflightConfig } from '@vault/config';
import { IKeyService } from '@vault/modules/keys';
import { OrganisationService } from '@vault/modules/organisation';
import { ProofRepository } from '@vault/modules/proof';
import {
    diffParagraphEvidence,
    diffTextEvidence,
    extractVaultProofFromPdf,
    runPdfPreflight,
    type IParagraphEvidenceDiff,
    type IParagraphIndex,
    type ITextEvidenceDiff,
} from '@core/pdf';
import { DOCX_MEDIA_TYPE, runDocxPreflight } from '@core/docx';
import { XLSX_MEDIA_TYPE, runXlsxPreflight } from '@core/xlsx';
import { PPTX_MEDIA_TYPE, runPptxPreflight } from '@core/pptx';
import { extractVaultProofFromZip } from '@core/ooxml/zip-proof';
import {
    DOCX_PARAGRAPH_PROFILE,
    PDF_PARAGRAPH_PROFILE,
    PDF_TEXT_PROFILE,
    PPTX_SLIDE_PROFILE,
    XLSX_SHEET_PROFILE,
    verifyCandidate,
    type IProof,
    type IVerificationResult,
} from '@core/sign';
import { DocumentRepository } from './document.repository';
import { documentOpsTotal } from '@vault/modules/health';

const gunzipAsync = promisify(gunzip);
const MAX_DECOMPRESSED_INDEX_BYTES = 64 * 1024 * 1024;

export interface IDocumentVerifyResult {
    mediaType?: string;
    byteEvidence: IVerificationResult;
    /** Present only for legacy vault-pdf-text-v1 proofs. */
    textEvidence?: ITextEvidenceDiff;
    /** Paragraph-level changes with old/current PDF-space rectangles for browser highlighting. */
    paragraphEvidence?: IParagraphEvidenceDiff;
    /** Why paragraph localization was unavailable; byte verification is still returned. */
    paragraphEvidenceUnavailableReason?: string;
}

export interface IEmbeddedDocumentVerifyResult extends IDocumentVerifyResult {
    documentId: string;
    versionId: string;
}

export interface IDocumentVerifyDeps {
    keyService: IKeyService;
    proofRepository: typeof ProofRepository;
    documentRepository: typeof DocumentRepository;
    decryptTextIndex: (ciphertext: string) => Promise<Buffer>;
}

const isBounds = (value: unknown): value is [number, number, number, number] =>
    Array.isArray(value) && value.length === 4 && value.every((n) => typeof n === 'number' && Number.isFinite(n));

const parseParagraphIndex = (bytes: Buffer): IParagraphIndex => {
    const value = JSON.parse(bytes.toString('utf8')) as Partial<IParagraphIndex>;
    if (
        value.schema !== 'vault-pdf-paragraph-index/v1' ||
        value.coordinateSpace !== 'pdf-user-space-bottom-left' ||
        value.segmentation !== 'pdf-paragraph-v1' ||
        value.canonicalization !== 'canonical-v1' ||
        !Number.isInteger(value.pageCount) ||
        !Array.isArray(value.pages) ||
        value.pages.length !== value.pageCount
    ) {
        throw new Error('Stored paragraph index metadata is invalid');
    }

    const pages = value.pages.map((page, index) => {
        if (!page || page.page !== index + 1 || !Array.isArray(page.paragraphs)) {
            throw new Error('Stored paragraph index page order is invalid');
        }
        if (page.viewBox !== undefined && !isBounds(page.viewBox)) {
            throw new Error('Stored paragraph index page geometry is invalid');
        }
        for (const paragraph of page.paragraphs) {
            if (
                !paragraph || typeof paragraph.segmentId !== 'string' || paragraph.segmentId.length === 0 ||
                paragraph.page !== page.page || !Number.isInteger(paragraph.ordinal) ||
                !isBounds(paragraph.bounds) || !Array.isArray(paragraph.lineBounds) ||
                paragraph.lineBounds.length === 0 || !paragraph.lineBounds.every(isBounds) ||
                typeof paragraph.text !== 'string'
            ) {
                throw new Error('Stored paragraph index contains an invalid segment');
            }
        }
        return { page: page.page, ...(page.viewBox ? { viewBox: page.viewBox } : {}), paragraphs: page.paragraphs };
    });

    return {
        schema: 'vault-pdf-paragraph-index/v1',
        coordinateSpace: 'pdf-user-space-bottom-left',
        segmentation: 'pdf-paragraph-v1',
        canonicalization: 'canonical-v1',
        pageCount: value.pageCount as number,
        pages,
    };
};

const unavailableParagraphEvidence = (
    reason: string,
): Pick<IDocumentVerifyResult, 'paragraphEvidenceUnavailableReason'> => ({ paragraphEvidenceUnavailableReason: reason });

/**
 * Verifies bytes and, for paragraph-profile PDFs, authenticates the encrypted text index and returns
 * paragraph changes with both original and candidate coordinates. OpenBao is needed only for detailed
 * localization; if it is unavailable, byte verification still completes normally.
 */
export const createDocumentVerifyService = (deps: IDocumentVerifyDeps) => {
    const verifyAgainstProof = async (params: {
        versionId: string;
        ownerId?: string;
        orgId?: string;
        proof: IProof;
        textLeafHashes?: string[];
        encryptedIndexLoader: () => Promise<string | null>;
        segmentIndex: { leaves: Buffer; chunkCount: number; chunkSize: number; fileSize: number };
        rawCandidate: Buffer;
        requestingUserId?: string;
    }): Promise<IDocumentVerifyResult> => {
        const { versionId, ownerId, orgId, proof, textLeafHashes, encryptedIndexLoader, segmentIndex, rawCandidate, requestingUserId } = params;

        let keyStatus: 'active' | 'retired' | 'revoked' | undefined;
        try {
            const bundle = await deps.keyService.getPublicKeyBundle(proof.manifest.key.keyId, proof.manifest.key.keyVersion);
            if (bundle) keyStatus = bundle.status;
        } catch (error) {
            Logger.warn('Could not look up key status during verification; reporting unknown', {
                error: error instanceof Error ? error.message : String(error),
            });
        }

        const byteEvidence = await verifyCandidate({
            proof,
            pinnedKeys: PlatformTrustConfig.PINNED_PLATFORM_KEYS,
            keyStatus,
            leaves: segmentIndex.leaves,
            chunkCount: segmentIndex.chunkCount,
            chunkSize: segmentIndex.chunkSize,
            fileSize: segmentIndex.fileSize,
            candidate: Readable.from([rawCandidate]),
        });

        if (proof.manifest.profile === PDF_TEXT_PROFILE && 'textEvidence' in proof.manifest) {
            if (!textLeafHashes) {
                Logger.error('Legacy text-profile proof is missing its stored page leaf hashes', { versionId });
                return { byteEvidence };
            }
            const candidatePreflight = await runPdfPreflight(rawCandidate, PreflightConfig);
            if (!candidatePreflight.preflightPassed) return { byteEvidence };
            return {
                byteEvidence,
                textEvidence: diffTextEvidence({
                    signedRoot: proof.manifest.textEvidence.root,
                    signedPageCount: proof.manifest.textEvidence.pageCount,
                    storedLeafHashes: textLeafHashes,
                    candidatePages: candidatePreflight.pages,
                }),
            };
        }

        const profile = proof.manifest.profile;
        const isDocxParagraph = profile === DOCX_PARAGRAPH_PROFILE;
        const isXlsxSheet = profile === XLSX_SHEET_PROFILE;
        const isPptxSlide = profile === PPTX_SLIDE_PROFILE;
        const mediaType = isDocxParagraph
            ? DOCX_MEDIA_TYPE
            : isXlsxSheet
              ? XLSX_MEDIA_TYPE
              : isPptxSlide
                ? PPTX_MEDIA_TYPE
                : 'application/pdf';
        if (
            (profile !== PDF_PARAGRAPH_PROFILE && !isDocxParagraph && !isXlsxSheet && !isPptxSlide) ||
            !('textEvidence' in proof.manifest)
        ) {
            return { mediaType, byteEvidence };
        }

        const signedText = proof.manifest.textEvidence;
        const candidatePreflight = isDocxParagraph
            ? await runDocxPreflight(rawCandidate, PreflightConfig)
            : isXlsxSheet
              ? await runXlsxPreflight(rawCandidate, PreflightConfig)
              : isPptxSlide
                ? await runPptxPreflight(rawCandidate, PreflightConfig)
                : await runPdfPreflight(rawCandidate, PreflightConfig);
        if (!candidatePreflight.preflightPassed) {
            return {
                mediaType,
                byteEvidence,
                ...unavailableParagraphEvidence(
                    isDocxParagraph
                        ? 'The uploaded DOCX could not be extracted for paragraph comparison'
                        : isXlsxSheet
                          ? 'The uploaded XLSX could not be extracted for sheet comparison'
                          : isPptxSlide
                            ? 'The uploaded PPTX could not be extracted for slide comparison'
                            : 'The uploaded PDF could not be extracted for paragraph comparison',
                ),
            };
        }
        // Parser output is part of the signed extraction context. Refuse to manufacture a diff when
        // the verifier runs a different toolchain than the one that created the proof.
        if (candidatePreflight.parser !== proof.manifest.preflight.parser) {
            return {
                mediaType,
                byteEvidence,
                ...unavailableParagraphEvidence('Document extraction tool versions differ from the versions recorded in this proof'),
            };
        }

        const encryptedIndex = await encryptedIndexLoader();
        if (!encryptedIndex) {
            return { mediaType, byteEvidence, ...unavailableParagraphEvidence('The encrypted original paragraph index is missing') };
        }

        let originalIndex: IParagraphIndex;
        try {
            const compressed = await deps.decryptTextIndex(encryptedIndex);
            const expanded = await gunzipAsync(compressed, { maxOutputLength: MAX_DECOMPRESSED_INDEX_BYTES });
            originalIndex = parseParagraphIndex(expanded);
        } catch (error) {
            Logger.warn('Could not read the encrypted paragraph index during verification', {
                versionId,
                error: error instanceof Error ? error.message : String(error),
            });
            return { mediaType, byteEvidence, ...unavailableParagraphEvidence('The original paragraph index could not be decrypted or read') };
        }

        if (
            originalIndex.pageCount !== signedText.pageCount ||
            originalIndex.pages.reduce((sum, page) => sum + page.paragraphs.length, 0) !== signedText.segmentCount
        ) {
            return { mediaType, byteEvidence, ...unavailableParagraphEvidence('The stored paragraph index does not match the signed page and paragraph counts') };
        }

        const paragraphEvidence = diffParagraphEvidence({
            signedRoot: signedText.root,
            signedPageCount: signedText.pageCount,
            signedSegmentCount: signedText.segmentCount,
            originalPages: originalIndex.pages,
            candidatePages: candidatePreflight.pages.map(({ page, viewBox, paragraphs }) => ({ page, ...(viewBox ? { viewBox } : {}), paragraphs })),
        });

        // Verification remains public, but paragraph text and word-level diffs are disclosed only to
        // the document owner (or an organisation member for org documents).
        const isAuthorizedReader =
            Boolean(requestingUserId && ownerId && requestingUserId === ownerId) ||
            Boolean(requestingUserId && orgId && (await OrganisationService.isMember(orgId, requestingUserId)));

        if (!isAuthorizedReader) {
            paragraphEvidence.changes = paragraphEvidence.changes.map((change) => ({
                ...change,
                ...(change.original ? { original: { ...change.original, text: undefined } } : {}),
                ...(change.current ? { current: { ...change.current, text: undefined } } : {}),
                words: undefined,
            }));
        }
        return { mediaType, byteEvidence, paragraphEvidence };
    };

    return {
        async verify(documentId: string, versionId: string, candidate: Buffer, requestingUserId?: string): Promise<IDocumentVerifyResult> {
            const version = await deps.documentRepository.findVersionById(documentId, versionId);
            if (!version) throw new CustomError('Document version not found', StatusCodes.NOT_FOUND);

            const proof = await deps.proofRepository.findProofByVersion(versionId);
            const segmentIndex = await deps.proofRepository.findSegmentIndexByVersion(versionId);
            if (!proof || !segmentIndex) throw new CustomError('Proof not found for this version', StatusCodes.NOT_FOUND);

            // Segregate raw document bytes from any embedded Vault metadata before verification/preflight.
            const isZip = candidate.length >= 4 && candidate.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
            const rawBytes = isZip
                ? extractVaultProofFromZip(candidate).rawZip
                : extractVaultProofFromPdf(candidate).rawPdf;

            const result = await verifyAgainstProof({
                versionId,
                ownerId: version.ownerId,
                orgId: version.orgId,
                proof: { manifest: proof.manifest, signature: proof.signature, certificate: proof.certificate },
                textLeafHashes: proof.textLeafHashes,
                encryptedIndexLoader: () => deps.proofRepository.findEncryptedTextRecords(versionId),
                segmentIndex,
                rawCandidate: rawBytes,
                requestingUserId,
            });

            Logger.info('Document verified', {
                mode: 'lookup',
                documentId,
                versionId,
                byteIdentical: result.byteEvidence.byteIdentical,
                signatureValid: result.byteEvidence.signatureValid,
            });
            await recordVerificationEvent({
                documentId,
                versionId,
                mode: 'lookup',
                byteIdentical: result.byteEvidence.byteIdentical,
                signatureValid: result.byteEvidence.signatureValid,
                checkedByUserId: requestingUserId,
            });
            documentOpsTotal.inc({
                operation: 'verify',
                media_type: result.mediaType || 'application/pdf',
                outcome: !result.byteEvidence.signatureValid ? 'invalid' : result.byteEvidence.byteIdentical ? 'verified' : 'modified',
            });
            return result;
        },

        async verifyEmbedded(candidate: Buffer, requestingUserId?: string): Promise<IEmbeddedDocumentVerifyResult> {
            const isZip = candidate.length >= 4 && candidate.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
            const extracted = isZip ? extractVaultProofFromZip(candidate) : extractVaultProofFromPdf(candidate);
            const rawBytes = isZip
                ? (extracted as ReturnType<typeof extractVaultProofFromZip>).rawZip
                : (extracted as ReturnType<typeof extractVaultProofFromPdf>).rawPdf;
            const { payload, corrupted } = extracted;
            if (corrupted) {
                throw new CustomError('The embedded Vault proof in this document is corrupted or malformed', StatusCodes.BAD_REQUEST);
            }
            if (!payload) {
                throw new CustomError('This file does not contain an embedded Vault proof. Enter a Document ID and Version ID to verify.', StatusCodes.BAD_REQUEST);
            }

            // Look up ownerId if the record still exists in DB so owner-only text diffs are unlocked when signed in.
            const version = await deps.documentRepository.findVersionById(payload.documentId, payload.versionId);

            const result = await verifyAgainstProof({
                versionId: payload.versionId,
                ownerId: version?.ownerId,
                orgId: version?.orgId,
                proof: {
                    manifest: payload.manifest,
                    signature: payload.signature,
                    certificate: payload.certificate,
                },
                encryptedIndexLoader: async () => payload.encryptedTextRecords ?? null,
                segmentIndex: {
                    leaves: Buffer.from(payload.segmentIndex.leavesBase64, 'base64'),
                    chunkCount: payload.segmentIndex.chunkCount,
                    chunkSize: payload.segmentIndex.chunkSize,
                    fileSize: payload.segmentIndex.fileSize,
                },
                rawCandidate: rawBytes,
                requestingUserId,
            });

            Logger.info('Document verified', {
                mode: 'embedded',
                documentId: payload.documentId,
                versionId: payload.versionId,
                byteIdentical: result.byteEvidence.byteIdentical,
                signatureValid: result.byteEvidence.signatureValid,
            });
            await recordVerificationEvent({
                documentId: payload.documentId,
                versionId: payload.versionId,
                mode: 'embedded',
                byteIdentical: result.byteEvidence.byteIdentical,
                signatureValid: result.byteEvidence.signatureValid,
                checkedByUserId: requestingUserId,
            });

            return {
                ...result,
                documentId: payload.documentId,
                versionId: payload.versionId,
            };
        },
    };
};

export type IDocumentVerifyService = ReturnType<typeof createDocumentVerifyService>;
