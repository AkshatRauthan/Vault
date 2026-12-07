import type { IDocumentHandler } from '@core/sign/document-handler';
import { XLSX_ROW_SEGMENTATION, XLSX_SHEET_PROFILE } from '@core/sign/sign.constants';
import { buildParagraphTree, PDF_PARAGRAPH_CANONICALIZATION } from '../pdf/pdf.paragraph-tree';
import { toParagraphIndex } from '../pdf/pdf.text';
import type { IPreflightLimits } from '../pdf/pdf.types';
import { runXlsxPreflight, sniffXlsx, XLSX_MEDIA_TYPE, XLSX_PREFLIGHT_POLICY } from './xlsx.preflight';

export const createXlsxDocumentHandler = (limits: IPreflightLimits): IDocumentHandler => ({
    mediaType: XLSX_MEDIA_TYPE,

    sniff: sniffXlsx,

    async preflight(file: Buffer) {
        const outcome = await runXlsxPreflight(file, limits);
        if (!outcome.preflightPassed) {
            return {
                accepted: false as const,
                reason: outcome.reason ?? 'malformed-or-unrecoverable',
                ...(outcome.detail ? { detail: outcome.detail } : {}),
            };
        }

        const tree = buildParagraphTree(outcome.pages);
        return {
            accepted: true as const,
            mediaType: XLSX_MEDIA_TYPE,
            policy: XLSX_PREFLIGHT_POLICY,
            parser: outcome.parser,
            contentEvidence: {
                profile: XLSX_SHEET_PROFILE,
                normalization: PDF_PARAGRAPH_CANONICALIZATION,
                segmentation: XLSX_ROW_SEGMENTATION,
                canonicalization: PDF_PARAGRAPH_CANONICALIZATION,
                unitCount: tree.pageCount,
                segmentCount: tree.segmentCount,
                root: tree.root,
                leafHashes: tree.leafHashes,
                rawUnits: toParagraphIndex(outcome.pages),
            },
        };
    },
});
