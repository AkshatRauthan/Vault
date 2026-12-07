import { canonicalBytes } from '../crypto';
import {
    MANIFEST_SCHEMA,
    MERKLE_SPEC,
    PDF_TEXT_PROFILE,
    DOCX_PARAGRAPH_PROFILE,
    DOCX_PARAGRAPH_SEGMENTATION,
    XLSX_SHEET_PROFILE,
    XLSX_ROW_SEGMENTATION,
    PPTX_SLIDE_PROFILE,
    PPTX_PARAGRAPH_SEGMENTATION,
    PDF_PARAGRAPH_PROFILE,
    PDF_PARAGRAPH_SEGMENTATION,
    PDF_PARAGRAPH_CANONICALIZATION,
    SIGNING_ALGORITHM,
    STRICT_PROFILE,
    TEXT_NORMALIZATION_VERSION,
} from './sign.constants';
import { IManifest, IManifestInput, IPdfTextManifest, IPdfTextManifestInput, IPdfParagraphManifest, IPdfParagraphManifestInput, ISignedManifest } from './sign.types';

/** Assembles the manifest from a fingerprint. Nothing here depends on the document format. */
export const buildManifest = (input: IManifestInput): IManifest => ({
    schema: MANIFEST_SCHEMA,
    profile: STRICT_PROFILE,
    documentId: input.documentId,
    versionId: input.versionId,
    file: {
        sha256: input.fingerprint.fileSha256,
        size: input.fingerprint.fileSize,
        mediaType: input.mediaType,
    },
    merkle: {
        algorithm: 'sha256',
        spec: MERKLE_SPEC,
        chunkSize: input.fingerprint.chunkSize,
        chunkCount: input.fingerprint.chunkCount,
        root: input.fingerprint.merkleRoot,
    },
    preflight: { policy: input.preflight.policy, parser: input.preflight.parser, result: 'accepted' },
    signer: { type: 'user', userId: input.signerUserId },
    key: { keyId: input.key.keyId, keyVersion: input.key.keyVersion, algorithm: SIGNING_ALGORITHM },
    signedAt: (input.signedAt ?? new Date()).toISOString(),
});

/** vault-pdf-text-v1: the strict manifest's fields plus the text-evidence commitment. */
export const buildPdfTextManifest = (input: IPdfTextManifestInput): IPdfTextManifest => {
    const { profile: _profile, ...shared } = buildManifest(input);
    return {
        ...shared,
        profile: PDF_TEXT_PROFILE,
        textEvidence: {
            spec: PDF_TEXT_PROFILE,
            normalization: TEXT_NORMALIZATION_VERSION,
            pageCount: input.textEvidence.pageCount,
            root: input.textEvidence.root,
        },
    };
};

/** The exact bytes sent to the signer and checked by verifiers: RFC 8785 canonical JSON. */
export const manifestSigningBytes = (manifest: ISignedManifest): Buffer => canonicalBytes(manifest);

/** The exact bytes the platform key signs for a key certificate. */
export const certificateSigningBytes = (payload: object): Buffer => canonicalBytes(payload);
/** vault-pdf-paragraph-v1 / vault-docx-paragraph-v1: paragraph hashes and segment algorithms are part of the signature. */
export const buildPdfParagraphManifest = (
    input: IPdfParagraphManifestInput & {
        profile?:
            | typeof PDF_PARAGRAPH_PROFILE
            | typeof DOCX_PARAGRAPH_PROFILE
            | typeof XLSX_SHEET_PROFILE
            | typeof PPTX_SLIDE_PROFILE;
        segmentation?:
            | typeof PDF_PARAGRAPH_SEGMENTATION
            | typeof DOCX_PARAGRAPH_SEGMENTATION
            | typeof XLSX_ROW_SEGMENTATION
            | typeof PPTX_PARAGRAPH_SEGMENTATION;
    },
): IPdfParagraphManifest => {
    const { profile: _profile, ...shared } = buildManifest(input);
    const activeProfile = input.profile ?? PDF_PARAGRAPH_PROFILE;
    const activeSegmentation =
        input.segmentation ??
        (activeProfile === DOCX_PARAGRAPH_PROFILE
            ? DOCX_PARAGRAPH_SEGMENTATION
            : activeProfile === XLSX_SHEET_PROFILE
              ? XLSX_ROW_SEGMENTATION
              : activeProfile === PPTX_SLIDE_PROFILE
                ? PPTX_PARAGRAPH_SEGMENTATION
                : PDF_PARAGRAPH_SEGMENTATION);
    return {
        ...shared,
        profile: activeProfile,
        textEvidence: {
            spec: activeProfile,
            segmentation: activeSegmentation,
            canonicalization: PDF_PARAGRAPH_CANONICALIZATION,
            pageCount: input.textEvidence.pageCount,
            segmentCount: input.textEvidence.segmentCount,
            root: input.textEvidence.root,
        },
    };
};
