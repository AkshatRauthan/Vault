import { afterAll, describe, expect, it } from 'vitest';
import {
  UploadAcceptedSchema,
  UploadRejectedSchema,
  VerificationResultSchema,
} from '../../src/core/contracts.ts';
import {
  buildDocxFixture,
  buildPptxFixture,
  buildXlsxFixture,
  MEDIA_TYPES,
} from '../../src/core/fixtures.ts';
import { VaultTestClient } from '../../src/core/vault-client.ts';

describe('Suite 05 — DOCX, XLSX & PPTX Full 3-Stage Pipelines, Embedded Proofs & Security Rejections', () => {
  const owner = new VaultTestClient('ooxml-owner');
  afterAll(() => owner.cleanupDocuments());
  const seed = `${Date.now().toString(36)}x5`;

  it('registers isolated OOXML test account and rejects macro/encrypted/malformed/spoofed files (422)', async () => {
    await owner.registerAndLogin(seed);

    const rejections: Array<[string, Buffer, string, string, string]> = [
      ['macro.docx', await buildDocxFixture(['x'], { includeMacro: true }), MEDIA_TYPES.docx, 'docx', 'javascript-or-launch-action'],
      ['enc.docx', await buildDocxFixture(['x'], { includeEncrypted: true }), MEDIA_TYPES.docx, 'docx', 'encrypted'],
      ['bad.docx', Buffer.from('NOT_ZIP'), MEDIA_TYPES.docx, 'docx', 'unsupported-media-type'],
      ['macro.xlsx', await buildXlsxFixture([{ name: 'S1', rows: [[{ ref: 'A1', value: 1 }]] }], { includeMacro: true }), MEDIA_TYPES.xlsx, 'xlsx', 'javascript-or-launch-action'],
      ['enc.xlsx', await buildXlsxFixture([{ name: 'S1', rows: [[{ ref: 'A1', value: 1 }]] }], { includeEncrypted: true }), MEDIA_TYPES.xlsx, 'xlsx', 'encrypted'],
      ['macro.pptx', await buildPptxFixture([['x']], { includeMacro: true }), MEDIA_TYPES.pptx, 'pptx', 'javascript-or-launch-action'],
      ['enc.pptx', await buildPptxFixture([['x']], { includeEncrypted: true }), MEDIA_TYPES.pptx, 'pptx', 'encrypted'],
    ];

    for (const [name, bytes, mediaType, fmt, expectedReason] of rejections) {
      const res = await owner.uploadFile(name, bytes, mediaType, {
        displayName: name,
        suite: '05-ooxml',
        format: fmt,
        schema: UploadRejectedSchema,
        expectStatus: 422,
      });
      expect(res.data.reason).toBe(expectedReason);
    }
  });

  it('runs complete DOCX pipeline: sign -> lossless embedded download -> verify-embedded -> diff localization & redaction', async () => {
    const orig = await buildDocxFixture([
      'Article 1: Service Scope and Deliverables.',
      'Article 2: Monthly retainer is $12,000 USD.',
      'Article 3: Governing law is California.',
    ]);

    const up = await owner.uploadFile('contract.docx', orig, MEDIA_TYPES.docx, {
      displayName: 'MSA Word Contract',
      suite: '05-ooxml',
      format: 'docx',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    expect(up.data.version.mediaType).toBe(MEDIA_TYPES.docx);
    expect(up.data.proof.manifest.profile).toBe('vault-docx-paragraph-v1');

    const docId = up.data.document?.documentId ?? up.data.version.documentId;
    const verId = up.data.version.versionId;

    const dl = await owner.request(`/documents/${docId}/versions/${verId}/download`, {
      binary: true,
      suite: '05-ooxml',
      format: 'docx',
      expectStatus: 200,
    });
    expect(dl.headers.get('content-type')).toContain(MEDIA_TYPES.docx);
    expect(dl.headers.get('content-disposition')).toContain('.docx');

    const emb = await owner.verifyEmbedded('contract-emb.docx', dl.rawBuffer!, MEDIA_TYPES.docx, {
      anonymous: true,
      suite: '05-ooxml',
      format: 'docx',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(emb.data.mediaType).toBe(MEDIA_TYPES.docx);
    expect(emb.data.byteEvidence.signatureValid).toBe(true);
    expect(emb.data.byteEvidence.byteIdentical).toBe(true);

    // Modified paragraph
    const mod = await buildDocxFixture([
      'Article 1: Service Scope and Deliverables.',
      'Article 2: Monthly retainer is $18,500 USD.',
      'Article 3: Governing law is California.',
    ]);
    const modRes = await owner.verifyLookup(docId, verId, 'mod.docx', mod, MEDIA_TYPES.docx, {
      suite: '05-ooxml',
      format: 'docx',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(modRes.data.byteEvidence.byteIdentical).toBe(false);
    expect(modRes.data.paragraphEvidence?.changes.some((c) => c.status === 'modified')).toBe(true);

    // Anonymous redaction
    const anonRes = await owner.verifyLookup(docId, verId, 'mod.docx', mod, MEDIA_TYPES.docx, {
      anonymous: true,
      suite: '05-ooxml',
      format: 'docx',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(anonRes.data.paragraphEvidence?.changes[0].original?.text).toBeUndefined();

    // Metadata-only change (creator changed, text identical) -> rootMatches: true
    const meta = await buildDocxFixture(
      [
        'Article 1: Service Scope and Deliverables.',
        'Article 2: Monthly retainer is $12,000 USD.',
        'Article 3: Governing law is California.',
      ],
      { creator: 'Different Author' },
    );
    const metaRes = await owner.verifyLookup(docId, verId, 'meta.docx', meta, MEDIA_TYPES.docx, {
      suite: '05-ooxml',
      format: 'docx',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(metaRes.data.byteEvidence.byteIdentical).toBe(false);
    expect(metaRes.data.paragraphEvidence?.rootMatches).toBe(true);
  });

  it('runs complete XLSX pipeline: multi-sheet + formulas -> lossless embedded round-trip -> row/cell diff', async () => {
    const orig = await buildXlsxFixture([
      {
        name: 'Revenue',
        rows: [
          [{ ref: 'A1', value: 'Quarter' }, { ref: 'B1', value: 'Amount' }],
          [{ ref: 'A2', value: 'Q1' }, { ref: 'B2', value: 50000 }],
          [{ ref: 'A3', value: 'Total' }, { ref: 'B3', value: 50000, formula: 'SUM(B2:B2)' }],
        ],
      },
      {
        name: 'Assumptions',
        rows: [[{ ref: 'A1', value: 'Currency' }, { ref: 'B1', value: 'USD' }]],
      },
    ]);

    const up = await owner.uploadFile('financials.xlsx', orig, MEDIA_TYPES.xlsx, {
      displayName: 'Q1 Financials XLSX',
      suite: '05-ooxml',
      format: 'xlsx',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    expect(up.data.version.mediaType).toBe(MEDIA_TYPES.xlsx);
    expect(up.data.proof.manifest.profile).toBe('vault-xlsx-sheet-v1');

    const docId = up.data.document?.documentId ?? up.data.version.documentId;
    const verId = up.data.version.versionId;

    const dl = await owner.request(`/documents/${docId}/versions/${verId}/download`, {
      binary: true,
      suite: '05-ooxml',
      format: 'xlsx',
      expectStatus: 200,
    });
    expect(dl.headers.get('content-disposition')).toContain('.xlsx');

    const emb = await owner.verifyEmbedded('financials-emb.xlsx', dl.rawBuffer!, MEDIA_TYPES.xlsx, {
      suite: '05-ooxml',
      format: 'xlsx',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(emb.data.mediaType).toBe(MEDIA_TYPES.xlsx);
    expect(emb.data.byteEvidence.byteIdentical).toBe(true);

    // Tamper cell B2 on Sheet 1 (50000 -> 99000)
    const mod = await buildXlsxFixture([
      {
        name: 'Revenue',
        rows: [
          [{ ref: 'A1', value: 'Quarter' }, { ref: 'B1', value: 'Amount' }],
          [{ ref: 'A2', value: 'Q1' }, { ref: 'B2', value: 99000 }],
          [{ ref: 'A3', value: 'Total' }, { ref: 'B3', value: 50000, formula: 'SUM(B2:B2)' }],
        ],
      },
      {
        name: 'Assumptions',
        rows: [[{ ref: 'A1', value: 'Currency' }, { ref: 'B1', value: 'USD' }]],
      },
    ]);
    const modRes = await owner.verifyLookup(docId, verId, 'mod.xlsx', mod, MEDIA_TYPES.xlsx, {
      suite: '05-ooxml',
      format: 'xlsx',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(modRes.data.byteEvidence.byteIdentical).toBe(false);
    expect(modRes.data.paragraphEvidence?.changes.some((c) => c.status === 'modified' && (c.page ?? c.current?.page) === 1)).toBe(true);
  });

  it('runs complete PPTX pipeline: multi-slide deck -> lossless embedded round-trip -> slide diff localization', async () => {
    const orig = await buildPptxFixture([
      ['Board Update Q4', 'Presented by Vault Leadership'],
      ['Key Metric: ARR reached $4.2M', 'Net Retention: 118%'],
    ]);

    const up = await owner.uploadFile('board-deck.pptx', orig, MEDIA_TYPES.pptx, {
      displayName: 'Board Deck PPTX',
      suite: '05-ooxml',
      format: 'pptx',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    expect(up.data.version.mediaType).toBe(MEDIA_TYPES.pptx);
    expect(up.data.proof.manifest.profile).toBe('vault-pptx-slide-v1');

    const docId = up.data.document?.documentId ?? up.data.version.documentId;
    const verId = up.data.version.versionId;

    const dl = await owner.request(`/documents/${docId}/versions/${verId}/download`, {
      binary: true,
      suite: '05-ooxml',
      format: 'pptx',
      expectStatus: 200,
    });
    expect(dl.headers.get('content-disposition')).toContain('.pptx');

    const emb = await owner.verifyEmbedded('board-emb.pptx', dl.rawBuffer!, MEDIA_TYPES.pptx, {
      suite: '05-ooxml',
      format: 'pptx',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(emb.data.mediaType).toBe(MEDIA_TYPES.pptx);
    expect(emb.data.byteEvidence.byteIdentical).toBe(true);

    // Tamper Slide 2
    const mod = await buildPptxFixture([
      ['Board Update Q4', 'Presented by Vault Leadership'],
      ['Key Metric: ARR reached $8.9M', 'Net Retention: 118%'],
    ]);
    const modRes = await owner.verifyLookup(docId, verId, 'mod.pptx', mod, MEDIA_TYPES.pptx, {
      suite: '05-ooxml',
      format: 'pptx',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(modRes.data.byteEvidence.byteIdentical).toBe(false);
    expect(modRes.data.paragraphEvidence?.changes.some((c) => c.status === 'modified' && (c.page ?? c.current?.page) === 2)).toBe(true);
  });
});
