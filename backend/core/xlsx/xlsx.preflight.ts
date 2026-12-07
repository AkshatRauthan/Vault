import { XMLParser } from 'fast-xml-parser';
import {
    loadAndValidateOoxmlZip,
    MAX_OOXML_XML_BYTES,
    type OoxmlPreflightFailureReason,
    ZIP_LOCAL_HEADER,
} from '../ooxml/zip-preflight';
import { canonicalizeParagraphText } from '../pdf/pdf.paragraph-tree';
import type { IPageTextResult, IParagraphSegment, IPreflightLimits } from '../pdf/pdf.types';

export const XLSX_MEDIA_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const XLSX_PREFLIGHT_POLICY = 'vault-xlsx-preflight-v1' as const;
export const XLSX_PARSER_NAME = 'jszip+fast-xml-parser' as const;

export interface IXlsxPreflightOutcome {
    preflightPassed: boolean;
    reason?: OoxmlPreflightFailureReason;
    detail?: string;
    parser: string;
    pages: IPageTextResult[];
}

export function sniffXlsx(head: Buffer): boolean {
    if (head.length < 30) return false;
    if (!head.subarray(0, 4).equals(ZIP_LOCAL_HEADER)) return false;
    return head.includes('xl/');
}

function collectXmlText(node: unknown): string {
    if (node == null) return '';
    if (typeof node === 'string' || typeof node === 'number' || typeof node === 'boolean') {
        return String(node);
    }
    if (Array.isArray(node)) {
        return node.map(collectXmlText).join('');
    }
    if (typeof node === 'object') {
        const obj = node as Record<string, unknown>;
        let out = '';
        if ('#text' in obj && obj['#text'] != null) {
            out += String(obj['#text']);
        }
        for (const [key, val] of Object.entries(obj)) {
            if (key === ':@' || key === '#text') continue;
            out += collectXmlText(val);
        }
        return out;
    }
    return '';
}

function getAttr(node: Record<string, unknown>, attrName: string): string {
    const attrs = node[':@'] as Record<string, unknown> | undefined;
    if (!attrs) return '';
    const val = attrs[`@_${attrName}`];
    return val != null ? String(val) : '';
}

function parseSharedStrings(xml: string, parser: XMLParser): string[] {
    const parsed = parser.parse(xml) as Array<Record<string, unknown>>;
    const strings: string[] = [];
    const walk = (nodes: unknown) => {
        if (!Array.isArray(nodes)) return;
        for (const item of nodes) {
            if (!item || typeof item !== 'object') continue;
            const obj = item as Record<string, unknown>;
            if ('si' in obj) {
                strings.push(canonicalizeParagraphText(collectXmlText(obj['si'])));
                continue;
            }
            for (const [k, v] of Object.entries(obj)) {
                if (k !== ':@' && k !== '#text' && Array.isArray(v)) walk(v);
            }
        }
    };
    walk(parsed);
    return strings;
}

function parseWorkbookSheets(
    workbookXml: string,
    relsXml: string | null,
    parser: XMLParser,
): Array<{ name: string; path: string }> {
    const relMap = new Map<string, string>();
    if (relsXml) {
        const relsParsed = parser.parse(relsXml) as Array<Record<string, unknown>>;
        const walkRels = (nodes: unknown) => {
            if (!Array.isArray(nodes)) return;
            for (const item of nodes) {
                if (!item || typeof item !== 'object') continue;
                const obj = item as Record<string, unknown>;
                if ('Relationship' in obj) {
                    const id = getAttr(obj, 'Id');
                    const target = getAttr(obj, 'Target');
                    if (id && target) {
                        const cleanTarget = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
                        relMap.set(id, cleanTarget);
                    }
                }
                for (const [k, v] of Object.entries(obj)) {
                    if (k !== ':@' && k !== '#text' && Array.isArray(v)) walkRels(v);
                }
            }
        };
        walkRels(relsParsed);
    }

    const sheets: Array<{ name: string; path: string }> = [];
    const wbParsed = parser.parse(workbookXml) as Array<Record<string, unknown>>;
    const walkWb = (nodes: unknown) => {
        if (!Array.isArray(nodes)) return;
        for (const item of nodes) {
            if (!item || typeof item !== 'object') continue;
            const obj = item as Record<string, unknown>;
            if ('sheet' in obj) {
                const name = getAttr(obj, 'name') || `Sheet ${sheets.length + 1}`;
                const rid = getAttr(obj, 'r:id') || getAttr(obj, 'id');
                const path = (rid && relMap.get(rid)) || `xl/worksheets/sheet${sheets.length + 1}.xml`;
                sheets.push({ name, path });
            }
            for (const [k, v] of Object.entries(obj)) {
                if (k !== ':@' && k !== '#text' && Array.isArray(v)) walkWb(v);
            }
        }
    };
    walkWb(wbParsed);
    return sheets;
}

function extractSheetRows(
    sheetXml: string,
    sheetName: string,
    sharedStrings: string[],
    parser: XMLParser,
): string[] {
    const parsed = parser.parse(sheetXml) as Array<Record<string, unknown>>;
    const rows: string[] = [];

    const readCell = (cellObj: Record<string, unknown>): string => {
        const ref = getAttr(cellObj, 'r');
        const type = getAttr(cellObj, 't');
        const children = Array.isArray(cellObj['c']) ? (cellObj['c'] as Array<Record<string, unknown>>) : [];

        let vText = '';
        let fText = '';
        let isText = '';
        for (const ch of children) {
            if ('v' in ch) vText = collectXmlText(ch['v']);
            if ('f' in ch) fText = collectXmlText(ch['f']);
            if ('is' in ch) isText = collectXmlText(ch['is']);
        }

        let display = '';
        if (type === 's') {
            const idx = Number.parseInt(vText, 10);
            display = Number.isFinite(idx) && idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : vText;
        } else if (type === 'inlineStr') {
            display = isText;
        } else if (type === 'b') {
            display = vText === '1' ? 'TRUE' : 'FALSE';
        } else {
            display = vText;
        }

        const cleanDisplay = canonicalizeParagraphText(display);
        const cleanFormula = canonicalizeParagraphText(fText);
        if (!cleanDisplay && !cleanFormula) return '';
        const valuePart = cleanFormula ? `${cleanDisplay} (=${cleanFormula})` : cleanDisplay;
        return ref ? `${ref}: ${valuePart}` : valuePart;
    };

    const walk = (nodes: unknown) => {
        if (!Array.isArray(nodes)) return;
        for (const item of nodes) {
            if (!item || typeof item !== 'object') continue;
            const obj = item as Record<string, unknown>;
            if ('row' in obj) {
                const rowNum = getAttr(obj, 'r') || String(rows.length + 1);
                const rowChildren = Array.isArray(obj['row']) ? (obj['row'] as Array<Record<string, unknown>>) : [];
                const cellParts: string[] = [];
                for (const ch of rowChildren) {
                    if ('c' in ch) {
                        const cellText = readCell(ch);
                        if (cellText) cellParts.push(cellText);
                    }
                }
                if (cellParts.length > 0) {
                    rows.push(canonicalizeParagraphText(`[${sheetName} · Row ${rowNum}] ${cellParts.join(' | ')}`));
                }
                continue;
            }
            for (const [k, v] of Object.entries(obj)) {
                if (k !== ':@' && k !== '#text' && Array.isArray(v)) walk(v);
            }
        }
    };
    walk(parsed);
    return rows;
}

export async function runXlsxPreflight(file: Buffer, limits: IPreflightLimits): Promise<IXlsxPreflightOutcome> {
    const loaded = await loadAndValidateOoxmlZip(file, limits, 'XLSX');
    if (!loaded.ok || !loaded.zip) {
        return {
            preflightPassed: false,
            reason: loaded.reason ?? 'malformed-or-unrecoverable',
            detail: loaded.detail,
            parser: XLSX_PARSER_NAME,
            pages: [],
        };
    }

    const zip = loaded.zip;
    const workbookFile = zip.file('xl/workbook.xml');
    if (!workbookFile) {
        return {
            preflightPassed: false,
            reason: 'malformed-or-unrecoverable',
            detail: 'XLSX is missing xl/workbook.xml',
            parser: XLSX_PARSER_NAME,
            pages: [],
        };
    }

    const parser = new XMLParser({
        preserveOrder: true,
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        trimValues: false,
    });

    let totalXmlBytes = 0;
    const readXmlSafe = async (path: string): Promise<string | null> => {
        const entry = zip.file(path);
        if (!entry) return null;
        const buf = await entry.async('nodebuffer');
        totalXmlBytes += buf.length;
        if (totalXmlBytes > MAX_OOXML_XML_BYTES) {
            throw new Error('XML_LIMIT_EXCEEDED');
        }
        return buf.toString('utf8');
    };

    try {
        const workbookXml = await readXmlSafe('xl/workbook.xml');
        if (!workbookXml) {
            return {
                preflightPassed: false,
                reason: 'malformed-or-unrecoverable',
                detail: 'XLSX xl/workbook.xml could not be read',
                parser: XLSX_PARSER_NAME,
                pages: [],
            };
        }

        const relsXml = await readXmlSafe('xl/_rels/workbook.xml.rels');
        const sharedStringsXml = await readXmlSafe('xl/sharedStrings.xml');
        const sharedStrings = sharedStringsXml ? parseSharedStrings(sharedStringsXml, parser) : [];
        const sheets = parseWorkbookSheets(workbookXml, relsXml, parser);

        if (sheets.length === 0) {
            return {
                preflightPassed: false,
                reason: 'malformed-or-unrecoverable',
                detail: 'XLSX workbook contains no worksheets',
                parser: XLSX_PARSER_NAME,
                pages: [],
            };
        }

        const pages: IPageTextResult[] = [];
        let totalSegments = 0;

        for (let sheetIdx = 0; sheetIdx < sheets.length; sheetIdx += 1) {
            const sheet = sheets[sheetIdx];
            const sheetXml = await readXmlSafe(sheet.path);
            const rows = sheetXml ? extractSheetRows(sheetXml, sheet.name, sharedStrings, parser) : [];
            const sheetNumber = sheetIdx + 1;
            const viewBox: [number, number, number, number] = [0, 0, 595, Math.max(842, rows.length * 24 + 40)];
            const paragraphs: IParagraphSegment[] = rows.map((text, ordinal) => ({
                segmentId: `p${sheetNumber}-${ordinal}`,
                page: sheetNumber,
                ordinal,
                bounds: [0, ordinal * 24, 595, 20],
                lineBounds: [[0, ordinal * 24, 595, 20]],
                text,
            }));
            totalSegments += paragraphs.length;
            pages.push({
                page: sheetNumber,
                outcome: 'text-extracted',
                viewBox,
                records: [],
                paragraphs,
            });
        }

        if (pages.length > limits.maxPages) {
            return {
                preflightPassed: false,
                reason: 'limits-exceeded',
                detail: `XLSX exceeds maximum sheet limit (${limits.maxPages})`,
                parser: XLSX_PARSER_NAME,
                pages: [],
            };
        }

        if (totalSegments > 100_000) {
            return {
                preflightPassed: false,
                reason: 'limits-exceeded',
                detail: 'XLSX exceeds maximum row segment limit (100000)',
                parser: XLSX_PARSER_NAME,
                pages: [],
            };
        }

        return {
            preflightPassed: true,
            parser: XLSX_PARSER_NAME,
            pages,
        };
    } catch (err) {
        if (err instanceof Error && err.message === 'XML_LIMIT_EXCEEDED') {
            return {
                preflightPassed: false,
                reason: 'limits-exceeded',
                detail: 'XLSX XML content exceeds maximum allowed uncompressed size',
                parser: XLSX_PARSER_NAME,
                pages: [],
            };
        }
        return {
            preflightPassed: false,
            reason: 'malformed-or-unrecoverable',
            detail: 'Failed to parse XLSX XML structure',
            parser: XLSX_PARSER_NAME,
            pages: [],
        };
    }
}
