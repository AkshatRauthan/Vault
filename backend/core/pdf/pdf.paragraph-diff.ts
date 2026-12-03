import { diffWords } from 'diff';
import type { IParagraphSegment, PdfBounds } from './pdf.types';
import { hashParagraphLeaf, paragraphRootFromLeafHashes } from './pdf.paragraph-tree';

export type ParagraphChangeStatus = 'added' | 'removed' | 'modified' | 'moved';
export interface IParagraphWordDiffPart {
    status: 'unchanged' | 'added' | 'removed';
    text: string;
}

export interface IParagraphSnapshot extends IParagraphSegment {
    /** Page box in the same PDF coordinate space as bounds/lineBounds. */
    viewBox?: PdfBounds;
}

/**
 * The response deliberately carries both snapshots. `current` coordinates target the uploaded
 * candidate PDF; `original` coordinates target the version whose proof is being checked.
 * lineBounds are separate rectangles so the browser does not have to highlight the whole paragraph box.
 */
export interface IParagraphDisplaySnapshot extends Omit<IParagraphSnapshot, 'text'> {
    /** Omitted for anonymous/public verification responses. */
    text?: string;
}

export interface IParagraphChange {
    status: ParagraphChangeStatus;
    segmentId: string;
    page: number;
    original?: IParagraphDisplaySnapshot;
    current?: IParagraphDisplaySnapshot;
    words?: IParagraphWordDiffPart[];
}

export interface IParagraphEvidenceDiff {
    indexTrusted: boolean;
    rootMatches: boolean;
    pageCountMatches: boolean;
    segmentCountMatches: boolean;
    originalPageCount: number;
    candidatePageCount: number;
    originalSegmentCount: number;
    candidateSegmentCount: number;
    /** Coordinates are PDF user-space points with a bottom-left origin; use the page viewport transform in the browser. */
    coordinateSpace: 'pdf-user-space-bottom-left';
    /** Only changed paragraphs are returned; unchanged entries are omitted to keep the API payload small. */
    changes: IParagraphChange[];
    reasons: string[];
}

export interface IParagraphEvidenceDiffInput {
    signedRoot: string;
    signedPageCount: number;
    signedSegmentCount: number;
    originalPages: Array<{ page: number; viewBox?: PdfBounds; paragraphs: IParagraphSegment[] }>;
    candidatePages: Array<{ page: number; viewBox?: PdfBounds; paragraphs: IParagraphSegment[] }>;
}

const wordDiff = (original: string, current: string): IParagraphWordDiffPart[] =>
    diffWords(original, current).map((part) => ({
        status: part.added ? 'added' : part.removed ? 'removed' : 'unchanged',
        text: part.value,
    }));

const similarity = (a: string, b: string): number => {
    if (a === b) return 1;
    const parts = diffWords(a, b);
    const unchanged = parts.filter((part) => !part.added && !part.removed)
        .reduce((sum, part) => sum + part.value.length, 0);
    return unchanged / Math.max(a.length, b.length, 1);
};

const centerDistance = (a: IParagraphSegment, b: IParagraphSegment): number => {
    const ax = (a.bounds[0] + a.bounds[2]) / 2;
    const ay = (a.bounds[1] + a.bounds[3]) / 2;
    const bx = (b.bounds[0] + b.bounds[2]) / 2;
    const by = (b.bounds[1] + b.bounds[3]) / 2;
    return Math.hypot(ax - bx, ay - by);
};

const boundsEqual = (a: IParagraphSegment, b: IParagraphSegment): boolean =>
    a.bounds.every((value, index) => Math.abs(value - b.bounds[index]!) <= 0.02);

/**
 * Match by stable anchor first, then by text similarity and proximity within the same page.
 * Exact-ID matching handles in-place edits; the fallback prevents an insertion near the top of a
 * page from making every paragraph below it look newly added/removed.
 */
const diffParagraphs = (
    originalPages: IParagraphEvidenceDiffInput['originalPages'],
    candidatePages: IParagraphEvidenceDiffInput['candidatePages'],
): IParagraphChange[] => {
    const original = originalPages.flatMap((page) => page.paragraphs.map((paragraph) => ({ ...paragraph, ...(page.viewBox ? { viewBox: page.viewBox } : {}) })));
    const candidate = candidatePages.flatMap((page) => page.paragraphs.map((paragraph) => ({ ...paragraph, ...(page.viewBox ? { viewBox: page.viewBox } : {}) })));
    const candidateById = new Map(candidate.map((paragraph, index) => [paragraph.segmentId, index]));
    const candidatesByPage = new Map<number, Array<{ paragraph: (typeof candidate)[number]; index: number }>>();
    candidate.forEach((paragraph, index) => {
        const bucket = candidatesByPage.get(paragraph.page) ?? [];
        bucket.push({ paragraph, index });
        candidatesByPage.set(paragraph.page, bucket);
    });
    const matchedCandidate = new Set<number>();
    const changes: IParagraphChange[] = [];

    for (const oldParagraph of original) {
        let matchIndex = candidateById.get(oldParagraph.segmentId) ?? -1;
        if (matchIndex >= 0 && matchedCandidate.has(matchIndex)) matchIndex = -1;

        if (matchIndex < 0) {
            let bestScore = 0.44;
            for (const entry of candidatesByPage.get(oldParagraph.page) ?? []) {
                const { paragraph: next, index } = entry;
                if (matchedCandidate.has(index)) continue;
                const textScore = similarity(oldParagraph.text, next.text);
                const distance = centerDistance(oldParagraph, next);
                const proximityScore = 1 / (1 + distance / 80);
                const score = textScore * 0.55 + proximityScore * 0.45;
                if (score > bestScore) {
                    bestScore = score;
                    matchIndex = index;
                }
            }
        }

        // Text that flowed onto another page after an insertion can keep its identity by content.
        // Require high similarity here because coordinates from different pages are not comparable.
        if (matchIndex < 0) {
            let bestScore = 0.70;
            for (let index = 0; index < candidate.length; index++) {
                const next = candidate[index] as IParagraphSegment;
                if (matchedCandidate.has(index) || next.page === oldParagraph.page) continue;
                const textScore = similarity(oldParagraph.text, next.text);
                if (textScore < 0.78) continue;
                const pageProximity = 1 / (1 + Math.abs(next.page - oldParagraph.page));
                const score = textScore * 0.85 + pageProximity * 0.15;
                if (score > bestScore) {
                    bestScore = score;
                    matchIndex = index;
                }
            }
        }

        if (matchIndex < 0) {
            changes.push({ status: 'removed', segmentId: oldParagraph.segmentId, page: oldParagraph.page, original: oldParagraph });
            continue;
        }

        matchedCandidate.add(matchIndex);
        const newParagraph = candidate[matchIndex] as IParagraphSegment;
        const sameText = oldParagraph.text.normalize('NFC').replace(/\s+/gu, ' ').trim() ===
            newParagraph.text.normalize('NFC').replace(/\s+/gu, ' ').trim();
        if (!sameText) {
            changes.push({
                status: 'modified',
                segmentId: oldParagraph.segmentId,
                page: newParagraph.page,
                original: oldParagraph,
                current: newParagraph,
                words: wordDiff(oldParagraph.text, newParagraph.text),
            });
        } else if (!boundsEqual(oldParagraph, newParagraph) || oldParagraph.page !== newParagraph.page) {
            changes.push({
                status: 'moved',
                segmentId: oldParagraph.segmentId,
                page: newParagraph.page,
                original: oldParagraph,
                current: newParagraph,
                words: [{ status: 'unchanged', text: newParagraph.text }],
            });
        }
    }

    candidate.forEach((paragraph, index) => {
        if (!matchedCandidate.has(index)) {
            changes.push({ status: 'added', segmentId: paragraph.segmentId, page: paragraph.page, current: paragraph });
        }
    });
    return changes.sort((a, b) => a.page - b.page || (a.current?.ordinal ?? a.original?.ordinal ?? 0) - (b.current?.ordinal ?? b.original?.ordinal ?? 0));
};

export const diffParagraphEvidence = (input: IParagraphEvidenceDiffInput): IParagraphEvidenceDiff => {
    const candidateSegments = input.candidatePages.reduce((sum, page) => sum + page.paragraphs.length, 0);
    const candidateLeaves = input.candidatePages.flatMap((page) => page.paragraphs)
        .map((paragraph, index) => hashParagraphLeaf(index, paragraph));
    const candidatePageCount = input.candidatePages.length;

    let indexTrusted = false;
    try {
        // Recompute from the authenticated/decrypted index. The signed root, not a second Mongo hash
        // array, is the trust anchor; this also avoids bloating the 16 MiB proof document limit.
        const originalLeaves = input.originalPages.flatMap((page) => page.paragraphs)
            .map((paragraph, index) => hashParagraphLeaf(index, paragraph));
        indexTrusted = originalLeaves.length === input.signedSegmentCount &&
            paragraphRootFromLeafHashes(originalLeaves, input.signedPageCount) === input.signedRoot;
    } catch {
        indexTrusted = false;
    }

    const pageCountMatches = candidatePageCount === input.signedPageCount;
    const segmentCountMatches = candidateSegments === input.signedSegmentCount;
    let rootMatches = false;
    try {
        rootMatches = paragraphRootFromLeafHashes(candidateLeaves, candidatePageCount) === input.signedRoot;
    } catch {
        rootMatches = false;
    }

    const result: IParagraphEvidenceDiff = {
        indexTrusted,
        rootMatches,
        pageCountMatches,
        segmentCountMatches,
        originalPageCount: input.signedPageCount,
        candidatePageCount,
        originalSegmentCount: input.signedSegmentCount,
        candidateSegmentCount: candidateSegments,
        coordinateSpace: 'pdf-user-space-bottom-left',
        changes: [],
        reasons: [],
    };

    if (!indexTrusted) {
        result.reasons.push('Stored paragraph index does not match the signed paragraph root');
        return result;
    }
    if (!pageCountMatches) result.reasons.push('The candidate PDF has a different page count');
    if (!segmentCountMatches) result.reasons.push('The candidate PDF has a different paragraph count');
    if (!rootMatches) {
        result.reasons.push('The candidate paragraph evidence differs from the signed root');
        result.changes = diffParagraphs(input.originalPages, input.candidatePages);
    }
    return result;
};
