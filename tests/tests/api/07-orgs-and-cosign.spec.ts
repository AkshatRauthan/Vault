import { afterAll, describe, expect, it } from 'vitest';
import {
  CosignRequestSchema,
  ErrorEnvelopeSchema,
  OrganisationSchema,
  UploadAcceptedSchema,
  VerificationResultSchema,
} from '../../src/core/contracts.ts';
import { buildDocxFixture, buildPptxFixture, buildXlsxFixture, MEDIA_TYPES } from '../../src/core/fixtures.ts';
import { VaultTestClient } from '../../src/core/vault-client.ts';

describe('Suite 07 — Organisations, RBAC Isolation & Multi-Party Co-Signing', () => {
  const owner = new VaultTestClient('org-owner');
  afterAll(() => owner.cleanupDocuments());
  const teammate = new VaultTestClient('org-teammate');
  const outsider = new VaultTestClient('org-outsider');
  const seed = `${Date.now().toString(36)}g7`;

  let teammateTag = '';
  let teammateUserId = '';
  let orgId = '';
  let docId = '';
  let verId = '';
  let docxBytes: Buffer;

  it('creates org, generates invite code, joins as teammate, and isolates outsider (403)', async () => {
    await owner.registerAndLogin(`${seed}o`);
    const mateCreds = await teammate.registerAndLogin(`${seed}m`);
    teammateTag = mateCreds.tag;
    teammateUserId = mateCreds.userId;
    await outsider.registerAndLogin(`${seed}x`);

    const created = await owner.request('/organisations', {
      method: 'POST',
      json: { name: `Acme Legal ${seed}`, slug: `acme-legal-${seed}` },
      suite: '07-orgs',
      expectStatus: 201,
    });
    const org = OrganisationSchema.parse(created.data.organisation ?? created.data);
    orgId = org.orgId;

    const invite = await owner.request(`/organisations/${orgId}/invites`, {
      method: 'POST',
      json: { role: 'member' },
      suite: '07-orgs',
      expectStatus: [200, 201],
    });
    const code = invite.data.invite?.code ?? invite.data.code;
    expect(code).toBeTruthy();

    await teammate.request('/organisations/join', {
      method: 'POST',
      json: { code },
      suite: '07-orgs',
      expectStatus: [200, 201],
    });

    // Outsider cannot inspect org details or activity
    await outsider.request(`/organisations/${orgId}`, {
      suite: '07-orgs',
      schema: ErrorEnvelopeSchema,
      expectStatus: [403, 404],
    });
  });

  it('uploads org-scoped DOCX and XLSX, then completes multi-party co-signing workflow', async () => {
    docxBytes = await buildDocxFixture(['Board Resolution 2026-Q4', 'Approved by Executive Committee.']);
    const upDocx = await owner.uploadFile('resolution.docx', docxBytes, MEDIA_TYPES.docx, {
      displayName: 'Board Resolution',
      orgId,
      suite: '07-orgs',
      format: 'docx',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    docId = upDocx.data.document?.documentId ?? upDocx.data.version.documentId;
    verId = upDocx.data.version.versionId;

    // Also verify org XLSX upload works seamlessly
    const xlsxBytes = await buildXlsxFixture([
      { name: 'CapTable', rows: [[{ ref: 'A1', value: 'Holder' }, { ref: 'B1', value: 100000 }]] },
    ]);
    const upXlsx = await owner.uploadFile('captable.xlsx', xlsxBytes, MEDIA_TYPES.xlsx, {
      displayName: 'Org Cap Table',
      orgId,
      suite: '07-orgs',
      format: 'xlsx',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    const xlsxDocId = upXlsx.data.document?.documentId ?? upXlsx.data.version.documentId;
    const xlsxVerId = upXlsx.data.version.versionId;

    // Outsider cannot download org document
    await outsider.request(`/documents/${docId}/versions/${verId}/download`, {
      suite: '07-orgs',
      expectStatus: [403, 404],
    });

    // Request co-signature from teammate
    const reqRes = await owner.request('/cosign/requests', {
      method: 'POST',
      json: {
        documentId: docId,
        versionId: verId,
        identifier: teammateTag,
        note: 'Please co-sign Q4 resolution',
      },
      suite: '07-orgs',
      expectStatus: [200, 201],
    });
    const cosignReq = CosignRequestSchema.parse(reqRes.data.request ?? reqRes.data);

    // Teammate sees request in inbox
    const inbox = await teammate.request('/cosign/inbox', {
      suite: '07-orgs',
      expectStatus: 200,
    });
    const inboxList: Array<{ requestId: string }> = inbox.data.requests ?? inbox.data;
    expect(inboxList.some((r) => r.requestId === cosignReq.requestId)).toBe(true);

    // Teammate signs
    const signedRes = await teammate.request(`/cosign/requests/${cosignReq.requestId}/sign`, {
      method: 'POST',
      json: {},
      suite: '07-orgs',
      expectStatus: 200,
    });
    const signedReq = CosignRequestSchema.parse(signedRes.data.request ?? signedRes.data);
    expect(signedReq.status).toBe('signed');

    // Verification now includes co-signature proof
    const verified = await owner.verifyLookup(docId, verId, 'resolution.docx', docxBytes, MEDIA_TYPES.docx, {
      suite: '07-orgs',
      format: 'docx',
      schema: VerificationResultSchema,
      expectStatus: 200,
    });
    expect(verified.data.byteEvidence.signatureValid).toBe(true);
    expect(verified.data.byteEvidence.byteIdentical).toBe(true);

    // Co-sign decline & revoke flows on the XLSX document
    const declineReqRes = await owner.request('/cosign/requests', {
      method: 'POST',
      json: { documentId: xlsxDocId, versionId: xlsxVerId, identifier: teammateTag, note: 'Decline test' },
      suite: '07-orgs',
      expectStatus: [200, 201],
    });
    const declineReq = CosignRequestSchema.parse(declineReqRes.data.request ?? declineReqRes.data);
    const declined = await teammate.request(`/cosign/requests/${declineReq.requestId}/decline`, {
      method: 'POST',
      json: {},
      suite: '07-orgs',
      expectStatus: 200,
    });
    expect(CosignRequestSchema.parse(declined.data.request ?? declined.data).status).toBe('declined');

    const pptxBytes = await buildPptxFixture([['Org Deck Slide 1']]);
    const upPptx = await owner.uploadFile('org-deck.pptx', pptxBytes, MEDIA_TYPES.pptx, {
      displayName: 'Org Deck',
      orgId,
      suite: '07-orgs',
      format: 'pptx',
      schema: UploadAcceptedSchema,
      expectStatus: 201,
    });
    const pptxDocId = upPptx.data.document?.documentId ?? upPptx.data.version.documentId;
    const pptxVerId = upPptx.data.version.versionId;

    const revokeReqRes = await owner.request('/cosign/requests', {
      method: 'POST',
      json: { documentId: pptxDocId, versionId: pptxVerId, identifier: teammateTag, note: 'Revoke test' },
      suite: '07-orgs',
      expectStatus: [200, 201],
    });
    const revokeReq = CosignRequestSchema.parse(revokeReqRes.data.request ?? revokeReqRes.data);
    await owner.request(`/cosign/requests/${revokeReq.requestId}`, {
      method: 'DELETE',
      suite: '07-orgs',
      expectStatus: [200, 204],
    });

    // Org role promotion (member -> admin) and member removal
    await owner.request(`/organisations/${orgId}/members/${teammateUserId}`, {
      method: 'PATCH',
      json: { role: 'admin' },
      suite: '07-orgs',
      expectStatus: [200, 204],
    });
    await owner.request(`/organisations/${orgId}/members/${teammateUserId}`, {
      method: 'DELETE',
      suite: '07-orgs',
      expectStatus: [200, 204],
    });
  });
});
