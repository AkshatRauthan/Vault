import type { IDocumentHandler } from '@core/sign/document-handler';
import { DOCX_PARAGRAPH_PROFILE, DOCX_PARAGRAPH_SEGMENTATION } from '@core/sign/sign.constants';
import { buildParagraphTree, PDF_PARAGRAPH_CANONICALIZATION } from '../pdf/pdf.paragraph-tree';
import { toParagraphIndex } from '../pdf/pdf.text';
import type { IPreflightLimits } from '../pdf/pdf.types';
import { DOCX_MEDIA_TYPE, DOCX_PREFLIGHT_POLICY, runDocxPreflight, sniffDocx } from './docx.preflight';

export const createDocxDocumentHandler = (limits: IPreflightLimits): IDocumentHandler => ({
    mediaType: DOCX_MEDIA_TYPE,

    sniff: sniffDocx,

    async preflight(file: Buffer) {
        const outcome = await runDocxPreflight(file, limits);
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
            mediaType: DOCX_MEDIA_TYPE,
            policy: DOCX_PREFLIGHT_POLICY,
            parser: outcome.parser,
            contentEvidence: {
                profile: DOCX_PARAGRAPH_PROFILE,
                normalization: PDF_PARAGRAPH_CANONICALIZATION,
                segmentation: DOCX_PARAGRAPH_SEGMENTATION,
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
