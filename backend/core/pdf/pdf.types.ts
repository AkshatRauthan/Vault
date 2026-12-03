/** Specs: vault-strict-v1, vault-pdf-text-v1 (legacy), vault-pdf-paragraph-v1. */

export type PageTextOutcome = 'text-extracted' | 'no-text-detected' | 'extraction-error';
export type PdfBounds = [number, number, number, number];

export interface ITextRecord {
    /** [x1, y1, x2, y2] in PDF user space, quantized to 2 decimals. */
    bounds: PdfBounds;
    /** UTF-8, Unicode NFC. Meaningful spaces preserved, runs of blanks collapsed to one space. */
    text: string;
}

export interface ITextLine {
    /** PDF user space; y increases upward. */
    bounds: PdfBounds;
    text: string;
}

export interface IParagraphSegment {
    /** Stable, content-independent identity derived from page and the paragraph's first-line anchor. */
    segmentId: string;
    page: number;
    /** 0-based reading-order ordinal within the page. */
    ordinal: number;
    /** Union of lineBounds, in PDF user space. */
    bounds: PdfBounds;
    /** One rectangle per rendered line so the client can highlight without covering the paragraph's whitespace. */
    lineBounds: PdfBounds[];
    /** Display text; canonical-v1 is applied separately when producing the signed hash. */
    text: string;
}

export interface IPageTextResult {
    page: number;
    outcome: PageTextOutcome;
    /** Original positioned pdf.js text items; retained for legacy vault-pdf-text-v1 proofs. */
    records: ITextRecord[];
    /** Page box [xMin, yMin, xMax, yMax] in PDF user space. */
    viewBox?: PdfBounds;
    /** Paragraphs grouped from positioned text items by pdf-paragraph-v1. */
    paragraphs: IParagraphSegment[];
}

/** Encrypted in Proof.encryptedTextRecords; includes only what the UI needs to render changes. */
export interface IParagraphIndex {
    schema: 'vault-pdf-paragraph-index/v1';
    coordinateSpace: 'pdf-user-space-bottom-left';
    segmentation: 'pdf-paragraph-v1';
    canonicalization: 'canonical-v1';
    pageCount: number;
    pages: Array<{
        page: number;
        viewBox?: PdfBounds;
        paragraphs: IParagraphSegment[];
    }>;
}

export type PreflightRejectionReason =
    | 'encrypted'
    | 'xfa-form'
    | 'javascript-or-launch-action'
    | 'existing-signature'
    | 'malformed-or-unrecoverable'
    | 'limits-exceeded';

export interface IPdfPreflightRejection {
    preflightPassed: false;
    reason: PreflightRejectionReason;
    detail?: string;
}

export interface IPdfWorkerSuccess {
    preflightPassed: true;
    pageCount: number;
    pages: IPageTextResult[];
    pdfjsVersion: string;
    pdfLibVersion: string;
}

/** What the worker thread posts back. */
export type IPdfWorkerOutput = IPdfWorkerSuccess | IPdfPreflightRejection;

export interface IPreflightTools {
    pdfjs: string;
    pdfLib: string;
    qpdf: string;
}

export interface IPdfPreflightResult {
    preflightPassed: true;
    pageCount: number;
    pages: IPageTextResult[];
    tools: IPreflightTools;
    /** For the manifest's preflight.parser field, e.g. "pdfjs-dist@4.10.38+pdf-lib@1.17.1+qpdf@11.9.0". */
    parser: string;
}

export type IPdfPreflightOutput = IPdfPreflightResult | IPdfPreflightRejection;

export interface IPreflightLimits {
    maxFileSizeBytes: number;
    maxPages: number;
    maxWorkerMemoryMb: number;
    /** Applies to the qpdf check and to the worker separately. */
    workerTimeoutMs: number;
    /** Path to the qpdf executable. */
    qpdfPath: string;
}
