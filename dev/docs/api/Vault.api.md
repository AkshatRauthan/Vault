# Vault HTTP API reference

> **Scope:** this reference documents the HTTP API exposed by the Vault backend only. It is not a project architecture, deployment, or implementation guide.

## Environments and base URLs

| Environment | Base URL | API base |
|---|---|---|
| Local default | `http://127.0.0.1:3300` | `http://127.0.0.1:3300/api/v1` |

The health endpoint is mounted outside the versioned API at `GET /api/health`. All other routes in this reference are mounted under `/api/v1`.

Set the Postman environment variables `baseUrl` and `apiBase` when using another host or port. Do not append `/api/v1` to `baseUrl`.

## Exposed modules and endpoints

| Module | Purpose | Endpoints |
|---|---|---:|
| Health | Reports API and dependency readiness | 1 |
| Auth | Registration, login, logout, password changes, re-authentication and session management | 9 |
| Users | Public tag availability and current-user profile updates | 2 |
| Documents | PDF signing, document/version history, downloads, public proofs and PDF verification | 6 |
| Keys | User signing-key history, rotation, revocation and public-key lookup | 4 |

### Complete route index

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Health/readiness report |
| `POST` | `/api/v1/auth/register` | Public; CSRF applies if a valid session cookie is already present | Create an account and start a short session |
| `POST` | `/api/v1/auth/login` | Public; CSRF applies if a valid session cookie is already present | Start a short or long session |
| `POST` | `/api/v1/auth/logout` | Public/idempotent; CSRF applies if a valid session cookie is present | End the current session if one exists |
| `POST` | `/api/v1/auth/logout-all` | Session + CSRF | End every session for the current user |
| `POST` | `/api/v1/auth/reauth` | Session + CSRF | Confirm password and rotate the session ID |
| `POST` | `/api/v1/auth/change-password` | Session + CSRF | Change password and invalidate other sessions |
| `GET` | `/api/v1/auth/me` | Session | Return current user and a CSRF token |
| `GET` | `/api/v1/auth/sessions` | Session | List active sessions for current user |
| `DELETE` | `/api/v1/auth/sessions/:ref` | Session + CSRF | Revoke one of the current user's sessions |
| `GET` | `/api/v1/users/tag-availability?tag=` | Public | Check whether a tag is available |
| `PATCH` | `/api/v1/users/me` | Session + CSRF | Update current user's display name |
| `POST` | `/api/v1/documents` | Session + CSRF + fresh password authentication | Upload and sign a PDF; optionally add a version to an existing document |
| `GET` | `/api/v1/documents` | Session | List current user's documents |
| `GET` | `/api/v1/documents/:documentId/versions` | Session; owner only | List versions of a document |
| `GET` | `/api/v1/documents/:documentId/versions/:versionId/download` | Session; owner only | Download the original PDF for a version |
| `GET` | `/api/v1/documents/:documentId/versions/:versionId/proof` | Public | Retrieve a version's manifest, signature and certificate |
| `POST` | `/api/v1/documents/:documentId/versions/:versionId/verify` | Public; CSRF applies if a valid session cookie is present | Verify a submitted PDF against a saved proof |
| `GET` | `/api/v1/keys/me` | Session | List current user's key versions |
| `POST` | `/api/v1/keys/rotate` | Session + CSRF + fresh password authentication | Rotate the current signing key or create the first key |
| `POST` | `/api/v1/keys/revoke` | Session + CSRF + fresh password authentication | Revoke the active key version and create a replacement |
| `GET` | `/api/v1/keys/:keyId/versions/:keyVersion/public` | Public | Retrieve a public key version and its certificate |

Only the five groups above are mounted as HTTP endpoint modules in the active router. Session, proof and storage modules are used internally and do not expose their own routes.

Detailed module references:

- [Health](#health)
- [Auth](./Vault.auth.md)
- [Users](./Vault.users.md)
- [Documents](./Vault.documents.md)
- [Keys](./Vault.keys.md)

## Authentication and session model

The API uses **signed, opaque session cookies**. It does not issue JWT access or refresh tokens.

| Property | Current behavior |
|---|---|
| Development cookie | `sid` |
| Production cookie | `__Host-sid` |
| Cookie flags | Signed, `HttpOnly`, `SameSite=Strict`, `Path=/`; `Secure` in production; no `Domain` attribute |
| Short session | `SHORT_SESSION_EXPIRY` seconds; default in `.env.example`: `86400` (1 day) |
| Long session | `LONG_SESSION_EXPIRY` seconds; default in `.env.example`: `2419200` (28 days) |
| Registration | Always creates a short session |
| Login | `remember: false` creates a short session; `remember: true` creates a long session |
| Expiry | Absolute, not sliding. Rotating a session preserves its original expiry |
| Session storage | Server-side session data; the raw session ID is not returned by the API |
| Concurrent sessions | `MAX_CONCURRENT_SESSIONS_PER_USER`; default in `.env.example`: 5. The oldest is evicted when the limit is reached |

Postman stores and re-sends the `Set-Cookie` cookie using its cookie jar. Do not copy the opaque session cookie into a manually maintained Postman variable.

### CSRF protection

For `POST`, `PUT`, `PATCH` and `DELETE`, send:

```http
X-CSRF-Token: <csrfToken>
```

The token is returned as `csrfToken` by registration, login, re-authentication, password change and `GET /auth/me`. It is tied to the current session ID; **re-authentication and password change rotate the session ID and therefore also rotate the CSRF token**. The Postman collection captures the new value automatically.

The middleware checks CSRF only when a valid session is attached to the request. An anonymous public request does not need a CSRF token. A public `POST` made while Postman is sending a valid session cookie does need the current token.

### Step-up / fresh password authentication

Document upload/signing and key rotation/revocation require a session whose password was confirmed within the previous **15 minutes**. A successful login or registration starts this window. Call `POST /auth/reauth` when the window has expired or the session has been flagged as suspicious, then retry the sensitive request. Re-authentication rotates the session cookie and CSRF token.

A browser-family or operating-system change in the user-agent fingerprint flags the session as suspicious. Re-authentication clears this flag and adopts the current client context.

## Common request conventions

- JSON request bodies use `Content-Type: application/json`.
- PDF upload and verification use `multipart/form-data` with a single file field named `file`. Let Postman/browser generate the multipart boundary; do not manually set the multipart `Content-Type` header.
- Path identifiers for documents, versions and keys are UUIDs. `keyVersion` is a positive integer.
- Validation failures aggregate field messages into one `message` string, for example `name: Name is required; email: Invalid email address`.
- Dates in user/document/key records are ISO 8601 date strings. Session timestamps are epoch milliseconds.

## Error response format

Expected operational errors use this shape:

```json
{
  "success": false,
  "message": "Authentication required"
}
```

Unexpected/non-operational server errors are masked:

```json
{
  "success": false,
  "message": "Something went wrong while processing your request"
}
```

The global rate limiter returns HTTP `429` with a `message`. Upload preflight rejections are a deliberate exception: they return HTTP `422` with `{ "accepted": false, "reason": "...", "detail": "..." }`, not the common error shape. A failed verification is also not an HTTP error: verification normally returns HTTP `200` with a result whose evidence fields indicate whether it matched.

Common statuses are `400` invalid input, `401` missing/invalid authentication or incorrect password, `403` invalid CSRF/fresh-auth requirement, `404` resource not found, `409` conflict, `410` original file unavailable, `422` PDF preflight rejection, `429` rate limit and `503` dependency/service unavailable. Consult each endpoint's section for its specific cases.

## Browser/CORS integration note

The current CORS configuration enables credentialed requests but its `allowedHeaders` list contains `Content-Type` and `Authorization` only. Browser clients that send `X-CSRF-Token` cross-origin need the backend CORS allowlist to include `X-CSRF-Token` as well; otherwise the browser preflight can fail before the API route is reached. This does not affect Postman requests.

## Rate limits

All routes share an IP-based global limit of **300 requests per 15 minutes**. Additional per-IP limits apply to selected operations:

| Routes | Limit |
|---|---:|
| Register, login, re-authentication, change password | 10 per 15 minutes |
| Document upload/sign | 30 per hour |
| Document verification | 60 per 15 minutes |
| Key rotation/revocation | 10 per hour |

The current implementation uses the in-process default rate-limit store. Limits are per backend process.

## Postman collection

Files in this folder:

- `Vault.postman-collection.json` — complete endpoint collection with request examples and collection-level scripts.
- `Vault.postman-environment.json` — local environment and variables captured by scripts.

### Import and first run

1. Import both JSON files into Postman.
2. Select the `Vault@local` environment.
3. Start the backend and its configured dependencies.
4. Run **Health → Health Check**.
5. Run **Auth → Register** once. The sample identity is `test.user@example.com` / `test_user` with password `Test@1234`.
6. Use **Auth → Login (tag)** on later runs, or **Auth → Login (email)**.
7. For document signing and key management, run **Auth → Reauth** before the operation when more than 15 minutes have passed since login/reauthentication.

The collection uses fixed, disposable demo credentials. Change the values before sharing or using the collection against a non-local environment. Re-running Register with the same tag/email returns `409`.

### Environment variables

| Variable | Purpose | Maintained by |
|---|---|---|
| `baseUrl` | Backend origin, e.g. `http://127.0.0.1:3300` | User |
| `apiBase` | Versioned API base, e.g. `{{baseUrl}}/api/v1` | User |
| `csrfToken` | CSRF token for current cookie session | Collection test script |
| `userId` | Current user's public ID | Collection test script |
| `sessionRef` | Opaque reference for the current session | List Sessions request script |
| `documentId` | Most recently uploaded/listed document | Collection test script |
| `versionId` | Most recently uploaded/listed version | Collection test script |
| `keyId` | Most recently returned/listed signing key ID | Collection test script |
| `keyVersion` | Most recently returned/listed key version | Collection test script |

### Scripts and session maintenance

- **Collection pre-request:** inserts `X-CSRF-Token` on unsafe methods when `csrfToken` is populated and warns when it is missing.
- **Collection post-response:** reads JSON responses and updates `csrfToken`, `userId`, `documentId`, `versionId`, `keyId` and `keyVersion` when those fields are present.
- **List Sessions:** stores the current session's opaque `ref` in `sessionRef`.
- **Logout, Logout All, Revoke Session:** clear session-derived environment variables and clear the cookie jar after a successful `204` response.
- **Cookies:** Postman's cookie jar stores the signed cookie from `Set-Cookie` and sends it to the same host. The collection does not manually read or write the `HttpOnly` cookie.
- **File requests:** select a local PDF in the `file` form-data field before sending each upload/verify request. The collection intentionally does not embed a local filesystem path.

### Suggested end-to-end run

1. Register once, then log in on later runs.
2. Call `/auth/me` to confirm the session and refresh the locally stored CSRF token.
3. Call `/auth/reauth` if the step-up window has expired.
4. **Documents → Create Document (PDF)**: select a valid PDF. The response scripts save `documentId` and `versionId`.
5. **Documents → List Versions** and **Get Public Proof** to inspect the new version/proof.
6. **Documents → Verify Original PDF**: select the exact original file. An unchanged file should report `byteEvidence.byteIdentical: true`.
7. **Documents → Verify Modified PDF**: select a deliberately modified copy. The request still normally returns `200`; inspect byte and paragraph evidence.
8. Use **Keys → My Keys**, **Get Public Key Version**, **Rotate Key**, or **Revoke Active Key** as needed. Re-authenticate first if step-up has expired.

Postman requests are stateful and should be run sequentially when they depend on variables from prior responses.

## Health

### `GET /api/health`

Public readiness report. It is mounted outside the versioned API and does not require a session or CSRF token.

- `200` when status is `ok` or `degraded`.
- `503` only when the database check is down and the overall status is `down`.
- Cache, signing service (OpenBao) or storage outages produce `degraded` while the database is up.
- `Cache-Control: no-store` is set.
- `runtime` is omitted in production.

Example response (latencies and runtime values vary):

```json
{
  "status": "ok",
  "service": "backend@vault",
  "timestamp": "2026-12-04T00:00:00.000Z",
  "uptime": 1234,
  "checks": {
    "database": { "status": "up", "state": "connected", "latencyMs": 2 },
    "cache": { "status": "up", "state": "ready", "latencyMs": 1 },
    "signing": { "status": "up", "state": "ready", "latencyMs": 8 },
    "storage": { "status": "up", "state": "unknown", "latencyMs": 35 }
  },
  "runtime": {
    "environment": "development",
    "nodeVersion": "v22.x",
    "memoryMb": { "rss": 120, "heapUsed": 45 }
  }
}
```

A dependency check contains `status` and `state`; when down it can include `reason` (`not_ready`, `timeout` or `ping_failed`). Cache may also include `downForMs`.
