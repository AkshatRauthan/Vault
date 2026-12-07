import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import { canonicalizeParagraphText } from '../pdf/pdf.paragraph-tree';
import type { IPageTextResult, IParagraphSegment, IPreflightLimits } from '../pdf/pdf.types';

export const DOCX_MEDIA_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const DOCX_PREFLIGHT_POLICY = 'vault-docx-preflight-v1' as const;
export const DOCX_PARSER_NAME = 'jszip+fast-xml-parser' as const;

const ZIP_LOCAL_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const MAX_ZIP_ENTRIES = 1000;
const MAX_XML_BYTES = 25 * 1024 * 1024;

export interface IDocxPreflightOutcome {
    preflightPassed: boolean;
    reason?:
        | 'unsupported-media-type'
        | 'encrypted'
        | 'javascript-or-launch-action'
        | 'malformed-or-unrecoverable'
        | 'limits-exceeded';
    detail?: string;
    parser: string;
    pages: IPageTextResult[];
}

export function sniffDocx(head: Buffer): boolean {
    if (head.length < 30) return false;
    if (!head.subarray(0, 4).equals(ZIP_LOCAL_HEADER)) return false;
    return head.includes('word/');
}

function extractTextFromParagraphNode(node: unknown): string {
    if (!node || typeof node !== 'object') return '';
    if (Array.isArray(node)) {
        return node.map(extractTextFromParagraphNode).join('');
    }
    const obj = node as Record<string, unknown>;
    let out = '';
    for (const [key, val] of Object.entries(obj)) {
        if (key === 'w:t' && Array.isArray(val)) {
            for (const child of val) {
                if (child && typeof child === 'object' && '#text' in (child as Record<string, unknown>)) {
                    out += String((child as Record<string, unknown>)['#text'] ?? '');
                }
            }
        } else if (key === 'w:tab') {
            out += ' ';
        } else if (key === 'w:br' || key === 'w:cr') {
            out += ' ';
        } else if (key !== ':@' && key !== '#text') {
            out += extractTextFromParagraphNode(val);
        }
    }
    return out;
}

function collectParagraphTexts(nodes: unknown, out: string[]): void {
    if (!Array.isArray(nodes)) return;
    for (const item of nodes) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        if ('w:p' in obj) {
            const raw = extractTextFromParagraphNode(obj['w:p']);
            const clean = canonicalizeParagraphText(raw);
            if (clean.length > 0) {
                out.push(clean);
            }
            continue;
        }
        for (const [key, val] of Object.entries(obj)) {
            if (key !== ':@' && key !== '#text' && Array.isArray(val)) {
                collectParagraphTexts(val, out);
            }
        }
    }
}

export async function runDocxPreflight(file: Buffer, limits: IPreflightLimits): Promise<IDocxPreflightOutcome> {
    if (file.length > limits.maxFileSizeBytes) {
        return {
            preflightPassed: false,
            reason: 'limits-exceeded',
            detail: `DOCX exceeds maximum upload size (${limits.maxFileSizeBytes} bytes)`,
            parser: DOCX_PARSER_NAME,
            pages: [],
        };
    }

    let zip: JSZip;
    try {
        zip = await JSZip.loadAsync(file);
    } catch {
        return {
            preflightPassed: false,
            reason: 'malformed-or-unrecoverable',
            detail: 'File is not a valid DOCX/ZIP archive',
            parser: DOCX_PARSER_NAME,
            pages: [],
        };
    }

    const entries = Object.keys(zip.files);
    if (entries.length > MAX_ZIP_ENTRIES) {
        return {
            preflightPassed: false,
            reason: 'limits-exceeded',
            detail: 'DOCX contains too many archive entries',
            parser: DOCX_PARSER_NAME,
            pages: [],
        };
    }

    if (zip.file('EncryptedPackage') || zip.file('EncryptionInfo')) {
        return {
            preflightPassed: false,
            reason: 'encrypted',
            detail: 'Encrypted DOCX files are not supported',
            parser: DOCX_PARSER_NAME,
            pages: [],
        };
    }

    if (entries.some((name) => name.toLowerCase().endsWith('vbaproject.bin'))) {
        return {
            preflightPassed: false,
            reason: 'javascript-or-launch-action',
            detail: 'Macro-enabled Word files are not permitted',
            parser: DOCX_PARSER_NAME,
            pages: [],
        };
    }

    const docXmlEntry = zip.file('word/document.xml');
    if (!docXmlEntry) {
        return {
            preflightPassed: false,
            reason: 'unsupported-media-type',
            detail: 'Missing word/document.xml in archive',
            parser: DOCX_PARSER_NAME,
            pages: [],
        };
    }

    let xmlBytes: Buffer;
    try {
        xmlBytes = await docXmlEntry.async('nodebuffer');
    } catch {
        return {
            preflightPassed: false,
            reason: 'malformed-or-unrecoverable',
            detail: 'Unable to read word/document.xml',
            parser: DOCX_PARSER_NAME,
            pages: [],
        };
    }

    if (xmlBytes.length > MAX_XML_BYTES) {
        return {
            preflightPassed: false,
            reason: 'limits-exceeded',
            detail: 'word/document.xml exceeds size limit',
            parser: DOCX_PARSER_NAME,
            pages: [],
        };
    }

    const texts: string[] = [];
    try {
        const parser = new XMLParser({
            ignoreAttributes: true,
            preserveOrder: true,
            trimValues: false,
        });
        const parsed = parser.parse(xmlBytes.toString('utf8'));
        collectParagraphTexts(parsed, texts);
    } catch {
        return {
            preflightPassed: false,
            reason: 'malformed-or-unrecoverable',
            detail: 'Unable to parse word/document.xml',
            parser: DOCX_PARSER_NAME,
            pages: [],
        };
    }

    const unitBounds: [number, number, number, number] = [0, 0, 612, 792];
    const paragraphs: IParagraphSegment[] = texts.map((text, index) => ({
        segmentId: `docx-p-${index + 1}`,
        page: 1,
        ordinal: index + 1,
        bounds: unitBounds,
        lineBounds: [unitBounds],
        text,
    }));

    return {
        preflightPassed: true,
        parser: DOCX_PARSER_NAME,
        pages: [
            {
                page: 1,
                outcome: 'text-extracted',
                viewBox: unitBounds,
                records: [],
                paragraphs,
            },
        ],
    };
}
