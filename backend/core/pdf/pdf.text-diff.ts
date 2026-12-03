import { diffWords } from 'diff';
import type { IPageTextResult, ITextRecord } from './pdf.types';

export type WordDiffStatus = 'unchanged' | 'added' | 'removed';
export interface IWordDiffPart {
    status: WordDiffStatus;
    text: string;
}

export type RecordChangeStatus = 'unchanged' | 'added' | 'removed' | 'modified';
export interface IRecordDiff {
    status: RecordChangeStatus;
    /** Bounding box to highlight. From the new record if present, else the old one (for 'removed'). */
    bounds: [number, number, number, number];
    /** Present only for 'modified' records: the word-level breakdown for in-place rendering. */
    words?: IWordDiffPart[];
    /** Raw text, for statuses where a word diff doesn't apply ('added'/'removed'/'unchanged'). */
    text: string;
}

export interface IPageTextDiff {
    page: number;
    records: IRecordDiff[];
}

const toWordDiff = (oldText: string, newText: string): IWordDiffPart[] =>
    diffWords(oldText, newText).map((part) => ({
        status: part.added ? 'added' : part.removed ? 'removed' : 'unchanged',
        text: part.value,
    }));

/**
 * Matches an old record to its most likely counterpart in the new set: same approximate position
 * (so a record that merely moved isn't treated as unrelated) and similar text. This is intentionally
 * simple — good enough for typical edits (a changed number, an added sentence) — not a general-purpose
 * diff algorithm; large insertions/deletions can shift matches.
 */
const POSITION_TOLERANCE = 5; // matches the quantization used when records were built

const samePosition = (a: ITextRecord, b: ITextRecord): boolean =>
    Math.abs(a.bounds[0] - b.bounds[0]) <= POSITION_TOLERANCE && Math.abs(a.bounds[1] - b.bounds[1]) <= POSITION_TOLERANCE;

const textSimilarity = (a: string, b: string): number => {
    if (a === b) return 1;
    const parts = diffWords(a, b);
    const unchanged = parts.filter((p) => !p.added && !p.removed).reduce((sum, p) => sum + p.value.length, 0);
    const total = Math.max(a.length, b.length, 1);
    return unchanged / total;
};

/** Diffs one page's old records against its new (candidate) records. Pure, no I/O. */
export const diffPageRecords = (oldRecords: ITextRecord[], newRecords: ITextRecord[]): IRecordDiff[] => {
    const matchedNew = new Set<number>();
    const diffs: IRecordDiff[] = [];

    for (const oldRecord of oldRecords) {
        let bestIndex = -1;
        let bestScore = 0.3; // minimum similarity to count as "the same record, possibly edited"
        newRecords.forEach((candidate, index) => {
            if (matchedNew.has(index)) return;
            const score = (samePosition(oldRecord, candidate) ? 0.3 : 0) + textSimilarity(oldRecord.text, candidate.text);
            if (score > bestScore) {
                bestScore = score;
                bestIndex = index;
            }
        });

        if (bestIndex === -1) {
            diffs.push({ status: 'removed', bounds: oldRecord.bounds, text: oldRecord.text });
            continue;
        }
        matchedNew.add(bestIndex);
        const newRecord = newRecords[bestIndex] as ITextRecord;
        if (newRecord.text === oldRecord.text) {
            diffs.push({ status: 'unchanged', bounds: newRecord.bounds, text: newRecord.text });
        } else {
            diffs.push({
                status: 'modified',
                bounds: newRecord.bounds,
                text: newRecord.text,
                words: toWordDiff(oldRecord.text, newRecord.text),
            });
        }
    }

    newRecords.forEach((candidate, index) => {
        if (!matchedNew.has(index)) diffs.push({ status: 'added', bounds: candidate.bounds, text: candidate.text });
    });

    return diffs;
};

/** Diffs every page. Pages are matched by page number; a page present on only one side is reported as fully added/removed. */
export const diffPages = (oldPages: IPageTextResult[], newPages: IPageTextResult[]): IPageTextDiff[] => {
    const newByPage = new Map(newPages.map((p) => [p.page, p]));
    const oldByPage = new Map(oldPages.map((p) => [p.page, p]));
    const allPageNumbers = [...new Set([...oldByPage.keys(), ...newByPage.keys()])].sort((a, b) => a - b);

    return allPageNumbers.map((page) => {
        const oldRecords = oldByPage.get(page)?.records ?? [];
        const newRecords = newByPage.get(page)?.records ?? [];
        return { page, records: diffPageRecords(oldRecords, newRecords) };
    });
};