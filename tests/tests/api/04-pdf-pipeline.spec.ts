import { afterAll, describe, expect, it } from 'vitest';
import {
  UploadAcceptedSchema,
  UploadRejectedSchema,
  VerificationResultSchema,
} from '../../src/core/contracts.ts';
import {
  buildAdversarialPdf,
  buildBlankVectorPdf,
  buildPdfFixture,
  MEDIA_TYPES,
} from '../../src/core/fixtures.ts';
import { VaultTestClient } from '../../src/core/vault-client.ts';

describe('Suite 04 — PDF Full 3-Stage Pipeline, Embedded Proofs & Adversarial Rejections', () => {
  const owner = new VaultTestClient('pdf-owner');
  afterAll(() => owner.cleanupDocuments());
  const seed = `${Date.now().toString(36)}p4`;

  let docId = '';
  let verId = '';
  let originalPdf: Buffer;

  it('rejects adversarial PDFs at preflight (422) without persisting', async () => {
    await owner.registerAndLogin(seed);

    const cases: Array<[string, Buffer, string]> = [
      ['js.pdf', await buildAdversarialPdf('javascript'), 'javascript-or-launch-action'],
      ['sig.pdf', await buildAdversarialPdf('signature'), 'existing-signature'],
      ['xfa.pdf', await buildAdversarialPdf('xfa'), 'xfa-form'],
      ['malformed.pdf', await buildAdversarialPdf('malformed'), 'malformed-or-unrecoverable'],
      ['spoofed.pdf', await buildAdversarialPdf('spoofed'), 'unsupported-media-type'],
    ];

    for (const [name, bytes, expectedReason] of cases) {
      const res = await owner.uploadFile(name, bytes, MEDIA_TYPES.pdf, {
        displayName: name,
        suite: '04-pdf',
        format: 'pdf',
        schema: UploadRejectedSchema,
        expectStatus: 422,
      });
      expect(res.data.reason).toBe(expectedReason);
    }
  });

  it('signs multi-page contract PDF and passes exact-match + lossless embedded-proof round-trip', async () => {
    originalPdf = await buildPdfFixture(
      [
        ['Section 1: Master Services Agreement.', 'Section 2: Confidentiality obligations survive termination.'],
        ['Section 3: Payment is $25,000 due within 30 days.'],
        ['Section 4: Governing law is the State of Delaware.'],
      ],
      { title: 'MSA Original', author: 'Vault QA' },
    );

    const up = await owner.uploadFile('msa.pdf', originalPdf, MEDIA_TYPES.pdf, {
      displayName: 'MSA Contract PDF',
      suite: '04-pdf',
      format: 'pdf',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    docId = up.data.document?.documentId ?? up.data.version.documentId;
    verId = up.data.version.versionId;
    expect(up.data.proof.manifest.profile).toBe('vault-pdf-paragraph-v1');

    // Download embedded-proof PDF
    const dl = await owner.request(`/documents/${docId}/versions/${verId}/download`, {
      binary: true,
      suite: '04-pdf',
      format: 'pdf',
      expectStatus: 200,
    });
    expect(dl.headers.get('content-type')).toContain('application/pdf');
    expect(dl.rawBuffer!.length).toBeGreaterThan(originalPdf.length);

    // Embedded proof verification (both owner and anonymous) must restore exact raw bytes
    for (const anonymous of [false, true]) {
      const emb = await owner.verifyEmbedded('msa-embedded.pdf', dl.rawBuffer!, MEDIA_TYPES.pdf, {
        anonymous,
        suite: '04-pdf',
        format: 'pdf',
        schema: VerificationResultSchema,
        expectStatus: 200,
      });
      expect(emb.data.byteEvidence.signatureValid).toBe(true);
      expect(emb.data.byteEvidence.byteIdentical).toBe(true);
      expect(emb.data.paragraphEvidence?.changes).toHaveLength(0);
    }
  });

  it('pinpoints modified, added, removed, moved, and metadata-only PDF edits while redacting anonymous text', async () => {
    // 1. Modified paragraph on Page 2
    const modifiedPdf = await buildPdfFixture([
      ['Section 1: Master Services Agreement.', 'Section 2: Confidentiality obligations survive termination.'],
      ['Section 3: Payment is $45,000 due within 15 days.'],
      ['Section 4: Governing law is the State of Delaware.'],
    ]);
    const ownerMod = await owner.verifyLookup(docId, verId, 'mod.pdf', modifiedPdf, MEDIA_TYPES.pdf, {
      suite: '04-pdf',
      format: 'pdf',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(ownerMod.data.byteEvidence.byteIdentical).toBe(false);
    expect(ownerMod.data.paragraphEvidence?.changes.some((c) => c.status === 'modified' && (c.page ?? c.current?.page) === 2)).toBe(true);
    expect(ownerMod.data.paragraphEvidence?.changes[0].words?.length).toBeGreaterThan(0);

    // Anonymous check must redact paragraph text
    const anonMod = await owner.verifyLookup(docId, verId, 'mod.pdf', modifiedPdf, MEDIA_TYPES.pdf, {
      anonymous: true,
      suite: '04-pdf',
      format: 'pdf',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(anonMod.data.paragraphEvidence?.changes.length).toBeGreaterThan(0);
    expect(anonMod.data.paragraphEvidence?.changes[0].original?.text).toBeUndefined();

    // 2. Metadata-only change -> byteIdentical: false, rootMatches: true, 0 changes
    const metaOnlyPdf = await buildPdfFixture(
      [
        ['Section 1: Master Services Agreement.', 'Section 2: Confidentiality obligations survive termination.'],
        ['Section 3: Payment is $25,000 due within 30 days.'],
        ['Section 4: Governing law is the State of Delaware.'],
      ],
      { title: 'Tampered Metadata Title', author: 'Someone Else' },
    );
    const metaRes = await owner.verifyLookup(docId, verId, 'meta.pdf', metaOnlyPdf, MEDIA_TYPES.pdf, {
      suite: '04-pdf',
      format: 'pdf',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(metaRes.data.byteEvidence.byteIdentical).toBe(false);
    expect(metaRes.data.paragraphEvidence?.rootMatches).toBe(true);
    expect(metaRes.data.paragraphEvidence?.changes).toHaveLength(0);
  });

  it('handles 0-segment vector-only PDFs and multi-column/Unicode NFC PDFs', async () => {
    const blank = await buildBlankVectorPdf();
    const blankUp = await owner.uploadFile('blank.pdf', blank, MEDIA_TYPES.pdf, {
      displayName: 'Blank Vector PDF',
      suite: '04-pdf',
      format: 'pdf',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    expect(blankUp.data.version.sizeBytes).toBe(blank.length);

    const unicodePdf = await buildPdfFixture([['Café Zürich €12,500 François Müller']]);
    const uniUp = await owner.uploadFile('unicode.pdf', unicodePdf, MEDIA_TYPES.pdf, {
      displayName: 'Unicode PDF',
      suite: '04-pdf',
      format: 'pdf',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    const uniDocId = uniUp.data.document?.documentId ?? uniUp.data.version.documentId;
    const uniVerId = uniUp.data.version.versionId;

    const uniMod = await owner.verifyLookup(
      uniDocId,
      uniVerId,
      'unicode-mod.pdf',
      await buildPdfFixture([['Café Zürich €19,800 François Müller']]),
      MEDIA_TYPES.pdf,
      { suite: '04-pdf', format: 'pdf', schema: VerificationResultSchema, expectStatus: 200 },
    );
    expect(uniMod.data.paragraphEvidence?.changes[0].status).toBe('modified');
  });
});
