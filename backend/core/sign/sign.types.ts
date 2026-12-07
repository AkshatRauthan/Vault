import { IFingerprintResult } from '../crypto';
import {
    CERTIFICATE_PURPOSE,
    CERTIFICATE_SCHEMA,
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

/** The signed manifest (docs/spec/vault-strict-v1.md, section 3). Format-neutral. */
export interface IManifest {
    schema: typeof MANIFEST_SCHEMA;
    profile: typeof STRICT_PROFILE;
    documentId: string;
    versionId: string;
    file: { sha256: string; size: number; mediaType: string };
    merkle: {
        algorithm: 'sha256';
        spec: typeof MERKLE_SPEC;
        chunkSize: number;
        chunkCount: number;
        root: string;
    };
    preflight: { policy: string; parser: string; result: 'accepted' };
    signer: { type: 'user'; userId: string };
    key: { keyId: string; keyVersion: number; algorithm: typeof SIGNING_ALGORITHM };
    /** Vault's own assertion of time, not an independent timestamp. */
    signedAt: string;
}

/**
 * vault-pdf-text-v1: everything in the strict manifest (byte integrity is unchanged and still signed),
 * plus a commitment to the document's extracted text. The strict manifest schema is NOT modified.
 * The text-extraction tools are identified by preflight.parser.
 */
export interface IPdfTextManifest extends Omit<IManifest, 'profile'> {
    profile: typeof PDF_TEXT_PROFILE;
    textEvidence: {
        spec: typeof PDF_TEXT_PROFILE;
        normalization: typeof TEXT_NORMALIZATION_VERSION;
        pageCount: number;
        /** Legacy page-level text-evidence root (hex). Independent of merkle.root. */
        root: string;
    };
}

/** New paragraph-level PDF profile. Its algorithms are explicit signed metadata, not server defaults. */
export interface IPdfParagraphManifest extends Omit<IManifest, 'profile'> {
    profile:
        | typeof PDF_PARAGRAPH_PROFILE
        | typeof DOCX_PARAGRAPH_PROFILE
        | typeof XLSX_SHEET_PROFILE
        | typeof PPTX_SLIDE_PROFILE;
    textEvidence: {
        spec:
            | typeof PDF_PARAGRAPH_PROFILE
            | typeof DOCX_PARAGRAPH_PROFILE
            | typeof XLSX_SHEET_PROFILE
            | typeof PPTX_SLIDE_PROFILE;
        segmentation:
            | typeof PDF_PARAGRAPH_SEGMENTATION
            | typeof DOCX_PARAGRAPH_SEGMENTATION
            | typeof XLSX_ROW_SEGMENTATION
            | typeof PPTX_PARAGRAPH_SEGMENTATION;
        canonicalization: typeof PDF_PARAGRAPH_CANONICALIZATION;
        pageCount: number;
        segmentCount: number;
        /** Merkle root over paragraph leaves, each leaf committing to its segment ID and coordinates. */
        root: string;
    };
}

/** Every manifest shape a proof can carry. */
export type ISignedManifest = IManifest | IPdfTextManifest | IPdfParagraphManifest;

export interface IPdfTextManifestInput extends IManifestInput {
    textEvidence: { pageCount: number; root: string };
}

export interface IPdfParagraphManifestInput extends IManifestInput {
    textEvidence: { pageCount: number; segmentCount: number; root: string };
}

export interface IManifestInput {
    documentId: string;
    versionId: string;
    fingerprint: IFingerprintResult;
    mediaType: string;
    preflight: { policy: string; parser: string };
    signerUserId: string;
    key: { keyId: string; keyVersion: number };
    signedAt?: Date;
}

/** Key certificate (spec section 3.1). `publicKey` is base64 of the raw 32-byte key. */
export interface IKeyCertificatePayload {
    schema: typeof CERTIFICATE_SCHEMA;
    certificateId: string;
    issuer: { keyId: string; keyVersion: number };
    userId: string;
    keyId: string;
    keyVersion: number;
    algorithm: typeof SIGNING_ALGORITHM;
    purpose: typeof CERTIFICATE_PURPOSE;
    publicKey: string;
    createdAt: string;
}

export interface IKeyCertificate {
    payload: IKeyCertificatePayload;
    /** Base64 Ed25519 signature over the RFC 8785 canonical bytes of `payload`. */
    signature: string;
}

export interface IProof {
    manifest: ISignedManifest;
    /** Base64 Ed25519 signature over the RFC 8785 canonical bytes of `manifest`. */
    signature: string;
    certificate: IKeyCertificate;
}

export interface ICoSignatureRecord {
    coSignatureId: string;
    signerUserId: string;
    keyId: string;
    keyVersion: number;
    signature: string;
    certificate: IKeyCertificate;
    signedAt: string;
}

/** A platform certification key the verifier trusts, pinned outside MongoDB. */
export interface IPinnedPlatformKey {
    keyId: string;
    keyVersion: number;
    /** Base64 of the raw 32-byte public key. */
    publicKey: string;
}

export interface ICertificateCheck {
    valid: boolean;
    reason?: string;
}

/** Spec section 5, steps 1-3. Reported as separate facts, never one boolean. */
export interface IChainVerification {
    certificateValid: boolean;
    signerBinding: boolean;
    signatureValid: boolean;
    reasons: string[];
}