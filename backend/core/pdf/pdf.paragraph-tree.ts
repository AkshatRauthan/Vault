import { createHash } from 'node:crypto';
import { canonicalBytes } from '../crypto';
import type { IPageTextResult, IParagraphSegment } from './pdf.types';
import { PDF_PARAGRAPH_PROFILE, PDF_PARAGRAPH_SEGMENTATION, PDF_PARAGRAPH_CANONICALIZATION } from '../sign/sign.constants';

export { PDF_PARAGRAPH_PROFILE, PDF_PARAGRAPH_SEGMENTATION, PDF_PARAGRAPH_CANONICALIZATION };

// Separate domain bytes from the legacy page-text tree and the byte-integrity tree.
const PARAGRAPH_LEAF_PREFIX = 0x13;
const PARAGRAPH_NODE_PREFIX = 0x14;
const PARAGRAPH_ROOT_PREFIX = 0x15;
const EMPTY_TREE_PREFIX = 0x16;

/** canonical-v1: Unicode NFC, all whitespace runs become one ASCII space, then trim. */
export const canonicalizeParagraphText = (text: string): string =>
    text.normalize('NFC').replace(/\s+/gu, ' ').trim();

const uint32 = (value: number): Buffer => {
    if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) throw new Error('Invalid paragraph tree count');
    const out = Buffer.alloc(4);
    out.writeUInt32BE(value);
    return out;
};

const hashLeaf = (index: number, paragraph: IParagraphSegment): Buffer => {
    const body = canonicalBytes({
        segmentId: paragraph.segmentId,
        page: paragraph.page,
        // Ordering is represented by the leaf sequence; ordinal is display metadata and remains stable
        // in the index even when a paragraph is inserted ahead of this one.
        bounds: paragraph.bounds,
        lineBounds: paragraph.lineBounds,
        text: canonicalizeParagraphText(paragraph.text),
    });
    return createHash('sha256')
        .update(Buffer.of(PARAGRAPH_LEAF_PREFIX))
        .update(uint32(index))
        .update(body)
        .digest();
};

const hashNode = (left: Buffer, right: Buffer): Buffer =>
    createHash('sha256').update(Buffer.of(PARAGRAPH_NODE_PREFIX)).update(left).update(right).digest();

const treeRootOf = (leaves: Buffer[], pageCount: number): Buffer => {
    if (leaves.length === 0) {
        return createHash('sha256').update(Buffer.of(EMPTY_TREE_PREFIX)).update(uint32(pageCount)).digest();
    }
    let level = leaves;
    while (level.length > 1) {
        const next: Buffer[] = [];
        for (let i = 0; i + 1 < level.length; i += 2) next.push(hashNode(level[i] as Buffer, level[i + 1] as Buffer));
        if (level.length % 2 === 1) next.push(level[level.length - 1] as Buffer);
        level = next;
    }
    return level[0] as Buffer;
};

const commitRoot = (leaves: Buffer[], pageCount: number): Buffer =>
    createHash('sha256')
        .update(Buffer.of(PARAGRAPH_ROOT_PREFIX))
        .update(uint32(leaves.length))
        .update(uint32(pageCount))
        .update(treeRootOf(leaves, pageCount))
        .digest();

export interface IParagraphTree {
    root: string;
    pageCount: number;
    segmentCount: number;
    leafHashes: string[];
}

export const hashParagraphLeaf = (index: number, paragraph: IParagraphSegment): string =>
    hashLeaf(index, paragraph).toString('hex');

export const flattenParagraphs = (pages: IPageTextResult[]): IParagraphSegment[] =>
    pages.flatMap((page) => page.paragraphs);

export const paragraphRootFromLeafHashes = (leafHashes: string[], pageCount: number): string => {
    if (!Array.isArray(leafHashes) || leafHashes.some((hash) => !/^[0-9a-f]{64}$/.test(hash))) {
        throw new Error('Paragraph leaf hashes must be lowercase 64-character hex strings');
    }
    if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error('Page count must be a positive integer');
    const leaves = leafHashes.map((hash) => Buffer.from(hash, 'hex'));
    return commitRoot(leaves, pageCount).toString('hex');
};

export const buildParagraphTree = (pages: IPageTextResult[]): IParagraphTree => {
    if (pages.length === 0) throw new Error('Paragraph evidence needs at least one page');
    if (pages.some((page) => page.outcome === 'extraction-error')) {
        throw new Error('Cannot build paragraph evidence: at least one page failed extraction');
    }
    const paragraphs = flattenParagraphs(pages);
    const leaves = paragraphs.map((paragraph, index) => hashLeaf(index, paragraph));
    return {
        root: commitRoot(leaves, pages.length).toString('hex'),
        pageCount: pages.length,
        segmentCount: paragraphs.length,
        leafHashes: leaves.map((leaf) => leaf.toString('hex')),
    };
};
