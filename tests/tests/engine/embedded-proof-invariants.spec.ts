import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { embedVaultProofInZip, extractVaultProofFromZip } from '@core/ooxml/zip-proof';
import {
  VAULT_EMBEDDED_PROOF_SCHEMA,
  embedVaultProofInPdf,
  extractVaultProofFromPdf,
  type IEmbeddedVaultPayload,
} from '@core/pdf/pdf.embedded-proof';
import { buildDocxFixture, buildPdfFixture, buildPptxFixture, buildXlsxFixture } from '../../src/core/fixtures.ts';

function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

function makeDummyPayload(documentId: string, versionId: string): IEmbeddedVaultPayload {
  return {
    schema: VAULT_EMBEDDED_PROOF_SCHEMA,
    documentId,
    versionId,
    manifest: {
      schema: 'vault-signature/v1',
      profile: 'vault-strict-v1',
      document: { sha256: '0'.repeat(64), sizeBytes: 1234, mediaType: 'application/pdf' },
      merkle: { spec: 'vault-merkle-v1', chunkSizeBytes: 65536, chunkCount: 1, root: '1'.repeat(64) },
      preflight: { policy: 'test', parser: 'test' },
      signerUserId: 'usr_1',
      key: { keyId: 'key_1', keyVersion: 1, algorithm: 'ed25519' },
    } as unknown as IEmbeddedVaultPayload['manifest'],
    signature: Buffer.alloc(64, 7).toString('base64'),
    certificate: {} as IEmbeddedVaultPayload['certificate'],
    segmentIndex: {
      leavesBase64: Buffer.alloc(32, 9).toString('base64'),
      chunkCount: 1,
      chunkSize: 65536,
      fileSize: 1234,
    },
  };
}

describe('Tier 1 — Byte-Lossless Embedded Proof Invariants', () => {
  it('restores exact original PDF bytes after embedding and extracting Vault proof', async () => {
    const rawPdf = await buildPdfFixture([['Contract Page 1'], ['Contract Page 2']]);
    const payload = makeDummyPayload('doc_pdf', 'ver_pdf');

    const embedded = embedVaultProofInPdf(rawPdf, payload);
    expect(embedded.length).toBeGreaterThan(rawPdf.length);

    const extracted = extractVaultProofFromPdf(embedded);
    expect(extracted.corrupted).toBe(false);
    expect(extracted.payload?.documentId).toBe('doc_pdf');
    expect(sha256Hex(extracted.rawPdf)).toBe(sha256Hex(rawPdf));
    expect(extracted.rawPdf.equals(rawPdf)).toBe(true);
  });

  it('restores exact original DOCX, XLSX, and PPTX bytes via ZIP EOCD proof embedding', async () => {
    const rawDocx = await buildDocxFixture(['Clause 1: Confidentiality', 'Clause 2: Governing Law']);
    const rawXlsx = await buildXlsxFixture([
      { name: 'Budget', rows: [[{ ref: 'A1', value: 'Item' }, { ref: 'B1', value: 1250 }]] },
    ]);
    const rawPptx = await buildPptxFixture([['Q4 Board Deck', 'Revenue up 24%']]);

    for (const [label, raw] of [
      ['docx', rawDocx],
      ['xlsx', rawXlsx],
      ['pptx', rawPptx],
    ] as const) {
      const payload = makeDummyPayload(`doc_${label}`, `ver_${label}`);
      const embedded = embedVaultProofInZip(raw, payload);
      expect(embedded.length).toBeGreaterThan(raw.length);

      const extracted = extractVaultProofFromZip(embedded);
      expect(extracted.corrupted).toBe(false);
      expect(extracted.payload?.versionId).toBe(`ver_${label}`);
      expect(sha256Hex(extracted.rawZip)).toBe(sha256Hex(raw));
      expect(extracted.rawZip.equals(raw)).toBe(true);
    }
  });

  it('flags corrupted ZIP EOCD proof comments without throwing', async () => {
    const rawDocx = await buildDocxFixture(['Corrupt test']);
    const embedded = embedVaultProofInZip(rawDocx, makeDummyPayload('doc_x', 'ver_x'));
    const corrupted = Buffer.from(embedded);
    corrupted[corrupted.length - 5] ^= 0xff;

    const extracted = extractVaultProofFromZip(corrupted);
    expect(extracted.corrupted).toBe(true);
    expect(extracted.payload).toBeNull();
  });
});
