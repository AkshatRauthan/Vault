import type { IDocumentHandler } from '@core/sign/document-handler';
import { PPTX_PARAGRAPH_SEGMENTATION, PPTX_SLIDE_PROFILE } from '@core/sign/sign.constants';
import { buildParagraphTree, PDF_PARAGRAPH_CANONICALIZATION } from '../pdf/pdf.paragraph-tree';
import { toParagraphIndex } from '../pdf/pdf.text';
import type { IPreflightLimits } from '../pdf/pdf.types';
import { PPTX_MEDIA_TYPE, PPTX_PREFLIGHT_POLICY, runPptxPreflight, sniffPptx } from './pptx.preflight';

export const createPptxDocumentHandler = (limits: IPreflightLimits): IDocumentHandler => ({
    mediaType: PPTX_MEDIA_TYPE,

    sniff: sniffPptx,

    async preflight(file: Buffer) {
        const outcome = await runPptxPreflight(file, limits);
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
            mediaType: PPTX_MEDIA_TYPE,
            policy: PPTX_PREFLIGHT_POLICY,
            parser: outcome.parser,
            contentEvidence: {
                profile: PPTX_SLIDE_PROFILE,
                normalization: PDF_PARAGRAPH_CANONICALIZATION,
                segmentation: PPTX_PARAGRAPH_SEGMENTATION,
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
