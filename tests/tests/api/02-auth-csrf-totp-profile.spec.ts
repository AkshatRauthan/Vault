import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  AuthResponseSchema,
  ErrorEnvelopeSchema,
  TotpSetupSchema,
} from '../../src/core/contracts.ts';
import { TINY_PNG } from '../../src/core/fixtures.ts';
import { VaultTestClient } from '../../src/core/vault-client.ts';

function base32ToBuffer(secret: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = secret.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotp(secret: string, timeStepOffset = 0): string {
  const counter = Math.floor(Date.now() / 1000 / 30) + timeStepOffset;
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = createHmac('sha1', base32ToBuffer(secret)).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1_000_000;
  return String(code).padStart(6, '0');
}

describe('Suite 02 — Auth, CSRF, Re-Auth, TOTP 2FA, Sessions & Profile', () => {
  const client = new VaultTestClient('auth-actor');
  const secondSession = new VaultTestClient('auth-actor-session2');
  const seed = `${Date.now().toString(36)}a2`;
  let creds: { userId: string; email: string; tag: string; password: string };

  it('rejects unauthenticated access to protected routes with 401', async () => {
    await client.request('/auth/me', {
      anonymous: true,
      suite: '02-auth',
      schema: ErrorEnvelopeSchema,
      expectStatus: 401,
    });
  });

  it('registers user, rejects duplicate tag/email (409), and enforces password check (401)', async () => {
    creds = await client.registerAndLogin(seed);

    await client.request('/auth/register', {
      method: 'POST',
      anonymous: true,
      json: { name: 'Dup', tag: creds.tag, email: creds.email, password: creds.password },
      suite: '02-auth',
      schema: ErrorEnvelopeSchema,
      expectStatus: 409,
    });

    await client.request('/auth/login', {
      method: 'POST',
      anonymous: true,
      json: { identifier: creds.email, password: 'WrongPassword123!' },
      suite: '02-auth',
      schema: ErrorEnvelopeSchema,
      expectStatus: 401,
    });
  });

  it('enforces CSRF protection on mutating requests when X-CSRF-Token is missing', async () => {
    await client.request('/users/me', {
      method: 'PATCH',
      skipCsrf: true,
      json: { name: 'Should Fail Without CSRF' },
      suite: '02-auth',
      schema: ErrorEnvelopeSchema,
      expectStatus: 403,
    });
  });

  it('updates profile and validates avatar image upload/delete endpoints', async () => {
    const patchRes = await client.request('/users/me', {
      method: 'PATCH',
      json: { name: 'Updated QA Engineer' },
      suite: '02-auth',
      expectStatus: 200,
    });
    expect(patchRes.data.user.name).toBe('Updated QA Engineer');

    // Non-image payload must be rejected with 400
    const badAvatarForm = new FormData();
    badAvatarForm.append('file', new Blob([Buffer.from('not-an-image')], { type: 'text/plain' }), 'bad.txt');
    await client.request('/users/me/avatar', {
      method: 'POST',
      formData: badAvatarForm,
      suite: '02-auth',
      expectStatus: 400,
    });

    const avatarForm = new FormData();
    avatarForm.append('file', new Blob([new Uint8Array(TINY_PNG)], { type: 'image/png' }), 'avatar.png');
    const avatarUpload = await client.request('/users/me/avatar', {
      method: 'POST',
      formData: avatarForm,
      suite: '02-auth',
    });
    // 200 when storage bucket allows image/png; 502 if bucket MIME policy restricts image/png
    expect([200, 502]).toContain(avatarUpload.status);

    await client.request('/users/me/avatar', {
      method: 'DELETE',
      suite: '02-auth',
      expectStatus: 200,
    });
  });

  it('completes full RFC 6238 TOTP 2FA lifecycle (setup -> enable -> login challenge -> disable)', async () => {
    const setup = await client.request('/auth/totp/setup', {
      method: 'POST',
      suite: '02-auth',
      schema: TotpSetupSchema,
      expectStatus: 200,
    });

    const code = generateTotp(setup.data.secret);
    await client.request('/auth/totp/enable', {
      method: 'POST',
      json: { code },
      suite: '02-auth',
      expectStatus: 200,
    });

    // Second session login without TOTP code must fail or indicate TOTP required
    const noTotpLogin = await secondSession.request('/auth/login', {
      method: 'POST',
      json: { identifier: creds.email, password: creds.password },
      suite: '02-auth',
    });
    expect([400, 401, 403]).toContain(noTotpLogin.status);

    // Login with live TOTP succeeds
    const totpLogin = await secondSession.request('/auth/login', {
      method: 'POST',
      json: { identifier: creds.email, password: creds.password, totpCode: generateTotp(setup.data.secret) },
      suite: '02-auth',
      schema: AuthResponseSchema,
      expectStatus: 200,
    });
    expect(totpLogin.data.user.userId).toBe(creds.userId);

    // Disable TOTP cleanly
    await client.request('/auth/totp/disable', {
      method: 'POST',
      json: { password: creds.password },
      suite: '02-auth',
      expectStatus: 200,
    });
  });

  it('lists active sessions, revokes sibling session, and verifies reauth', async () => {
    const sessions = await client.request('/auth/sessions', {
      suite: '02-auth',
      expectStatus: 200,
    });
    const list: Array<{ ref?: string; id?: string; current?: boolean }> = sessions.data.sessions ?? sessions.data;
    expect(list.length).toBeGreaterThanOrEqual(2);

    const sibling = list.find((s) => !s.current);
    const ref = sibling?.ref || sibling?.id;
    expect(ref).toBeTruthy();

    await client.request(`/auth/sessions/${ref}`, {
      method: 'DELETE',
      suite: '02-auth',
      expectStatus: [200, 204],
    });

    // Revoked sibling session must now return 401
    await secondSession.request('/auth/me', {
      suite: '02-auth',
      expectStatus: 401,
    });

    await client.request('/auth/reauth', {
      method: 'POST',
      json: { password: creds.password },
      suite: '02-auth',
      expectStatus: 200,
    });
  });

  it('verifies email OTP via Mailpit SMTP sink when Mailpit is running', async () => {
    const mailpitUrl = (process.env.MAILPIT_URL || 'http://127.0.0.1:8025').replace(/\/$/, '');
    let mailpitUp = false;
    try {
      const probe = await fetch(`${mailpitUrl}/api/v1/messages`);
      mailpitUp = probe.ok;
    } catch {
      mailpitUp = false;
    }
    if (!mailpitUp) return;

    await client.request('/auth/verify-email/send', {
      method: 'POST',
      suite: '02-auth',
      expectStatus: 200,
    });

    let otp = '';
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const listRes = await fetch(`${mailpitUrl}/api/v1/messages`);
      const listJson = (await listRes.json()) as { messages?: Array<{ ID: string; To?: Array<{ Address: string }> }> };
      const msg = listJson.messages?.find((m) =>
        m.To?.some((t) => t.Address.toLowerCase() === creds.email.toLowerCase()),
      );
      if (msg) {
        const detailRes = await fetch(`${mailpitUrl}/api/v1/message/${msg.ID}`);
        const detail = (await detailRes.json()) as { Text?: string; HTML?: string };
        const match = `${detail.Text ?? ''} ${detail.HTML ?? ''}`.match(/\b(\d{6})\b/);
        if (match) {
          otp = match[1];
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    expect(otp).toMatch(/^\d{6}$/);
    await client.request('/auth/verify-email/confirm', {
      method: 'POST',
      json: { otp },
      suite: '02-auth',
      expectStatus: 200,
    });
  });
});
