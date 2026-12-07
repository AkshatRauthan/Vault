# Auth module

**Prefix:** `/api/v1/auth`  
**Purpose:** account registration, login/logout, password operations and session lifecycle management.

Session cookies, CSRF behavior, step-up authentication and common error responses are described in the [API overview](./Vault.api.md#authentication-and-session-model).

## `PublicUser` response shape

Passwords and password hashes are never returned.

```json
{
  "userId": "0192f5b0-7c21-7abc-8def-0123456789ab",
  "email": "test.user@example.com",
  "tag": "test_user",
  "name": "Test User",
  "isVerified": false,
  "createdAt": "2026-12-04T00:00:00.000Z"
}
```

## Endpoint summary

| Method | Path | Access | Success |
|---|---|---|---|
| `POST` | `/register` | Public; CSRF if a valid cookie is present | `201` |
| `POST` | `/login` | Public; CSRF if a valid cookie is present | `200` |
| `POST` | `/logout` | Idempotent; CSRF if a valid cookie is present | `204` |
| `POST` | `/logout-all` | Session + CSRF | `204` |
| `POST` | `/reauth` | Session + CSRF | `200` |
| `POST` | `/change-password` | Session + CSRF | `200` |
| `GET` | `/me` | Session | `200` |
| `GET` | `/sessions` | Session | `200` |
| `DELETE` | `/sessions/:ref` | Session + CSRF | `204` |

## `POST /register`

Creates the account and immediately logs the user in with a **short session**. Registration does not accept `remember`.

Request:

```json
{
  "name": "Test User",
  "tag": "test_user",
  "email": "test.user@example.com",
  "password": "Test@1234"
}
```

| Field | Validation and normalization |
|---|---|
| `name` | Required, trimmed, 1–100 characters |
| `tag` | Required, trimmed/lowercased; 3–20 characters; lowercase letters, digits and `_`; must start with a letter; reserved values rejected |
| `email` | Required, trimmed/lowercased valid email; max 254 characters |
| `password` | 8–128 characters; at least one letter, one digit and one special character; not trimmed; case-sensitive |

`201 Created`:

```json
{
  "user": { "userId": "0192f5b0-7c21-7abc-8def-0123456789ab", "email": "test.user@example.com", "tag": "test_user", "name": "Test User", "isVerified": false, "createdAt": "2026-12-04T00:00:00.000Z" },
  "csrfToken": "<base64url-token>"
}
```

The response also sets the session cookie. Errors: `400` validation, `409 Email already registered`, `409 Tag already taken`, `429` authentication rate limit.

## `POST /login`

Request:

```json
{
  "identifier": "test_user",
  "password": "Test@1234",
  "remember": false
}
```

- `identifier` is treated as an email when it contains `@`; otherwise it is treated as a tag.
- `remember` is optional and defaults to `false`.
- `remember: false` creates a short session; `remember: true` creates a long session.
- If a valid previous session cookie is sent, that previous session is destroyed before the new session is created.

`200 OK` returns `{ "user": PublicUser, "csrfToken": "..." }` and sets a new session cookie. Errors: `400` validation, `401 Invalid credentials` (same message for unknown user and wrong password), `429` authentication rate limit.

## `POST /logout`

No body. Idempotent: it succeeds even if no valid session exists. Destroys the current session when present, clears the session cookie and returns `204 No Content`.

If a valid session cookie is present, the CSRF token is still required because this is a state-changing request.

## `POST /logout-all`

Requires a session and CSRF token. Destroys every session belonging to the current user, including the current session; clears the cookie and returns `204 No Content`.

## `POST /reauth`

Confirms the current password and satisfies step-up authentication.

Request:

```json
{ "password": "Test@1234" }
```

On success, the API rotates the session ID, refreshes the `authenticatedAt` timestamp, clears the suspicious flag, adopts the current client context and returns `200`:

```json
{ "csrfToken": "<new-base64url-token>" }
```

The response sets the new cookie. The absolute session expiry does **not** restart. Use the new CSRF token for subsequent unsafe requests. Errors: `400` validation, `401 Incorrect password`, `401 Authentication required`, `429` authentication rate limit.

## `POST /change-password`

Requires a session and CSRF token.

Request:

```json
{
  "currentPassword": "Test@1234",
  "newPassword": "Vault@5678"
}
```

`newPassword` follows registration password rules and must differ from `currentPassword`. On success, all other sessions are destroyed and the current session ID is rotated. Returns `200` with `{ "csrfToken": "<new-token>" }` and sets the new cookie. Errors: `400` validation, `401 Incorrect password`, `401 Authentication required`, `429` authentication rate limit.

## `GET /me`

Returns the signed-in user and a current CSRF token. Useful during app bootstrap/page reload.

`200 OK`:

```json
{ "user": { "userId": "0192f5b0-7c21-7abc-8def-0123456789ab", "email": "test.user@example.com", "tag": "test_user", "name": "Test User", "isVerified": false, "createdAt": "2026-12-04T00:00:00.000Z" }, "csrfToken": "<base64url-token>" }
```

Errors: `401 Authentication required`, `404 User not found`.

## `GET /sessions`

Lists the current user's live sessions, newest first. Session timestamps are **epoch milliseconds**. Raw session IDs are never returned.

`200 OK`:

```json
{
  "sessions": [
    {
      "ref": "abcdefghijklmnopqrstuv",
      "createdAt": 1796342400000,
      "expiresAt": 1796428800000,
      "remember": false,
      "ip": "127.0.0.1",
      "userAgent": "PostmanRuntime/7.x",
      "suspicious": false,
      "current": true
    }
  ]
}
```

`ref` is a 22-character opaque reference derived from the session ID. `current` identifies the cookie session making this request. `suspicious: true` means step-up re-authentication is required before sensitive routes.

Errors: `401 Authentication required`.

## `DELETE /sessions/:ref`

Revokes one of the current user's sessions. The `ref` must be the 22-character reference returned by `GET /sessions`.

Example:

```http
DELETE /api/v1/auth/sessions/abcdefghijklmnopqrstuv
X-CSRF-Token: <csrfToken>
```

Returns `204 No Content`. If the target is the current session, the response also clears the cookie; log in again afterwards. Errors: `400 Invalid session reference`, `401 Authentication required`, `404 Session not found`.

## Validation and failure cases

| Case | Expected result |
|---|---|
| Register with an existing email | `409 Email already registered` |
| Register with an existing tag | `409 Tag already taken` |
| Register with a reserved/invalid tag | `400` with a `tag: ...` message |
| Login with unknown email/tag or wrong password | `401 Invalid credentials` |
| Reauth/change-password with wrong current password | `401 Incorrect password` |
| Change password to the current password | `400` validation error |
| Mutating request with a session but missing/stale token | `403 Invalid CSRF token` |
| Protected route without a valid cookie | `401 Authentication required` |
| Authentication attempts exceed limit | `429 Too many authentication attempts. Try again later.` |

## Postman usage

The collection automatically sends `X-CSRF-Token` when the environment contains `csrfToken`, saves tokens returned from login/register/reauth/change-password/`GET /me`, saves the current session ref after **List Sessions**, and clears session variables and the cookie jar after logout/revocation. Run requests sequentially; after re-authentication or password change, the new cookie and token replace the old session values automatically.

---

## Additional Auth Endpoints (Email OTP & TOTP 2FA)

- **Login identifier**: `POST /api/v1/auth/login` accepts `{ identifier, password, totpCode? }` (`identifier` can be email or `@tag`).
- **`POST /api/v1/auth/verify-email/send`** (Session + CSRF): Sends a 6-digit email verification OTP via SMTP.
- **`POST /api/v1/auth/verify-email/confirm`** (Session + CSRF): Confirms email ownership with `{ otp }`.
- **`POST /api/v1/auth/totp/setup`** (Session + CSRF): Generates a TOTP secret and returns `{ secret, otpauthUri }`.
- **`POST /api/v1/auth/totp/enable`** (Session + CSRF): Enables TOTP 2FA with `{ code }`.
- **`POST /api/v1/auth/totp/disable`** (Session + CSRF): Disables TOTP 2FA with `{ password }`.
