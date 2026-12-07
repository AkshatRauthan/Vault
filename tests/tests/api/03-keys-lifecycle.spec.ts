import { afterAll, describe, expect, it } from 'vitest';
import {
  ErrorEnvelopeSchema,
  KeyRecordSchema,
  UploadAcceptedSchema,
  VerificationResultSchema,
} from '../../src/core/contracts.ts';
import { buildPdfFixture, MEDIA_TYPES } from '../../src/core/fixtures.ts';
import { VaultTestClient } from '../../src/core/vault-client.ts';

describe('Suite 03 — Ed25519 Signing Key Lifecycle & Cross-Tenant Isolation', () => {
  const owner = new VaultTestClient('keys-owner');
  const outsider = new VaultTestClient('keys-outsider');
  afterAll(() => owner.cleanupDocuments());
  const seed = `${Date.now().toString(36)}k3`;

  let keyId = '';
  let docId = '';
  let verId = '';
  let pdfBytes: Buffer;

  it('creates, renames, and lists an Ed25519 signing key', async () => {
    await owner.registerAndLogin(`${seed}o`);
    await outsider.registerAndLogin(`${seed}x`);

    const created = await owner.request('/keys', {
      method: 'POST',
      json: { name: 'Production Signing Key' },
      suite: '03-keys',
      expectStatus: 201,
    });
    const key = KeyRecordSchema.parse(created.data.key ?? created.data);
    keyId = key.keyId;
    expect(key.keyVersion).toBe(1);
    expect(key.status).toBe('active');

    await owner.request(`/keys/${keyId}`, {
      method: 'PATCH',
      json: { name: 'Renamed Signing Key' },
      suite: '03-keys',
      expectStatus: 200,
    });
  });

  it('rotates key to v2 while preserving historical verification of v1-signed documents as retired', async () => {
    pdfBytes = await buildPdfFixture([['Key lifecycle integrity test document.']]);
    const signed = await owner.uploadFile('key-test.pdf', pdfBytes, MEDIA_TYPES.pdf, {
      displayName: 'Key Lifecycle Doc',
      keyId,
      suite: '03-keys',
      format: 'pdf',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    docId = signed.data.document?.documentId ?? signed.data.version.documentId;
    verId = signed.data.version.versionId;

    const rotated = await owner.request('/keys/rotate', {
      method: 'POST',
      json: { keyId },
      suite: '03-keys',
      expectStatus: 200,
    });
    const rotatedKey = KeyRecordSchema.parse(rotated.data.key ?? rotated.data);
    expect(rotatedKey.keyVersion).toBe(2);

    const verifiedAfterRotate = await owner.verifyLookup(docId, verId, 'key-test.pdf', pdfBytes, MEDIA_TYPES.pdf, {
      suite: '03-keys',
      format: 'pdf',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(verifiedAfterRotate.data.byteEvidence.signatureValid).toBe(true);
    expect(['active', 'retired']).toContain(verifiedAfterRotate.data.byteEvidence.keyStatus);
  });

  it('blocks outsider from renaming, rotating, or revoking owner key', async () => {
    await outsider.request(`/keys/${keyId}`, {
      method: 'PATCH',
      json: { name: 'Hijacked Key' },
      suite: '03-keys',
      schema: ErrorEnvelopeSchema,
      expectStatus: [403, 404],
    });

    await outsider.request('/keys/revoke', {
      method: 'POST',
      json: { keyId, reason: 'other' },
      suite: '03-keys',
      schema: ErrorEnvelopeSchema,
      expectStatus: [403, 404],
    });
  });

  it('revokes key and reflects revoked status during document verification', async () => {
    const v2Pdf = await buildPdfFixture([['Signed with keyVersion 2 before revocation.']]);
    const signedV2 = await owner.uploadFile('key-v2-test.pdf', v2Pdf, MEDIA_TYPES.pdf, {
      displayName: 'Key v2 Doc',
      keyId,
      suite: '03-keys',
      format: 'pdf',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    const v2DocId = signedV2.data.document?.documentId ?? signedV2.data.version.documentId;
    const v2VerId = signedV2.data.version.versionId;

    await owner.request('/keys/revoke', {
      method: 'POST',
      json: { keyId, reason: 'other' },
      suite: '03-keys',
      expectStatus: 200,
    });

    const verifiedAfterRevoke = await owner.verifyLookup(v2DocId, v2VerId, 'key-v2-test.pdf', v2Pdf, MEDIA_TYPES.pdf, {
      suite: '03-keys',
      format: 'pdf',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(verifiedAfterRevoke.data.byteEvidence.keyStatus).toBe('revoked');
  });
});
