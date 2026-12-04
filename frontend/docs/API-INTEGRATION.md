# Vault frontend — backend integration map

This frontend is built against the current Vault HTTP API. All API calls are centralized in `src/lib/api.ts`; pages do not issue ad-hoc application requests.

## API base and transport

- Local default API base: `/api/v1`, forwarded by Vite to `VITE_DEV_API_TARGET` (default `http://127.0.0.1:3300`).
- Health endpoint: `/api/health`.
- Requests use `credentials: 'include'` and the backend's signed opaque cookie session. The browser does not store or send JWT access/refresh tokens because the backend does not issue them.
- Mutating requests send `X-CSRF-Token`. The token is received from `/auth/me`, login, registration, re-authentication and password change.
- A CSRF rejection caused by another tab rotating the session prompts one `/auth/me` refresh and one retry.
- Re-authentication rotates the session cookie and CSRF token. The API client adopts the new token before retrying protected signing/key operations.
- The app revalidates `/auth/me` when the tab regains focus or becomes visible; this uses the server cookie and does not persist session identifiers in browser storage.
- PDFs are sent as `multipart/form-data`; the browser supplies the multipart boundary. Downloads are read as `Blob` data.

## Endpoint-to-screen coverage

### Health — 1 endpoint

| Method and path | Frontend use |
|---|---|
| `GET /api/health` | Landing page service indicator; authenticated dashboard dependency status |

### Auth — 9 endpoints

| Method and path | Frontend use |
|---|---|
| `POST /api/v1/auth/register` | Create Account screen; creates the short session returned by registration |
| `POST /api/v1/auth/login` | Sign In screen; email or tag identifier; `remember` selects short/long session |
| `POST /api/v1/auth/logout` | App shell sign-out and current-browser sign-out on Active Sessions |
| `POST /api/v1/auth/logout-all` | Security Settings → sign out everywhere |
| `POST /api/v1/auth/reauth` | Fresh-password modal before Upload & Sign and key rotation/revocation |
| `POST /api/v1/auth/change-password` | Security Settings; backend rotates current session and invalidates other sessions |
| `GET /api/v1/auth/me` | App startup/session restoration, current user and CSRF token |
| `GET /api/v1/auth/sessions` | Active Sessions screen |
| `DELETE /api/v1/auth/sessions/:ref` | Revoke a remote session on Active Sessions |

### Users — 2 endpoints

| Method and path | Frontend use |
|---|---|
| `GET /api/v1/users/tag-availability?tag=` | Live tag availability in Create Account |
| `PATCH /api/v1/users/me` | Profile Settings → update display name |

### Documents — 6 endpoints

| Method and path | Frontend use |
|---|---|
| `POST /api/v1/documents` | Upload & Sign; also creates an additional version when `documentId` is provided |
| `GET /api/v1/documents` | Dashboard, My Documents and document-name lookup for version history |
| `GET /api/v1/documents/:documentId/versions` | Document Details and Version Details |
| `GET /api/v1/documents/:documentId/versions/:versionId/download` | Owner-only original PDF preview/download; owner-side original highlights in verification results |
| `GET /api/v1/documents/:documentId/versions/:versionId/proof` | Public Proof Viewer, Version Details and verification profile lookup |
| `POST /api/v1/documents/:documentId/versions/:versionId/verify` | Public Document Verification; results are rendered from returned byte and paragraph evidence |

### Keys — 4 endpoints

| Method and path | Frontend use |
|---|---|
| `GET /api/v1/keys/me` | Signing Key Management history and current key |
| `POST /api/v1/keys/rotate` | Signing Key Management; fresh password authentication required |
| `POST /api/v1/keys/revoke` | Signing Key Management; fresh password authentication and explicit reason required |
| `GET /api/v1/keys/:keyId/versions/:keyVersion/public` | Inspect public key/certificate bundle in Signing Key Management |

**Coverage: 22 of 22 currently exposed backend endpoints across the five endpoint modules.**

## Session behavior

- Registration always creates a short session.
- Login `remember: false` creates a short session; `remember: true` creates a long session.
- Session IDs remain opaque and are held in signed, HttpOnly cookies. The frontend never reads the cookie value.
- Session list timestamps are epoch milliseconds and are formatted as dates in the Sessions screen. The `ref` is the backend-generated opaque 22-character handle; it is the only identifier sent to `DELETE /auth/sessions/:ref`. Raw session IDs are never exposed to the client.
- Remote session revocation leaves the current browser authenticated. Current-browser sign-out uses `/auth/logout`.
- Sign out everywhere uses `/auth/logout-all`.
- Password change rotates the current session and invalidates other sessions.
- The backend's step-up window is 15 minutes. Upload/signing and key rotate/revoke use the re-authentication modal when the backend returns `403 Re-authentication required`.

## Required backend CORS setting for cross-origin production

The current backend `src/config/cors.config.ts` must allow the custom CSRF request header. The exact change and development origin are in `docs/BACKEND-CORS-PATCH.md`. Ensure its `allowedHeaders` includes:

```ts
allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
```

Credentialed requests require explicit frontend origins; do not use `CORS_ORIGINS=*` with browser cookies.

## Error and edge-case handling

- `401 Authentication required`: clear the in-memory user/CSRF state and request sign-in.
- Backend/network outage during initial session restoration: show an unavailable state with retry instead of pretending the user is signed out.
- `403 Invalid CSRF token`: refresh `/auth/me` and retry once if the token changed.
- `403 Re-authentication required`: open password confirmation, rotate the session, then retry the requested signing/key action once.
- `422 { accepted: false, reason, detail }`: show a PDF preflight rejection message; do not treat it as a generic exception.
- Verification comparison failures are normally returned as `200` with evidence fields. The results UI therefore distinguishes authenticity checks from byte identity and paragraph changes.
- `410` original file unavailable: the proof can remain available even when the original PDF cannot be downloaded.

## Environment

Development `.env`:

```env
VITE_API_BASE_URL=
VITE_DEV_API_TARGET=http://127.0.0.1:3300
VITE_MAX_UPLOAD_BYTES=50000000
```

Production build `.env` (replace the host):

```env
VITE_API_BASE_URL=https://api.example.com/api/v1
VITE_HEALTH_URL=https://api.example.com/api/health
VITE_MAX_UPLOAD_BYTES=50000000
```
