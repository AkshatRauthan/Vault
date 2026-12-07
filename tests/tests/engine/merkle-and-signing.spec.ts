import { generateKeyPairSync, randomBytes, sign as nodeSign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  CHUNK_SIZE,
  ChunkFingerprinter,
  canonicalize,
  verifyEd25519,
} from '@core/crypto';
import { buildParagraphTree, canonicalizeParagraphText } from '@core/pdf/pdf.paragraph-tree';
import type { IPageTextResult } from '@core/pdf/pdf.types';

function makePage(page: number, texts: string[]): IPageTextResult {
  return {
    page,
    outcome: 'text-extracted',
    viewBox: [0, 0, 612, 792],
    records: [],
    paragraphs: texts.map((text, ordinal) => ({
      segmentId: `p${page}-${ordinal}`,
      page,
      ordinal,
      bounds: [0, ordinal * 20, 400, 16],
      lineBounds: [[0, ordinal * 20, 400, 16]],
      text,
    })),
  };
}

describe('Tier 1 — Cryptographic, Merkle & Canonicalization Invariants', () => {
  it('enforces RFC 8785 canonicalization determinism independent of object key insertion order', () => {
    const a = { z: 1, nested: { b: true, a: [3, 2, 1] }, m: 'café' };
    const b = { m: 'café', nested: { a: [3, 2, 1], b: true }, z: 1 };
    expect(canonicalize(a)).toBe(canonicalize(b));
  });

  it('localizes single-bit mutations to the exact 64 KiB Merkle chunk across boundaries', () => {
    const payload = randomBytes(CHUNK_SIZE * 3 + 17);
    const baseline = new ChunkFingerprinter();
    baseline.update(payload);
    const baseResult = baseline.finalize();

    expect(baseResult.chunkCount).toBe(4);
    expect(baseResult.leaves.length).toBe(4 * 32);

    for (const targetChunk of [0, 1, 2, 3]) {
      const mutated = Buffer.from(payload);
      const offset = targetChunk * CHUNK_SIZE + 5;
      mutated[offset] ^= 0xff;

      const fp = new ChunkFingerprinter();
      fp.update(mutated);
      const mutatedResult = fp.finalize();

      expect(mutatedResult.fileSha256).not.toBe(baseResult.fileSha256);
      expect(mutatedResult.merkleRoot).not.toBe(baseResult.merkleRoot);

      for (let i = 0; i < 4; i += 1) {
        const origSlice = baseResult.leaves.subarray(i * 32, (i + 1) * 32);
        const mutSlice = mutatedResult.leaves.subarray(i * 32, (i + 1) * 32);
        if (i === targetChunk) {
          expect(mutSlice.equals(origSlice)).toBe(false);
        } else {
          expect(mutSlice.equals(origSlice)).toBe(true);
        }
      }
    }
  });

  it('builds deterministic paragraph Merkle trees across 0-segment, 1-leaf, odd, and multi-page boundaries', () => {
    expect(() => buildParagraphTree([])).toThrow();

    const zeroSegTree = buildParagraphTree([makePage(1, [])]);
    expect(zeroSegTree.segmentCount).toBe(0);
    expect(zeroSegTree.pageCount).toBe(1);
    expect(zeroSegTree.root).toHaveLength(64);

    const singleTree = buildParagraphTree([makePage(1, ['Only paragraph'])]);
    expect(singleTree.segmentCount).toBe(1);
    expect(singleTree.leafHashes).toHaveLength(1);

    const oddTree = buildParagraphTree([
      makePage(1, ['Alpha', 'Beta']),
      makePage(2, ['Gamma']),
    ]);
    expect(oddTree.segmentCount).toBe(3);
    expect(oddTree.pageCount).toBe(2);
    expect(oddTree.root).not.toBe(singleTree.root);
  });

  it('normalizes Unicode NFC and whitespace deterministically', () => {
    const decomposed = 'cafe\u0301   Zurich\t\n  €12,500';
    const composed = 'café Zurich €12,500';
    expect(canonicalizeParagraphText(decomposed)).toBe(canonicalizeParagraphText(composed));
  });

  it('accepts valid Ed25519 signatures and rejects single-bit forged signatures or messages', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
    const rawPub = spkiDer.subarray(spkiDer.length - 32);

    const msg = Buffer.from(canonicalize({ documentId: 'doc_1', sha256: 'a'.repeat(64) }), 'utf8');
    const sig = nodeSign(null, msg, privateKey);

    expect(verifyEd25519(rawPub, msg, sig)).toBe(true);

    const tamperedMsg = Buffer.from(msg);
    tamperedMsg[0] ^= 0x01;
    expect(verifyEd25519(rawPub, tamperedMsg, sig)).toBe(false);

    const tamperedSig = Buffer.from(sig);
    tamperedSig[sig.length - 1] ^= 0x01;
    expect(verifyEd25519(rawPub, msg, tamperedSig)).toBe(false);
  });
});
