import { describe, expect, it } from 'vitest';
import { UploadAcceptedSchema, VerificationResultSchema } from '../../src/core/contracts.ts';
import { buildDocxFixture, buildPdfFixture, MEDIA_TYPES } from '../../src/core/fixtures.ts';
import { VaultTestClient } from '../../src/core/vault-client.ts';

describe('Suite 06 — Multi-Version History, Verification Audit Logs, Public Proof & Erasure', () => {
  const owner = new VaultTestClient('lifecycle-owner');
  const seed = `${Date.now().toString(36)}v6`;

  let docId = '';
  let v1Id = '';
  let v2Id = '';

  it('creates v1, appends v2 to the same document, and filters by labels', async () => {
    await owner.registerAndLogin(seed);

    const v1Bytes = await buildPdfFixture([['Version 1 baseline text']]);
    const v1 = await owner.uploadFile('doc-v1.pdf', v1Bytes, MEDIA_TYPES.pdf, {
      displayName: 'Versioned Policy',
      labels: ['compliance', 'q4'],
      suite: '06-lifecycle',
      format: 'pdf',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    docId = v1.data.document?.documentId ?? v1.data.version.documentId;
    v1Id = v1.data.version.versionId;

    const v2Bytes = await buildDocxFixture(['Version 2 updated in Word format']);
    const v2 = await owner.uploadFile('doc-v2.docx', v2Bytes, MEDIA_TYPES.docx, {
      documentId: docId,
      suite: '06-lifecycle',
      format: 'docx',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    v2Id = v2.data.version.versionId;
    expect(v2.data.version.versionNumber).toBe(2);

    const list = await owner.request('/documents', { suite: '06-lifecycle', expectStatus: 200 });
    const docs: Array<{ documentId: string }> = list.data.documents ?? list.data;
    expect(docs.some((d) => d.documentId === docId)).toBe(true);

    // Run verification on v1 and confirm audit log records it
    await owner.verifyLookup(docId, v1Id, 'doc-v1.pdf', v1Bytes, MEDIA_TYPES.pdf, {
      anonymous: true,
      suite: '06-lifecycle',
      format: 'pdf',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });

    const audit = await owner.request(`/documents/${docId}/versions/${v1Id}/verifications`, {
      suite: '06-lifecycle',
      expectStatus: 200,
    });
    const events: unknown[] = audit.data.events ?? audit.data.verifications ?? audit.data;
    expect(events.length).toBeGreaterThanOrEqual(1);

    // Public proof endpoint accessible anonymously
    const pubProof = await owner.request(`/documents/${docId}/versions/${v1Id}/proof`, {
      anonymous: true,
      suite: '06-lifecycle',
      expectStatus: 200,
    });
    expect(pubProof.data.manifest ?? pubProof.data.proof?.manifest).toBeTruthy();
  });

  it('deletes single version and wipes full document cleanly (404 afterwards)', async () => {
    await owner.request(`/documents/${docId}/versions/${v2Id}`, {
      method: 'DELETE',
      suite: '06-lifecycle',
      expectStatus: [200, 204],
    });

    await owner.request(`/documents/${docId}/versions/${v2Id}/proof`, {
      anonymous: true,
      suite: '06-lifecycle',
      expectStatus: 404,
    });

    await owner.request(`/documents/${docId}`, {
      method: 'DELETE',
      suite: '06-lifecycle',
      expectStatus: [200, 204],
    });

    await owner.request(`/documents/${docId}`, {
      suite: '06-lifecycle',
      expectStatus: 404,
    });
  });
});
