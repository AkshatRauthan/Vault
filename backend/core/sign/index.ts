export * from './manifest';
export * from './proof.chain';
export * from './verify-candidate';
export * from './document-handler';

export {
    CERTIFICATE_PURPOSE,
    CERTIFICATE_SCHEMA,
    MANIFEST_SCHEMA,
    MERKLE_SPEC,
    SIGNING_ALGORITHM,
    STRICT_PROFILE,
    TEXT_NORMALIZATION_VERSION,
    PDF_TEXT_PROFILE,
    PDF_PARAGRAPH_PROFILE,
    PDF_PARAGRAPH_SEGMENTATION,
    PDF_PARAGRAPH_CANONICALIZATION,
    DOCX_PARAGRAPH_PROFILE,
    DOCX_PARAGRAPH_SEGMENTATION,
    XLSX_SHEET_PROFILE,
    XLSX_ROW_SEGMENTATION,
    PPTX_SLIDE_PROFILE,
    PPTX_PARAGRAPH_SEGMENTATION,
} from './sign.constants';

export type {
    ICertificateCheck,
    IChainVerification,
    ICoSignatureRecord,
    IKeyCertificate,
    IKeyCertificatePayload,
    IManifest,
    IManifestInput,
    IPinnedPlatformKey,
    IProof,
    IPdfTextManifest,
    IPdfTextManifestInput,
    ISignedManifest,
} from './sign.types';

export type {
    ICertificateInput
} from './certificate';

export {
    buildCertificatePayload,
    issueCertificate
} from './certificate';

export type {
    IProviderKey,
    IKeyProvider,
    IPlatformKeyRef,
    IProviderKeyVersion
} from './key-provider';
export type { IPdfParagraphManifest, IPdfParagraphManifestInput } from './sign.types';
