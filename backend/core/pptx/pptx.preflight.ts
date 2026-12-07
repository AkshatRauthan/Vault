import { XMLParser } from 'fast-xml-parser';
import {
    loadAndValidateOoxmlZip,
    MAX_OOXML_XML_BYTES,
    type OoxmlPreflightFailureReason,
    ZIP_LOCAL_HEADER,
} from '../ooxml/zip-preflight';
import { canonicalizeParagraphText } from '../pdf/pdf.paragraph-tree';
import type { IPageTextResult, IParagraphSegment, IPreflightLimits } from '../pdf/pdf.types';

export const PPTX_MEDIA_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const PPTX_PREFLIGHT_POLICY = 'vault-pptx-preflight-v1' as const;
export const PPTX_PARSER_NAME = 'jszip+fast-xml-parser' as const;

export interface IPptxPreflightOutcome {
    preflightPassed: boolean;
    reason?: OoxmlPreflightFailureReason;
    detail?: string;
    parser: string;
    pages: IPageTextResult[];
}

export function sniffPptx(head: Buffer): boolean {
    if (head.length < 30) return false;
    if (!head.subarray(0, 4).equals(ZIP_LOCAL_HEADER)) return false;
    return head.includes('ppt/');
}

function getAttr(node: Record<string, unknown>, attrName: string): string {
    const attrs = node[':@'] as Record<string, unknown> | undefined;
    if (!attrs) return '';
    const val = attrs[`@_${attrName}`];
    return val != null ? String(val) : '';
}

function extractDrawingParagraphText(node: unknown): string {
    if (!node || typeof node !== 'object') return '';
    if (Array.isArray(node)) {
        return node.map(extractDrawingParagraphText).join('');
    }
    const obj = node as Record<string, unknown>;
    let out = '';
    for (const [key, val] of Object.entries(obj)) {
        if (key === 'a:t' && Array.isArray(val)) {
            for (const child of val) {
                if (child && typeof child === 'object' && '#text' in (child as Record<string, unknown>)) {
                    out += String((child as Record<string, unknown>)['#text'] ?? '');
                }
            }
        } else if (key === 'a:br' || key === 'a:tab') {
            out += ' ';
        } else if (key !== ':@' && key !== '#text') {
            out += extractDrawingParagraphText(val);
        }
    }
    return out;
}

function collectSlideParagraphs(nodes: unknown, out: string[]): void {
    if (!Array.isArray(nodes)) return;
    for (const item of nodes) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        if ('a:p' in obj) {
            const clean = canonicalizeParagraphText(extractDrawingParagraphText(obj['a:p']));
            if (clean.length > 0) {
                out.push(clean);
            }
            continue;
        }
        for (const [key, val] of Object.entries(obj)) {
            if (key !== ':@' && key !== '#text' && Array.isArray(val)) {
                collectSlideParagraphs(val, out);
            }
        }
    }
}

function resolveSlidePaths(
    presentationXml: string | null,
    relsXml: string | null,
    allZipNames: string[],
    parser: XMLParser,
): string[] {
    if (presentationXml && relsXml) {
        const relMap = new Map<string, string>();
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
                        const clean = target.startsWith('/') ? target.slice(1) : `ppt/${target.replace(/^\.\//, '')}`;
                        relMap.set(id, clean);
                    }
                }
                for (const [k, v] of Object.entries(obj)) {
                    if (k !== ':@' && k !== '#text' && Array.isArray(v)) walkRels(v);
                }
            }
        };
        walkRels(relsParsed);

        const ordered: string[] = [];
        const presParsed = parser.parse(presentationXml) as Array<Record<string, unknown>>;
        const walkPres = (nodes: unknown) => {
            if (!Array.isArray(nodes)) return;
            for (const item of nodes) {
                if (!item || typeof item !== 'object') continue;
                const obj = item as Record<string, unknown>;
                if ('p:sldId' in obj) {
                    const rid = getAttr(obj, 'r:id') || getAttr(obj, 'id');
                    const path = rid ? relMap.get(rid) : undefined;
                    if (path) ordered.push(path);
                }
                for (const [k, v] of Object.entries(obj)) {
                    if (k !== ':@' && k !== '#text' && Array.isArray(v)) walkPres(v);
                }
            }
        };
        walkPres(presParsed);
        if (ordered.length > 0) return ordered;
    }

    return allZipNames
        .filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
        .sort((a, b) => {
            const na = Number.parseInt(a.match(/slide(\d+)\.xml/i)?.[1] ?? '0', 10);
            const nb = Number.parseInt(b.match(/slide(\d+)\.xml/i)?.[1] ?? '0', 10);
            return na - nb;
        });
}

export async function runPptxPreflight(file: Buffer, limits: IPreflightLimits): Promise<IPptxPreflightOutcome> {
    const loaded = await loadAndValidateOoxmlZip(file, limits, 'PPTX');
    if (!loaded.ok || !loaded.zip) {
        return {
            preflightPassed: false,
            reason: loaded.reason ?? 'malformed-or-unrecoverable',
            detail: loaded.detail,
            parser: PPTX_PARSER_NAME,
            pages: [],
        };
    }

    const zip = loaded.zip;
    if (!zip.file('ppt/presentation.xml')) {
        return {
            preflightPassed: false,
            reason: 'malformed-or-unrecoverable',
            detail: 'PPTX is missing ppt/presentation.xml',
            parser: PPTX_PARSER_NAME,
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
        const presXml = await readXmlSafe('ppt/presentation.xml');
        const relsXml = await readXmlSafe('ppt/_rels/presentation.xml.rels');
        const slidePaths = resolveSlidePaths(presXml, relsXml, Object.keys(zip.files), parser);

        if (slidePaths.length === 0) {
            return {
                preflightPassed: false,
                reason: 'malformed-or-unrecoverable',
                detail: 'PPTX presentation contains no slides',
                parser: PPTX_PARSER_NAME,
                pages: [],
            };
        }

        const pages: IPageTextResult[] = [];
        let totalSegments = 0;

        for (let idx = 0; idx < slidePaths.length; idx += 1) {
            const slideXml = await readXmlSafe(slidePaths[idx]);
            const paragraphs: string[] = [];
            if (slideXml) {
                collectSlideParagraphs(parser.parse(slideXml), paragraphs);
            }
            const slideNumber = idx + 1;
            const viewBox: [number, number, number, number] = [0, 0, 960, 540];
            const slideSegments: IParagraphSegment[] = paragraphs.map((text, ordinal) => ({
                segmentId: `p${slideNumber}-${ordinal}`,
                page: slideNumber,
                ordinal,
                bounds: [0, ordinal * 28, 960, 22],
                lineBounds: [[0, ordinal * 28, 960, 22]],
                text,
            }));
            totalSegments += slideSegments.length;
            pages.push({
                page: slideNumber,
                outcome: 'text-extracted',
                viewBox,
                records: [],
                paragraphs: slideSegments,
            });
        }

        if (pages.length > limits.maxPages) {
            return {
                preflightPassed: false,
                reason: 'limits-exceeded',
                detail: `PPTX exceeds maximum slide limit (${limits.maxPages})`,
                parser: PPTX_PARSER_NAME,
                pages: [],
            };
        }

        if (totalSegments > 100_000) {
            return {
                preflightPassed: false,
                reason: 'limits-exceeded',
                detail: 'PPTX exceeds maximum text segment limit (100000)',
                parser: PPTX_PARSER_NAME,
                pages: [],
            };
        }

        return {
            preflightPassed: true,
            parser: PPTX_PARSER_NAME,
            pages,
        };
    } catch (err) {
        if (err instanceof Error && err.message === 'XML_LIMIT_EXCEEDED') {
            return {
                preflightPassed: false,
                reason: 'limits-exceeded',
                detail: 'PPTX XML content exceeds maximum allowed uncompressed size',
                parser: PPTX_PARSER_NAME,
                pages: [],
            };
        }
        return {
            preflightPassed: false,
            reason: 'malformed-or-unrecoverable',
            detail: 'Failed to parse PPTX XML structure',
            parser: PPTX_PARSER_NAME,
            pages: [],
        };
    }
}
