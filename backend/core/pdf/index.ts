export { isTextProfileEligible, PdfPreflightUnavailableError, PreflightUnavailableError, runPdfPreflight } from './pdf.handler';
export { createPdfDocumentHandler } from './pdf.document-handler';
export { buildTextTree, hashPageLeaf, textRootFromLeafHashes } from './pdf.text-tree';
export type { ITextTree } from './pdf.text-tree';
export { diffTextEvidence } from './pdf.text-verify';
export type { ITextEvidenceDiff, ITextEvidenceDiffInput } from './pdf.text-verify';
export {
    PDF_TEXT_PROFILE,
    PREFLIGHT_POLICY,
    STRICT_PROFILE,
    TEXT_NORMALIZATION_VERSION,
} from './pdf.constants';
export type {
    IPageTextResult,
    IPdfPreflightOutput,
    IPdfPreflightRejection,
    IPdfPreflightResult,
    IPreflightLimits,
    IPreflightTools,
    ITextRecord,
    ITextLine,
    IParagraphSegment,
    IParagraphIndex,
    PdfBounds,
    PageTextOutcome,
    PreflightRejectionReason,
    IPdfWorkerOutput,
    IPdfWorkerSuccess,
} from './pdf.types';
export { buildParagraphTree, hashParagraphLeaf, paragraphRootFromLeafHashes, canonicalizeParagraphText, PDF_PARAGRAPH_PROFILE, PDF_PARAGRAPH_SEGMENTATION, PDF_PARAGRAPH_CANONICALIZATION } from './pdf.paragraph-tree';
export type { IParagraphTree } from './pdf.paragraph-tree';
export { diffParagraphEvidence } from './pdf.paragraph-diff';
export type { IParagraphEvidenceDiff, IParagraphEvidenceDiffInput, IParagraphChange, IParagraphSnapshot, IParagraphDisplaySnapshot, ParagraphChangeStatus, IParagraphWordDiffPart } from './pdf.paragraph-diff';
export { toParagraphIndex } from './pdf.text';
export {
    VAULT_EMBEDDED_PROOF_SCHEMA,
    embedVaultProofInPdf,
    extractVaultProofFromPdf,
} from './pdf.embedded-proof';
export type { IEmbeddedSegmentIndex, IEmbeddedVaultPayload, IExtractedVaultPdf } from './pdf.embedded-proof';
