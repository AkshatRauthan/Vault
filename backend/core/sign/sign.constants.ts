export const SIGNING_ALGORITHM = 'ed25519' as const;

export const MERKLE_SPEC = 'vault-merkle-v1' as const;

export const STRICT_PROFILE = 'vault-strict-v1' as const;

export const MANIFEST_SCHEMA = 'vault-signature/v1' as const;

export const PDF_TEXT_PROFILE = 'vault-pdf-text-v1' as const;

/** New PDF text profile: paragraph-level leaves, stable segment IDs and paragraph localization. */
export const PDF_PARAGRAPH_PROFILE = 'vault-pdf-paragraph-v1' as const;
export const PDF_PARAGRAPH_SEGMENTATION = 'pdf-paragraph-v1' as const;
export const PDF_PARAGRAPH_CANONICALIZATION = 'canonical-v1' as const;

export const CERTIFICATE_PURPOSE = 'document-signing' as const;

export const CERTIFICATE_SCHEMA = 'vault-key-certificate/v1' as const;

export const TEXT_NORMALIZATION_VERSION = 'vault-text-normalization-v1' as const;