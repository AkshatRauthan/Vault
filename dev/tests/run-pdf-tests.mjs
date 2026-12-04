import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PDF_DIR = join(__dirname, 'pdfs');
const API_BASE = (process.env.VAULT_API_BASE || 'http://127.0.0.1:3300/api/v1').replace(/\/$/, '');

class VaultClient {
  constructor() {
    this.cookie = '';
    this.csrfToken = '';
  }

  captureSetCookie(headers) {
    const setCookies = typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : headers.get('set-cookie')
        ? [headers.get('set-cookie')]
        : [];
    for (const raw of setCookies) {
      const pair = raw.split(';')[0];
      if (pair) this.cookie = pair;
    }
  }

  async request(path, { method = 'GET', json, formData, anonymous = false } = {}) {
    const headers = {};
    if (!anonymous && this.cookie) headers.Cookie = this.cookie;
    if (!anonymous && method !== 'GET' && this.csrfToken) headers['X-CSRF-Token'] = this.csrfToken;

    let body;
    if (json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(json);
    } else if (formData !== undefined) {
      body = formData;
    }

    const res = await fetch(`${API_BASE}${path}`, { method, headers, body });
    if (!anonymous) this.captureSetCookie(res.headers);
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!anonymous && data?.csrfToken) this.csrfToken = data.csrfToken;
    return { status: res.status, data };
  }

  async uploadPdf(filename, displayName) {
    const bytes = readFileSync(join(PDF_DIR, filename));
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'application/pdf' }), filename);
    form.append('displayName', displayName);
    return this.request('/documents', { method: 'POST', formData: form });
  }

  async verifyPdf(documentId, versionId, filename, { anonymous = false } = {}) {
    const bytes = readFileSync(join(PDF_DIR, filename));
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'application/pdf' }), filename);
    return this.request(`/documents/${documentId}/versions/${versionId}/verify`, {
      method: 'POST',
      formData: form,
      anonymous,
    });
  }
}

function formatWordDiff(change) {
  if (Array.isArray(change.words) && change.words.length > 0) {
    const removed = change.words.filter((w) => w.status === 'removed').map((w) => w.text.trim()).filter(Boolean);
    const added = change.words.filter((w) => w.status === 'added').map((w) => w.text.trim()).filter(Boolean);
    const parts = [];
    if (removed.length) parts.push(`- [${removed.join(' | ')}]`);
    if (added.length) parts.push(`+ [${added.join(' | ')}]`);
    return parts.join('  ');
  }
  const text = change.current?.text || change.original?.text;
  return text ? `"${text}"` : '(text hidden for anonymous verifier)';
}

async function main() {
  const client = new VaultClient();
  const suffix = Date.now().toString(36);
  const results = [];

  const pass = (name, detail = '') => {
    results.push({ name, ok: true });
    console.log(`✅ PASS | ${name}${detail ? ` — ${detail}` : ''}`);
  };
  const fail = (name, detail = '') => {
    results.push({ name, ok: false });
    console.log(`❌ FAIL | ${name}${detail ? ` — ${detail}` : ''}`);
  };

  console.log(`\nVault PDF Test Runner -> ${API_BASE}`);
  console.log('============================================================\n');

  // 1. Register isolated test account
  const reg = await client.request('/auth/register', {
    method: 'POST',
    json: {
      name: 'PDF Suite Runner',
      tag: `pdf_${suffix}`,
      email: `pdf.${suffix}@example.com`,
      password: 'Vault@Test2026!',
    },
  });
  if (reg.status !== 201) {
    console.error('Could not register test user:', reg.status, reg.data);
    process.exit(1);
  }
  pass('Register test user', `@pdf_${suffix}`);

  // 2. Preflight rejection tests
  console.log('\n--- Group B: Preflight Rejections (422) ---');
  const rejections = [
    ['06-reject-javascript.pdf', 'javascript-or-launch-action'],
    ['07-reject-signature.pdf', 'existing-signature'],
    ['08-reject-xfa.pdf', 'xfa-form'],
    ['09-reject-not-a-pdf.pdf', 'unsupported-media-type'],
    ['10-reject-malformed.pdf', 'malformed-or-unrecoverable'],
    ['22-reject-encrypted.pdf', 'encrypted'],
  ];

  for (const [file, expectedReason] of rejections) {
    const res = await client.uploadPdf(file, `Reject ${file}`);
    const ok = res.status === 422 && res.data?.accepted === false && res.data?.reason === expectedReason;
    if (ok) pass(`Reject ${file}`, `422 ${res.data.reason}`);
    else fail(`Reject ${file}`, `got ${res.status} ${JSON.stringify(res.data)}`);
  }

  // 3. Sign all parent PDFs
  console.log('\n--- Signing Parent PDFs ---');
  const parents = {};
  const parentFiles = [
    ['01-contract-original.pdf', 'Contract Original'],
    ['11-multipage-6p-original.pdf', '6-Page Agreement'],
    ['13-two-column-original.pdf', '2-Column Brief'],
    ['15-three-column-original.pdf', '3-Column Spec'],
    ['17-unicode-original.pdf', 'Unicode Clause'],
    ['19-blank-vector-only.pdf', 'Blank Vector Page'],
    ['20-single-paragraph-original.pdf', 'Single Leaf'],
  ];

  for (const [file, title] of parentFiles) {
    const res = await client.uploadPdf(file, title);
    if (res.status === 201 && res.data?.accepted) {
      parents[file] = {
        documentId: res.data.document.documentId,
        versionId: res.data.version.versionId,
        profile: res.data.version.profile,
      };
      pass(`Sign ${file}`, `${res.data.version.profile} (${res.data.document.documentId.slice(0, 8)})`);
    } else {
      fail(`Sign ${file}`, `status ${res.status} ${JSON.stringify(res.data)}`);
    }
  }

  // 4. Verification matrix
  console.log('\n--- Group A & C: Verification & Pinpointed Diffs ---');
  const verifyCases = [
    { file: '01-contract-original.pdf', parent: '01-contract-original.pdf', expectIdentical: true, expectChanges: 0 },
    { file: '02-contract-modified-1-para.pdf', parent: '01-contract-original.pdf', expectIdentical: false, minChanges: 1 },
    { file: '03-contract-added-removed.pdf', parent: '01-contract-original.pdf', expectIdentical: false, minChanges: 2 },
    { file: '04-contract-moved-reflow.pdf', parent: '01-contract-original.pdf', expectIdentical: false, minChanges: 1 },
    { file: '05-contract-metadata-only.pdf', parent: '01-contract-original.pdf', expectIdentical: false, expectChanges: 0, expectParaRootMatch: true },
    { file: '23-single-file-2-edits.pdf', parent: '01-contract-original.pdf', expectIdentical: false, minChanges: 2 },
    { file: '24-single-file-3-edits.pdf', parent: '01-contract-original.pdf', expectIdentical: false, minChanges: 3 },
    { file: '25-single-file-mixed-3-changes.pdf', parent: '01-contract-original.pdf', expectIdentical: false, minChanges: 3 },
    { file: '12-multipage-6p-multi-edits.pdf', parent: '11-multipage-6p-original.pdf', expectIdentical: false, minChanges: 4 },
    { file: '14-two-column-modified.pdf', parent: '13-two-column-original.pdf', expectIdentical: false, minChanges: 2 },
    { file: '16-three-column-modified.pdf', parent: '15-three-column-original.pdf', expectIdentical: false, minChanges: 2 },
    { file: '18-unicode-modified.pdf', parent: '17-unicode-original.pdf', expectIdentical: false, minChanges: 1 },
    { file: '19-blank-vector-only.pdf', parent: '19-blank-vector-only.pdf', expectIdentical: true, expectChanges: 0 },
    { file: '21-single-paragraph-modified.pdf', parent: '20-single-paragraph-original.pdf', expectIdentical: false, minChanges: 1 },
  ];

  for (const tc of verifyCases) {
    const p = parents[tc.parent];
    if (!p) {
      fail(`Verify ${tc.file}`, `missing parent ${tc.parent}`);
      continue;
    }
    const res = await client.verifyPdf(p.documentId, p.versionId, tc.file);
    if (res.status !== 200) {
      fail(`Verify ${tc.file}`, `HTTP ${res.status}`);
      continue;
    }
    const byte = res.data.byteEvidence;
    const para = res.data.paragraphEvidence;
    const changes = para?.changes || [];

    const sigOk = byte.certificateValid && byte.signerBinding && byte.signatureValid;
    const identicalOk = byte.byteIdentical === tc.expectIdentical;
    const changesOk = tc.expectChanges !== undefined
      ? changes.length === tc.expectChanges
      : changes.length >= (tc.minChanges ?? 1);
    const rootOk = tc.expectParaRootMatch !== undefined ? para?.rootMatches === tc.expectParaRootMatch : true;

    const label = `${tc.file} (parent: ${tc.parent})`;
    if (sigOk && identicalOk && changesOk && rootOk) {
      pass(label, `byteIdentical=${byte.byteIdentical}, changes=${changes.length}`);
    } else {
      fail(label, `sig=${sigOk}, byteIdentical=${byte.byteIdentical}, changes=${changes.length}, rootMatches=${para?.rootMatches}`);
    }

    for (const [idx, ch] of changes.entries()) {
      const pageStr = ch.status === 'moved' && ch.original?.page !== ch.current?.page
        ? `Page ${ch.original?.page} -> ${ch.current?.page}`
        : `Page ${ch.current?.page || ch.original?.page || ch.page}`;
      console.log(`   [${idx + 1}] ${ch.status.toUpperCase()} (${pageStr}): ${formatWordDiff(ch)}`);
    }
  }

  // 5. Anonymous verification privacy check
  console.log('\n--- Anonymous Public Verification Check ---');
  const anonParent = parents['01-contract-original.pdf'];
  const anonRes = await client.verifyPdf(anonParent.documentId, anonParent.versionId, '23-single-file-2-edits.pdf', {
    anonymous: true,
  });
  const anonChanges = anonRes.data?.paragraphEvidence?.changes || [];
  const textHidden = anonChanges.length === 2 && anonChanges.every((c) => !c.words && !c.current?.text && !c.original?.text);
  if (anonRes.status === 200 && textHidden) {
    pass('Anonymous verification hides owner text while returning 2 change locations');
  } else {
    fail('Anonymous verification privacy check', `status=${anonRes.status}, changes=${anonChanges.length}`);
  }

  const passedCount = results.filter((r) => r.ok).length;
  console.log(`\n============================================================`);
  console.log(`Final Result: ${passedCount}/${results.length} passed`);
  if (passedCount !== results.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
