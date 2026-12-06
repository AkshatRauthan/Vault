export interface PublicUser {
  userId: string;
  email: string;
  tag: string;
  name: string;
  isVerified: boolean;
  createdAt: string;
}

export interface VaultDocument {
  documentId: string;
  ownerId: string;
  displayName: string;
  latestVersionNumber: number;
  latestVersionId: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentVersion {
  versionId: string;
  documentId: string;
  versionNumber: number;
  ownerId: string;
  mediaType: string;
  sizeBytes: number;
  sha256: string;
  profile: string;
  profileDowngraded: boolean;
  downgradeReason?: string;
  proofId: string;
  storageAvailable: boolean;
  labels?: string[];
  createdAt: string;
}

export interface KeyVersion {
  keyId: string;
  keyVersion: number;
  name?: string;
  tags?: string[];
  status: 'active' | 'retired' | 'revoked';
  publicKey: string;
  createdAt: string;
  retiredAt?: string;
  revokedAt?: string;
  revokeReason?: string;
}

export interface ActiveSession {
  ref: string;
  createdAt: number;
  expiresAt: number;
  remember: boolean;
  ip: string;
  userAgent: string;
  suspicious: boolean;
  current: boolean;
}

export interface VerificationResult {
  byteEvidence: {
    certificateValid: boolean;
    signerBinding: boolean;
    signatureValid: boolean;
    keyStatus: 'active' | 'retired' | 'revoked' | 'unknown';
    indexTrusted: boolean;
    byteIdentical: boolean;
    sizeMatches?: boolean;
    originalSize?: number;
    candidateSize?: number;
    firstDifferingChunk: number | null;
    differingChunks: Array<{
      index: number;
      original: { from: number; to: number } | null;
      candidate: { from: number; to: number } | null;
    }>;
    reasons: string[];
    localization: string;
  };
  paragraphEvidence?: {
    indexTrusted: boolean;
    rootMatches: boolean;
    pageCountMatches: boolean;
    segmentCountMatches: boolean;
    originalPageCount: number;
    candidatePageCount: number;
    originalSegmentCount: number;
    candidateSegmentCount: number;
    coordinateSpace: string;
    changes: ParagraphChange[];
    reasons?: string[];
  };
  paragraphEvidenceUnavailableReason?: string;
  /** Legacy vault-pdf-text-v1 proof comparison, before paragraph-level geometry was introduced. */
  textEvidence?: {
    indexTrusted: boolean;
    rootMatches: boolean;
    pageCountMatches: boolean;
    originalPageCount: number;
    candidatePageCount: number;
    differingPages: number[];
    unextractablePages: number[];
    reasons: string[];
  };
}

export interface ParagraphSnapshot {
  segmentId?: string;
  page: number;
  ordinal?: number;
  bounds?: [number, number, number, number];
  lineBounds?: [number, number, number, number][];
  viewBox?: [number, number, number, number];
  text?: string;
}

export interface ParagraphChange {
  status: 'added' | 'removed' | 'modified' | 'moved';
  segmentId?: string;
  page?: number;
  original?: ParagraphSnapshot;
  current?: ParagraphSnapshot;
  words?: Array<{ status: 'unchanged' | 'added' | 'removed'; text: string }>;
}

export interface ProofBundle {
  manifest: Record<string, any>;
  signature: string;
  certificate: Record<string, any>;
}

export class ApiError extends Error {
  status: number;
  body: any;

  constructor(status: number, body: any, fallback = 'The request could not be completed.') {
    super(body?.message || body?.detail || fallback);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

const configuredBase = import.meta.env.VITE_API_BASE_URL?.trim();
export const API_BASE = (configuredBase || '/api/v1').replace(/\/$/, '');
export const HEALTH_URL = import.meta.env.VITE_HEALTH_URL?.trim() || `${API_BASE.replace(/\/api\/v1$/, '')}/api/health`;
export const MAX_UPLOAD_BYTES = Number(import.meta.env.VITE_MAX_UPLOAD_BYTES || 50_000_000);

let csrfToken: string | null = null;
let sessionExpiredHandler: (() => void) | null = null;
export const registerSessionExpiredHandler = (handler: () => void) => {
  sessionExpiredHandler = handler;
  return () => { if (sessionExpiredHandler === handler) sessionExpiredHandler = null; };
};
export const setCsrfToken = (token: string | null) => { csrfToken = token; };
export const getCsrfToken = () => csrfToken;

const unsafeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

type RequestOptions = Omit<RequestInit, 'body'> & { body?: BodyInit | object | null; skipCsrf?: boolean };

async function hydrateCsrfToken(force = false): Promise<void> {
  if (csrfToken && !force) return;
  try {
    // GET is intentionally used here: it is safe and returns the token bound to the
    // session cookie currently held by this browser tab (which may have rotated elsewhere).
    const response = await fetch(`${API_BASE}/auth/me`, { credentials: 'include', cache: 'no-store' });
    if (!response.ok) {
      if (response.status === 401) setCsrfToken(null);
      return;
    }
    const data = await response.json().catch(() => null);
    if (typeof data?.csrfToken === 'string' && data.csrfToken) setCsrfToken(data.csrfToken);
  } catch { /* The original request will provide the actionable network error. */ }
}

async function readResponse(response: Response): Promise<any> {
  if (response.status === 204) return undefined;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) return response.json().catch(() => null);
  if (contentType.includes('application/pdf') || contentType.includes('application/octet-stream')) return response.blob();
  return response.text().catch(() => '');
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  if (unsafeMethods.has(method) && !csrfToken && path !== '/auth/me') await hydrateCsrfToken();
  const headers = new Headers(options.headers || {});
  const body = options.body;
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const isBlob = typeof Blob !== 'undefined' && body instanceof Blob;
  const isString = typeof body === 'string';

  if (body != null && !isForm && !isBlob && !isString && !(body instanceof URLSearchParams)) {
    headers.set('Content-Type', 'application/json');
  }
  if (unsafeMethods.has(method) && csrfToken && !options.skipCsrf) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  let payload: BodyInit | undefined;
  if (body == null) payload = undefined;
  else if (isForm || isBlob || isString || body instanceof URLSearchParams) payload = body as BodyInit;
  else payload = JSON.stringify(body);

  const { skipCsrf: _skipCsrf, ...fetchOptions } = options;
  const perform = () => fetch(`${API_BASE}${path}`, {
    ...fetchOptions,
    method,
    headers,
    body: payload,
    credentials: 'include',
  });

  let response = await perform();
  let data = await readResponse(response);

  // Cookies are shared between tabs, but in-memory CSRF values are not. If another
  // tab re-authenticates, refresh the token and replay the rejected request once.
  if (
    response.status === 403 && unsafeMethods.has(method) && !options.skipCsrf &&
    /invalid csrf token/i.test(String(data?.message || data?.detail || ''))
  ) {
    const previousToken = csrfToken;
    await hydrateCsrfToken(true);
    if (csrfToken && csrfToken !== previousToken) {
      headers.set('X-CSRF-Token', csrfToken);
      response = await perform();
      data = await readResponse(response);
    }
  }

  if (data && typeof data === 'object' && typeof data.csrfToken === 'string') {
    setCsrfToken(data.csrfToken);
  }

  if (response.status === 204) return undefined as T;
  if (path !== '/auth/me' && response.status === 401 && /authentication required|session expired/i.test(String(data?.message || data?.detail || ''))) {
    // AuthContext owns /auth/me race handling. Let it compare its operation token so
    // a late startup 401 cannot invalidate a login that has just succeeded.
    sessionExpiredHandler?.();
  }
  if (!response.ok) throw new ApiError(response.status, data);
  return data as T;
}

async function requestHealth<T>(): Promise<T> {
  const response = await fetch(HEALTH_URL, { credentials: 'include', cache: 'no-store' });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data, 'Health check failed.');
  return data as T;
}

export const api = {
  health: requestHealth,
  auth: {
    register: (body: { name: string; tag: string; email: string; password: string }) =>
      request<{ user: PublicUser; csrfToken: string }>('/auth/register', { method: 'POST', body }),
    login: (body: { identifier: string; password: string; remember: boolean }) =>
      request<{ user: PublicUser; csrfToken: string }>('/auth/login', { method: 'POST', body }),
    logout: () => request<void>('/auth/logout', { method: 'POST' }),
    logoutAll: () => request<void>('/auth/logout-all', { method: 'POST' }),
    reauth: (password: string) => request<{ csrfToken: string }>('/auth/reauth', { method: 'POST', body: { password } }),
    changePassword: (currentPassword: string, newPassword: string) =>
      request<{ csrfToken: string }>('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } }),
    me: () => request<{ user: PublicUser; csrfToken: string }>('/auth/me'),
    sessions: () => request<{ sessions: ActiveSession[] }>('/auth/sessions'),
    revokeSession: (ref: string) => request<void>(`/auth/sessions/${encodeURIComponent(ref)}`, { method: 'DELETE' }),
    sendVerificationOtp: () => request<{ sent: boolean; expiresInSeconds: number }>('/auth/verify-email/send', { method: 'POST' }),
    confirmVerificationOtp: (otp: string) => request<{ user: PublicUser }>('/auth/verify-email/confirm', { method: 'POST', body: { otp } }),
  },
  users: {
    tagAvailability: (tag: string) => request<{ available: boolean }>(`/users/tag-availability?tag=${encodeURIComponent(tag)}`),
    updateMe: (name: string) => request<{ user: PublicUser }>('/users/me', { method: 'PATCH', body: { name } }),
  },
  documents: {
    list: () => request<{ documents: VaultDocument[] }>('/documents'),
    versions: (documentId: string) => request<{ versions: DocumentVersion[] }>(`/documents/${encodeURIComponent(documentId)}/versions`),
    upload: (form: FormData) => request<any>('/documents', { method: 'POST', body: form }),
    proof: (documentId: string, versionId: string) => request<ProofBundle>(`/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(versionId)}/proof`),
    verify: (documentId: string, versionId: string, form: FormData) => request<VerificationResult>(`/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(versionId)}/verify`, { method: 'POST', body: form }),
    verifyEmbedded: (form: FormData) => request<VerificationResult & { documentId: string; versionId: string }>('/documents/verify-embedded', { method: 'POST', body: form }),
    download: (documentId: string, versionId: string) =>
      request<Blob>(`/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(versionId)}/download`),
    updateVersionLabels: (documentId: string, versionId: string, labels: string[]) =>
      request<{ version: DocumentVersion }>(
        `/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(versionId)}/labels`,
        { method: 'PATCH', body: { labels } },
      ),
    deleteDocument: (documentId: string) =>
      request<{ deletedDocumentId: string; deletedVersionsCount: number }>(
        `/documents/${encodeURIComponent(documentId)}`,
        { method: 'DELETE' },
      ),
    deleteVersion: (documentId: string, versionId: string) =>
      request<{ deletedVersionId: string; deletedDocument: boolean }>(
        `/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(versionId)}`,
        { method: 'DELETE' },
      ),
  },
  keys: {
    mine: () => request<{ keys: KeyVersion[] }>('/keys/me'),
    create: (input: { name?: string; tags?: string[] }) =>
      request<{ key: KeyVersion }>('/keys', { method: 'POST', body: input }),
    update: (keyId: string, input: { name?: string; tags?: string[] }) =>
      request<{ key: KeyVersion }>(`/keys/${encodeURIComponent(keyId)}`, { method: 'PATCH', body: input }),
    rotate: (keyId?: string) =>
      request<{ key: KeyVersion; created?: boolean }>('/keys/rotate', {
        method: 'POST',
        body: keyId ? { keyId } : {},
      }),
    revoke: (reason: 'suspected_compromise' | 'other', keyId?: string) =>
      request<{ revoked: KeyVersion; active: KeyVersion }>('/keys/revoke', {
        method: 'POST',
        body: keyId ? { reason, keyId } : { reason },
      }),
    public: (keyId: string, keyVersion: number) =>
      request<any>(`/keys/${encodeURIComponent(keyId)}/versions/${keyVersion}/public`),
  },
};
