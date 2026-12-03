import { PDF_MAGIC, PREFLIGHT_POLICY } from './pdf.constants';
import { isTextProfileEligible, runPdfPreflight } from './pdf.handler';
import { buildParagraphTree, PDF_PARAGRAPH_PROFILE, PDF_PARAGRAPH_SEGMENTATION, PDF_PARAGRAPH_CANONICALIZATION } from './pdf.paragraph-tree';
import { toParagraphIndex } from './pdf.text';
import type { IDocumentHandler } from '@core/sign/document-handler';
import type { IPreflightLimits } from './pdf.types';

const MEDIA_TYPE = 'application/pdf';

/**
 * The PDF implementation of IDocumentHandler: runs the full preflight and, when every page extracted
 * cleanly, offers paragraph-level text evidence (vault-pdf-paragraph-v1). Otherwise the document is still acceptable for
 * strict-only signing, and the reason is returned so the caller can tell the user instead of downgrading silently.
 */
export const createPdfDocumentHandler = (limits: IPreflightLimits): IDocumentHandler => ({
    mediaType: MEDIA_TYPE,

    sniff: (head: Buffer): boolean => head.subarray(0, 1024).toString('latin1').includes(PDF_MAGIC),

    async preflight(file: Buffer) {
        const outcome = await runPdfPreflight(file, limits);
        if (!outcome.preflightPassed) {
            return { accepted: false as const, reason: outcome.reason, ...(outcome.detail ? { detail: outcome.detail } : {}) };
        }

        const base = { accepted: true as const, mediaType: MEDIA_TYPE, policy: PREFLIGHT_POLICY, parser: outcome.parser };
        if (!isTextProfileEligible(outcome)) {
            return { ...base, contentEvidenceUnavailableReason: 'Text could not be extracted from one or more pages' };
        }

        const tree = buildParagraphTree(outcome.pages);
        return {
            ...base,
            contentEvidence: {
                profile: PDF_PARAGRAPH_PROFILE,
                normalization: PDF_PARAGRAPH_CANONICALIZATION,
                segmentation: PDF_PARAGRAPH_SEGMENTATION,
                canonicalization: PDF_PARAGRAPH_CANONICALIZATION,
                unitCount: tree.pageCount,
                segmentCount: tree.segmentCount,
                root: tree.root,
                leafHashes: tree.leafHashes,
                // Compact page/paragraph text and line geometry is encrypted by document.service.ts.
                rawUnits: toParagraphIndex(outcome.pages),
            },
        };
    },
});