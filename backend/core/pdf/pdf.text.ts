import { createHash } from 'node:crypto';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/types/src/display/api';
import { PDF_PARAGRAPH_SEGMENTATION, PDF_PARAGRAPH_CANONICALIZATION } from '../sign/sign.constants';
import type {
    IPageTextResult,
    IPdfPreflightRejection,
    ITextLine,
    ITextRecord,
    IParagraphSegment,
    PdfBounds,
} from './pdf.types';

/**
 * Text evidence with pdfjs-dist, plus a second opinion on the prohibited features. pdfjs is ESM-only,
 * so it is loaded with a real dynamic import (a plain import() would be rewritten to require() in the
 * CommonJS build).
 */

type PdfJs = typeof import('pdfjs-dist/types/src/pdf');
const importPdfJs = (): Promise<PdfJs> =>
    (new Function('specifier', 'return import(specifier)') as (s: string) => Promise<PdfJs>)(
        'pdfjs-dist/legacy/build/pdf.mjs',
    );

export interface IPdfTextExtraction {
    pageCount: number;
    pages: IPageTextResult[];
    pdfjsVersion: string;
}

const rejection = (
    reason: IPdfPreflightRejection['reason'],
    detail: string,
): IPdfPreflightRejection => ({ preflightPassed: false, reason, detail });

/** Quantize to 2 decimals: raw floats differ in the noise between parsers and runs. */
const q = (n: number): number => Math.round(n * 100) / 100;

/** NFC, and runs of blanks collapsed to one space. */
const normalizeText = (raw: string): string => raw.replace(/[ \t\r\f\v]+/g, ' ').normalize('NFC');

const unionBounds = (bounds: PdfBounds[]): PdfBounds => [
    q(Math.min(...bounds.map((b) => b[0]))),
    q(Math.min(...bounds.map((b) => b[1]))),
    q(Math.max(...bounds.map((b) => b[2]))),
    q(Math.max(...bounds.map((b) => b[3]))),
];

/** Top-to-bottom (PDF y grows upward), then left-to-right, then by text: independent of content-stream order. */
const compareRecords = (a: ITextRecord, b: ITextRecord): number =>
    b.bounds[1] - a.bounds[1] || a.bounds[0] - b.bounds[0] || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0);

const extractRecords = async (page: PDFPageProxy): Promise<ITextRecord[]> => {
    // disableNormalization: pdfjs would apply NFKC (ligatures to letters, etc). We apply our own pinned NFC.
    const content = await page.getTextContent({ includeMarkedContent: false, disableNormalization: true });
    const records: ITextRecord[] = [];
    for (const item of content.items) {
        if (!('str' in item)) continue;
        const text = normalizeText(item.str);
        if (text === '') continue;

        const x1 = q(item.transform[4] ?? 0);
        const y1 = q(item.transform[5] ?? 0);
        const x2 = q(x1 + item.width);
        const y2 = q(y1 + Math.max(item.height, 0));
        records.push({ bounds: [x1, y1, x2, y2], text });
    }
    records.sort(compareRecords);
    return records;
};

interface ILineGroup {
    baseline: number;
    records: ITextRecord[];
}

/** Group positioned text items on the same baseline, then split widely separated columns/runs. */
const buildLineRuns = (records: ITextRecord[], pageWidth: number): ITextLine[] => {
    const groups: ILineGroup[] = [];
    for (const record of records) {
        const height = Math.max(record.bounds[3] - record.bounds[1], 1);
        let best: ILineGroup | undefined;
        let bestDistance = Number.POSITIVE_INFINITY;
        for (let i = groups.length - 1; i >= 0; i--) {
            const group = groups[i] as ILineGroup;
            // Records arrive top-to-bottom, so older groups have an even higher baseline.
            if (group.baseline - record.bounds[1] > Math.max(4, height * 0.6)) break;
            const referenceHeight = Math.max(...group.records.map((r) => r.bounds[3] - r.bounds[1]), 1);
            const tolerance = Math.max(1.25, Math.min(height, referenceHeight) * 0.35);
            const distance = Math.abs(group.baseline - record.bounds[1]);
            if (distance <= tolerance && distance < bestDistance) {
                best = group;
                bestDistance = distance;
            }
        }
        if (best) best.records.push(record);
        else groups.push({ baseline: record.bounds[1], records: [record] });
    }

    const columnGap = Math.max(28, pageWidth * 0.055);
    const lines: ITextLine[] = [];
    for (const group of groups) {
        const sorted = [...group.records].sort((a, b) => a.bounds[0] - b.bounds[0]);
        let run: ITextRecord[] = [];
        const flush = (): void => {
            if (run.length === 0) return;
            let composedText = '';
            for (let i = 0; i < run.length; i++) {
                const current = run[i] as ITextRecord;
                if (i > 0) {
                    const previous = run[i - 1] as ITextRecord;
                    const gap = current.bounds[0] - previous.bounds[2];
                    const fontHeight = Math.max(1, Math.min(
                        previous.bounds[3] - previous.bounds[1],
                        current.bounds[3] - current.bounds[1],
                    ));
                    if (!/\s$/.test(composedText) && !/^\s/.test(current.text) && gap > Math.max(0.8, fontHeight * 0.16)) {
                        composedText += ' ';
                    }
                }
                composedText += current.text;
            }
            lines.push({ bounds: unionBounds(run.map((r) => r.bounds)), text: normalizeText(composedText).trim() });
            run = [];
        };

        for (const record of sorted) {
            const previous = run[run.length - 1];
            if (previous && record.bounds[0] - previous.bounds[2] > columnGap) flush();
            run.push(record);
        }
        flush();
    }
    return lines.sort((a, b) => b.bounds[1] - a.bounds[1] || a.bounds[0] - b.bounds[0]);
};

/**
 * Cluster lines by their left edge (separate columns), then split paragraphs using vertical spacing
 * and large indent changes. The rules are deterministic and versioned as pdf-paragraph-v1.
 */
const buildParagraphs = (lines: ITextLine[], pageNumber: number, pageWidth: number): IParagraphSegment[] => {
    if (lines.length === 0) return [];

    const columnTolerance = Math.max(20, pageWidth * 0.035);
    const columns: Array<{ anchor: number; lines: ITextLine[] }> = [];
    for (const line of lines) {
        const x = line.bounds[0];
        let target: (typeof columns)[number] | undefined;
        let bestDistance = Number.POSITIVE_INFINITY;
        for (const column of columns) {
            const distance = Math.abs(column.anchor - x);
            if (distance <= columnTolerance && distance < bestDistance) {
                target = column;
                bestDistance = distance;
            }
        }
        if (!target) columns.push({ anchor: x, lines: [line] });
        else {
            target.lines.push(line);
            target.anchor = target.lines.reduce((sum, item) => sum + item.bounds[0], 0) / target.lines.length;
        }
    }

    const paragraphRows: ITextLine[][] = [];
    for (const column of columns) {
        const ordered = [...column.lines].sort((a, b) => b.bounds[1] - a.bounds[1] || a.bounds[0] - b.bounds[0]);
        let current: ITextLine[] = [];
        for (const line of ordered) {
            const previous = current[current.length - 1];
            if (previous) {
                const previousHeight = Math.max(1, previous.bounds[3] - previous.bounds[1]);
                const currentHeight = Math.max(1, line.bounds[3] - line.bounds[1]);
                const baselineDistance = previous.bounds[1] - line.bounds[1];
                const lineHeight = Math.max(previousHeight, currentHeight);
                const largeVerticalGap = baselineDistance > Math.max(lineHeight * 1.55, lineHeight + 5);
                const largeIndentChange = Math.abs(line.bounds[0] - previous.bounds[0]) > Math.max(34, lineHeight * 3);
                if (largeVerticalGap || largeIndentChange) {
                    paragraphRows.push(current);
                    current = [];
                }
            }
            current.push(line);
        }
        if (current.length > 0) paragraphRows.push(current);
    }

    // Interleave independent columns by reading order after grouping within each column.
    paragraphRows.sort((a, b) => {
        const aTop = Math.max(...a.map((line) => line.bounds[3]));
        const bTop = Math.max(...b.map((line) => line.bounds[3]));
        return bTop - aTop || a[0]!.bounds[0] - b[0]!.bounds[0];
    });

    const usedIds = new Set<string>();
    return paragraphRows.map((paragraphLines, ordinal) => {
        const lineBounds = paragraphLines.map((line) => line.bounds);
        const bounds = unionBounds(lineBounds);
        const firstLine = paragraphLines[0] as ITextLine;
        const anchor = `${pageNumber}|${q(firstLine.bounds[0]).toFixed(2)}|${q(firstLine.bounds[3]).toFixed(2)}`;
        const baseId = `pdfp-${pageNumber}-${createHash('sha256').update(anchor).digest('hex').slice(0, 16)}`;
        let segmentId = baseId;
        let collision = 1;
        while (usedIds.has(segmentId)) segmentId = `${baseId}-${collision++}`;
        usedIds.add(segmentId);

        const text = normalizeText(paragraphLines.map((line) => line.text).join(' ')).trim();
        return { segmentId, page: pageNumber, ordinal, bounds, lineBounds, text };
    });
};

const extractPage = async (doc: PDFDocumentProxy, pageNumber: number): Promise<IPageTextResult> => {
    try {
        const page = await doc.getPage(pageNumber);
        try {
            const records = await extractRecords(page);
            const [xMin, yMin, xMax, yMax] = page.view;
            const viewBox: PdfBounds = [q(xMin ?? 0), q(yMin ?? 0), q(xMax ?? 0), q(yMax ?? 0)];
            const pageWidth = Math.max(1, viewBox[2] - viewBox[0]);
            const lines = buildLineRuns(records, pageWidth);
            const paragraphs = buildParagraphs(lines, pageNumber, pageWidth);
            return {
                page: pageNumber,
                outcome: records.length > 0 ? 'text-extracted' : 'no-text-detected',
                records,
                viewBox,
                paragraphs,
            };
        } finally {
            page.cleanup();
        }
    } catch {
        return { page: pageNumber, outcome: 'extraction-error', records: [], paragraphs: [] };
    }
};

/** Create the compact index retained alongside the proof after compression and OpenBao encryption. */
export const toParagraphIndex = (pages: IPageTextResult[]) => ({
    schema: 'vault-pdf-paragraph-index/v1' as const,
    coordinateSpace: 'pdf-user-space-bottom-left' as const,
    segmentation: PDF_PARAGRAPH_SEGMENTATION,
    canonicalization: PDF_PARAGRAPH_CANONICALIZATION,
    pageCount: pages.length,
    pages: pages.map(({ page, viewBox, paragraphs }) => ({
        page,
        ...(viewBox ? { viewBox } : {}),
        paragraphs,
    })),
});

/**
 * Loads the document with pdfjs (strict: no recovery where pdfjs allows it), cross-checks encryption,
 * JavaScript, XFA and signatures, then extracts positioned text and paragraph segments per page.
 */
export const extractPdfText = async (
    bytes: Uint8Array,
    maxPages: number,
): Promise<IPdfTextExtraction | IPdfPreflightRejection> => {
    const pdfjs = await importPdfJs();
    const loadingTask = pdfjs.getDocument({
        data: bytes.slice(),
        disableFontFace: true,
        stopAtErrors: true,
        enableXfa: true,
        verbosity: 0,
    });

    let doc: PDFDocumentProxy;
    try {
        doc = await loadingTask.promise;
    } catch (error) {
        const name = error instanceof Error ? error.name : '';
        if (name === 'PasswordException') return rejection('encrypted', 'Document requires a password');
        return rejection(
            'malformed-or-unrecoverable',
            `Document could not be loaded: ${error instanceof Error ? error.message.slice(0, 120) : 'unknown error'}`,
        );
    }

    try {
        if ((await doc.getPermissions()) !== null) return rejection('encrypted', 'Document is encrypted');
        if (doc.isPureXfa) return rejection('xfa-form', 'XFA forms are not supported');
        if (await doc.hasJSActions()) return rejection('javascript-or-launch-action', 'Document contains JavaScript actions');
        const fields = (await doc.getFieldObjects()) as Record<string, { type?: string }[]> | null;
        if (fields && Object.values(fields).some((group) => group.some((field) => field.type === 'signature'))) {
            return rejection('existing-signature', 'Document contains a signature field');
        }
        if (doc.numPages > maxPages) {
            return rejection('limits-exceeded', `Page count ${doc.numPages} exceeds the limit of ${maxPages}`);
        }

        const pages: IPageTextResult[] = [];
        for (let p = 1; p <= doc.numPages; p++) pages.push(await extractPage(doc, p));
        return { pageCount: doc.numPages, pages, pdfjsVersion: pdfjs.version };
    } finally {
        await loadingTask.destroy();
    }
};
