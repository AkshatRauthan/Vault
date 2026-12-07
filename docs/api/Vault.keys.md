# Keys module

**Prefix:** `/api/v1/keys`  
**Purpose:** inspect the current user's signing-key versions, rotate/revoke signing keys, and expose public key material/certificates to external verifiers.

Signing keys are versioned. Historical key versions are retained so proofs signed before a rotation/revocation can still be checked. The API exposes public keys only; private signing material is not returned.

## Endpoint summary

| Method | Path                                  | Access                                         | Success                                 |
| ------ | ------------------------------------- | ---------------------------------------------- | --------------------------------------- |
| `GET`  | `/me`                                 | Session                                        | `200`                                   |
| `POST` | `/rotate`                             | Session + CSRF + fresh password authentication | `201` for first key; `200` for rotation |
| `POST` | `/revoke`                             | Session + CSRF + fresh password authentication | `200`                                   |
| `GET`  | `/:keyId/versions/:keyVersion/public` | Public                                         | `200`                                   |

## Key version view

User-owned key views use this shape:

```json
{
    "keyId": "0192f5b0-7c21-7abc-8def-0123456789b1",
    "keyVersion": 1,
    "status": "active",
    "publicKey": "<base64-raw-ed25519-public-key>",
    "createdAt": "2026-12-04T00:00:00.000Z"
}
```

Retired versions can include `retiredAt`; revoked versions can include `revokedAt`. The status is one of `active`, `retired` or `revoked`.

## `GET /me`

Returns all key versions owned by the authenticated user, newest first. Requires a session; GET requests do not require CSRF.

`200 OK`:

```json
{
    "keys": [
        {
            "keyId": "0192f5b0-7c21-7abc-8def-0123456789b1",
            "keyVersion": 2,
            "status": "active",
            "publicKey": "<base64-raw-ed25519-public-key>",
            "createdAt": "2026-12-04T00:10:00.000Z"
        },
        {
            "keyId": "0192f5b0-7c21-7abc-8def-0123456789b1",
            "keyVersion": 1,
            "status": "retired",
            "publicKey": "<base64-raw-ed25519-public-key>",
            "createdAt": "2026-12-04T00:00:00.000Z",
            "retiredAt": "2026-12-04T00:10:00.000Z"
        }
    ]
}
```

Errors: `401 Authentication required`.

## `POST /rotate`

Requires a session, CSRF token and fresh password authentication (password entered within the last 15 minutes; use `/auth/reauth` if needed). No request body is required.

- If the user has no key yet, this creates the first key and returns `201 Created` with `{ "key": KeyVersionView, "created": true }`.
- If a key already exists, it rotates the active version, retires the previous version and returns `200 OK` with `{ "key": KeyVersionView, "created": false }`.

Example:

```json
{
    "key": {
        "keyId": "0192f5b0-7c21-7abc-8def-0123456789b1",
        "keyVersion": 2,
        "status": "active",
        "publicKey": "<base64-raw-ed25519-public-key>",
        "createdAt": "2026-12-04T00:10:00.000Z"
    },
    "created": false
}
```

Errors: `401 Authentication required`, `403 Invalid CSRF token`, `403 Re-authentication required`, `409 Signing key was changed by another request; try again`, `429 Too many key operations. Try again later.`, `503 Signing service unavailable`.

## `POST /revoke`

Requires a session, CSRF token and fresh password authentication. Revocation immediately creates a replacement active version so subsequent signing can continue. No body fields other than `reason` are required.

Request:

```json
{ "reason": "suspected_compromise" }
```

Allowed `reason` values:

- `suspected_compromise`
- `other`

`200 OK`:

```json
{
    "revoked": {
        "keyId": "0192f5b0-7c21-7abc-8def-0123456789b1",
        "keyVersion": 2,
        "status": "revoked",
        "publicKey": "<base64-raw-ed25519-public-key>",
        "createdAt": "2026-12-04T00:10:00.000Z",
        "revokedAt": "2026-12-04T00:20:00.000Z"
    },
    "active": {
        "keyId": "0192f5b0-7c21-7abc-8def-0123456789b1",
        "keyVersion": 3,
        "status": "active",
        "publicKey": "<base64-raw-ed25519-public-key>",
        "createdAt": "2026-12-04T00:20:00.000Z"
    }
}
```

Errors: `400` invalid/missing `reason`, `401 Authentication required`, `403 Invalid CSRF token`, `403 Re-authentication required`, `404 No signing key to revoke`, `409 Signing key was changed by another request; try again`, `429` key-operation rate limit, `503 Signing service unavailable`.

## `GET /:keyId/versions/:keyVersion/public`

Public endpoint for external proof verifiers. `keyId` must be a UUID and `keyVersion` must be a positive integer.

Example:

```http
GET /api/v1/keys/0192f5b0-7c21-7abc-8def-0123456789b1/versions/2/public
```

`200 OK`:

```json
{
    "keyId": "0192f5b0-7c21-7abc-8def-0123456789b1",
    "keyVersion": 2,
    "algorithm": "ed25519",
    "publicKey": "<base64-raw-ed25519-public-key>",
    "status": "retired",
    "retiredAt": "2026-12-04T00:20:00.000Z",
    "certificate": {
        "payload": {
            "schema": "vault-key-certificate/v1",
            "certificateId": "0192f5b0-7c21-7abc-8def-0123456789b2",
            "issuer": { "keyId": "platform-certification", "keyVersion": 1 },
            "userId": "0192f5b0-7c21-7abc-8def-0123456789ac",
            "keyId": "0192f5b0-7c21-7abc-8def-0123456789b1",
            "keyVersion": 2,
            "algorithm": "ed25519",
            "purpose": "document-signing",
            "publicKey": "<base64-raw-ed25519-public-key>",
            "createdAt": "2026-12-04T00:10:00.000Z"
        },
        "signature": "<base64-certificate-signature>"
    }
}
```

The example omits no top-level API field, but the certificate payload fields shown are representative; returned IDs/keys/timestamps are generated values. Errors: `400 Invalid key id` or `Invalid key version`, `404 Key version not found`.

## Important lifecycle behavior

- The first document signing operation can create a user's first signing key automatically when no active key exists.
- Calling `/rotate` when no key exists creates the first key and returns `201` with `created: true`.
- Rotation retires the previous version; it does not delete it.
- Revocation changes the previous active version to `revoked` and immediately creates a replacement active version.
- Existing proofs continue to carry their signing certificate. Verification also reports the current online key status (`active`, `retired`, `revoked` or `unknown`).

## Postman usage

The **Keys** folder includes **My Keys**, **Rotate Key**, **Revoke Active Key**, and **Get Public Key Version**. Key identifiers and version numbers are captured from key responses/list results. Run **Auth → Reauth** immediately before rotate/revoke if the fresh-auth window has expired. Use the `suspected_compromise` reason only for the corresponding real test case; use `other` for a routine API demonstration.

---

## Key Creation, Rename & Revocation Reason

- **`POST /api/v1/keys`** (Session + CSRF): Create a new named Ed25519 signing key (`{ name }`).
- **`PATCH /api/v1/keys/:keyId`** (Session + CSRF): Rename an existing signing key (`{ name }`).
- **`POST /api/v1/keys/revoke`** (Session + CSRF + fresh auth): Requires `{ keyId, reason }` where `reason` is `'suspected_compromise' | 'other'`.
