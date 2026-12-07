import type { ZodType } from 'zod';
import { normalizeEndpoint, telemetryBus } from './telemetry.ts';

export const DEFAULT_ORIGIN = (process.env.VAULT_ORIGIN || 'http://127.0.0.1:3300').replace(/\/$/, '');
export const API_V1_BASE = (process.env.VAULT_API_BASE || `${DEFAULT_ORIGIN}/api/v1`).replace(/\/$/, '');
export const HEALTH_URL = `${DEFAULT_ORIGIN}/api/health`;

export interface RequestOptions<T = unknown> {
  method?: string;
  json?: unknown;
  formData?: FormData;
  headers?: Record<string, string>;
  anonymous?: boolean;
  skipCsrf?: boolean;
  binary?: boolean;
  suite?: string;
  format?: string;
  schema?: ZodType<T>;
  expectStatus?: number | number[];
}

export interface ClientResponse<T = any> {
  status: number;
  headers: Headers;
  data: T;
  rawBuffer?: Buffer;
  durationMs: number;
}

export class VaultTestClient {
  public readonly actor: string;
  private cookies = new Map<string, string>();
  public csrfToken = '';
  public readonly uploadedDocIds = new Set<string>();

  constructor(actor = 'default') {
    this.actor = actor;
  }

  private captureCookies(headers: Headers): void {
    const rawList =
      typeof headers.getSetCookie === 'function'
        ? headers.getSetCookie()
        : headers.get('set-cookie')
          ? [headers.get('set-cookie') as string]
          : [];
    for (const raw of rawList) {
      const pair = raw.split(';')[0]?.trim();
      if (!pair) continue;
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const name = pair.slice(0, eq);
      const value = pair.slice(eq + 1);
      if (value === '' || raw.toLowerCase().includes('max-age=0')) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
  }

  private cookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  public clearSession(): void {
    this.cookies.clear();
    this.csrfToken = '';
  }

  async requestAbsolute<T = any>(url: string, opts: RequestOptions<T> = {}): Promise<ClientResponse<T>> {
    const method = (opts.method || 'GET').toUpperCase();
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };

    if (!opts.anonymous) {
      const cookieStr = this.cookieHeader();
      if (cookieStr) headers.Cookie = cookieStr;
      if (!opts.skipCsrf && method !== 'GET' && method !== 'HEAD' && this.csrfToken) {
        headers['X-CSRF-Token'] = this.csrfToken;
      }
    }

    let body: BodyInit | undefined;
    let reqBytes = 0;

    if (opts.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      const serialized = JSON.stringify(opts.json);
      reqBytes = Buffer.byteLength(serialized, 'utf8');
      body = serialized;
    } else if (opts.formData !== undefined) {
      body = opts.formData;
    }

    const started = performance.now();
    const res = await fetch(url, { method, headers, body });
    const durationMs = performance.now() - started;

    if (!opts.anonymous) {
      this.captureCookies(res.headers);
    }

    let rawBuffer: Buffer | undefined;
    let data: any = null;
    let resBytes = 0;

    if (opts.binary) {
      const ab = await res.arrayBuffer();
      rawBuffer = Buffer.from(ab);
      resBytes = rawBuffer.length;
    } else {
      const text = await res.text();
      resBytes = Buffer.byteLength(text, 'utf8');
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      if (!opts.anonymous && data && typeof data === 'object' && typeof data.csrfToken === 'string') {
        this.csrfToken = data.csrfToken;
      }
    }

    const pathname = new URL(url).pathname;
    telemetryBus.record({
      timestamp: new Date().toISOString(),
      suite: opts.suite || 'api',
      actor: this.actor,
      method,
      endpoint: normalizeEndpoint(pathname),
      status: res.status,
      durationMs: Number(durationMs.toFixed(2)),
      reqBytes,
      resBytes,
      format: opts.format,
    });

    if (opts.expectStatus !== undefined) {
      const expected = Array.isArray(opts.expectStatus) ? opts.expectStatus : [opts.expectStatus];
      if (!expected.includes(res.status)) {
        throw new Error(
          `Expected HTTP ${expected.join('|')} for ${method} ${pathname}, got ${res.status}: ${JSON.stringify(data)}`,
        );
      }
    }

    if (opts.schema && data !== null && !opts.binary) {
      const parsed = opts.schema.safeParse(data);
      if (!parsed.success) {
        throw new Error(
          `Contract schema mismatch on ${method} ${pathname} (${res.status}): ${parsed.error.message}\nBody: ${JSON.stringify(data)}`,
        );
      }
      data = parsed.data;
    }

    return { status: res.status, headers: res.headers, data, rawBuffer, durationMs };
  }

  async request<T = any>(path: string, opts: RequestOptions<T> = {}): Promise<ClientResponse<T>> {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return this.requestAbsolute<T>(`${API_V1_BASE}${cleanPath}`, opts);
  }

  async health<T = any>(opts: RequestOptions<T> = {}): Promise<ClientResponse<T>> {
    return this.requestAbsolute<T>(HEALTH_URL, { anonymous: true, ...opts });
  }

  async registerAndLogin(seed: string): Promise<{ userId: string; email: string; tag: string; password: string }> {
    const password = `Vault!Pass#${seed}`;
    const email = `vault.${seed}@example.com`;
    const tag = `u_${seed.replace(/[^a-z0-9_]/gi, '').slice(0, 18)}`;

    const reg = await this.request('/auth/register', {
      method: 'POST',
      json: { name: `User ${seed}`, tag, email, password },
      expectStatus: 201,
      suite: 'auth',
    });

    return {
      userId: reg.data.user.userId,
      email,
      tag,
      password,
    };
  }

  async uploadFile<T = any>(
    filename: string,
    bytes: Buffer,
    mediaType: string,
    opts: {
      displayName?: string;
      documentId?: string;
      orgId?: string;
      keyId?: string;
      labels?: string[];
      suite?: string;
      format?: string;
      schema?: ZodType<T>;
      expectStatus?: number | number[];
    } = {},
  ): Promise<ClientResponse<T>> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)], { type: mediaType }), filename);
    if (opts.displayName) form.append('displayName', opts.displayName);
    if (opts.documentId) form.append('documentId', opts.documentId);
    if (opts.orgId) form.append('orgId', opts.orgId);
    if (opts.keyId) form.append('keyId', opts.keyId);
    if (opts.labels) form.append('labels', JSON.stringify(opts.labels));

    const res = await this.request<T>('/documents', {
      method: 'POST',
      formData: form,
      suite: opts.suite,
      format: opts.format,
      schema: opts.schema,
      expectStatus: opts.expectStatus,
    });
    const docId = (res.data as any)?.document?.documentId ?? (res.data as any)?.version?.documentId;
    if (res.status === 201 && typeof docId === 'string' && docId) {
      this.uploadedDocIds.add(docId);
    }
    return res;
  }

  async cleanupDocuments(): Promise<void> {
    for (const docId of Array.from(this.uploadedDocIds)) {
      try {
        await this.request(`/documents/${docId}`, { method: 'DELETE', suite: 'cleanup' });
      } catch {
        // Ignore already-deleted documents
      }
      this.uploadedDocIds.delete(docId);
    }
  }

  async verifyLookup<T = any>(
    documentId: string,
    versionId: string,
    filename: string,
    bytes: Buffer,
    mediaType: string,
    opts: { anonymous?: boolean; suite?: string; format?: string; schema?: ZodType<T>; expectStatus?: number | number[] } = {},
  ): Promise<ClientResponse<T>> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)], { type: mediaType }), filename);
    return this.request<T>(`/documents/${documentId}/versions/${versionId}/verify`, {
      method: 'POST',
      formData: form,
      anonymous: opts.anonymous,
      suite: opts.suite,
      format: opts.format,
      schema: opts.schema,
      expectStatus: opts.expectStatus,
    });
  }

  async verifyEmbedded<T = any>(
    filename: string,
    bytes: Buffer,
    mediaType: string,
    opts: { anonymous?: boolean; suite?: string; format?: string; schema?: ZodType<T>; expectStatus?: number | number[] } = {},
  ): Promise<ClientResponse<T>> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)], { type: mediaType }), filename);
    return this.request<T>('/documents/verify-embedded', {
      method: 'POST',
      formData: form,
      anonymous: opts.anonymous,
      suite: opts.suite,
      format: opts.format,
      schema: opts.schema,
      expectStatus: opts.expectStatus,
    });
  }
}
