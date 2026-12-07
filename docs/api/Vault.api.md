# Vault HTTP API Reference

> **Scope:** Complete HTTP API exposed by the Vault backend (`/api/health` and `/api/v1/*`).

## Environments and Base URLs

| Environment | Base URL | API Base |
|---|---|---|
| Local default | `http://127.0.0.1:3300` | `http://127.0.0.1:3300/api/v1` |

The health endpoint is mounted outside the versioned API at `GET /api/health`. All other routes are mounted under `/api/v1`.

## Exposed Modules

| Module | Purpose | Reference |
|---|---|---|
| Health | API & dependency readiness (MongoDB, Redis, OpenBao, Storage) | `GET /api/health` |
| Auth | Registration, login, sessions, CSRF, re-auth, TOTP 2FA, Email OTP | [Vault.auth.md](./Vault.auth.md) |
| Users | Tag availability, profile updates, custom avatar upload/delete/get | [Vault.users.md](./Vault.users.md) |
| Keys | Ed25519 signing keys: create, rename, rotate, revoke, public key lookup | [Vault.keys.md](./Vault.keys.md) |
| Documents | PDF, DOCX, XLSX & PPTX signing, versioning, proof-embedded downloads, lookup & embedded verification, audit logs, deletion | [Vault.documents.md](./Vault.documents.md) |
| Organisations | Org creation, invite codes, direct invitations, member roles, activity feed, org logo | [Vault.organisations.md](./Vault.organisations.md) |
| Co-Sign | Multi-party Ed25519 co-signature requests, inbox, sign, decline, revoke, remind | [Vault.cosign.md](./Vault.cosign.md) |

---

## Complete Route Index

### Health
| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Health & dependency readiness report |

### Auth (`/api/v1/auth`)
| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Create account and start session |
| `POST` | `/auth/login` | Public | Authenticate with identifier + password (+ optional `totpCode`) |
| `POST` | `/auth/logout` | Public/idempotent | End current session |
| `POST` | `/auth/logout-all` | Session + CSRF | End all sessions for current user |
| `POST` | `/auth/reauth` | Session + CSRF | Confirm password and refresh re-auth timestamp |
| `POST` | `/auth/change-password` | Session + CSRF | Change password and invalidate sibling sessions |
| `GET` | `/auth/me` | Session | Return current user and CSRF token |
| `GET` | `/auth/sessions` | Session | List active sessions |
| `DELETE` | `/auth/sessions/:ref` | Session + CSRF | Revoke a specific session |
| `POST` | `/auth/verify-email/send` | Session + CSRF | Send 6-digit email verification OTP |
| `POST` | `/auth/verify-email/confirm` | Session + CSRF | Confirm email with 6-digit OTP |
| `POST` | `/auth/totp/setup` | Session + CSRF | Generate TOTP secret & `otpauthUri` |
| `POST` | `/auth/totp/enable` | Session + CSRF | Enable TOTP 2FA with 6-digit code |
| `POST` | `/auth/totp/disable` | Session + CSRF | Disable TOTP 2FA with password |

### Users (`/api/v1/users`)
| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/users/tag-availability?tag=` | Public | Check whether a `@tag` is available |
| `PATCH` | `/users/me` | Session + CSRF | Update display name |
| `POST` | `/users/me/avatar` | Session + CSRF | Upload custom avatar (`multipart/form-data`, field `file`) |
| `DELETE` | `/users/me/avatar` | Session + CSRF | Remove custom avatar |
| `GET` | `/users/:userId/avatar` | Public | Fetch user's custom avatar image |

### Keys (`/api/v1/keys`)
| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/keys/me` | Session | List current user's signing keys |
| `POST` | `/keys` | Session + CSRF | Create a new named Ed25519 signing key |
| `PATCH` | `/keys/:keyId` | Session + CSRF | Rename a signing key |
| `POST` | `/keys/rotate` | Session + CSRF + fresh auth | Rotate a key (`{ keyId }`) |
| `POST` | `/keys/revoke` | Session + CSRF + fresh auth | Revoke a key (`{ keyId, reason }`) |
| `GET` | `/keys/:keyId/versions/:keyVersion/public` | Public | Retrieve public key & certificate |

### Documents (`/api/v1/documents`)
| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/documents` | Session + CSRF + fresh auth | Upload & sign PDF, DOCX, XLSX, or PPTX (or append version) |
| `GET` | `/documents` | Session | List documents (supports `?orgId=`) |
| `GET` | `/documents/:documentId/versions` | Session | List versions for a document |
| `GET` | `/documents/:documentId/versions/:versionId` | Session | Get version metadata |
| `GET` | `/documents/:documentId/versions/:versionId/download` | Session | Download file with embedded Vault proof |
| `GET` | `/documents/:documentId/versions/:versionId/proof` | Public | Retrieve signed proof bundle |
| `GET` | `/documents/:documentId/versions/:versionId/verifications` | Session | List verification audit events |
| `POST` | `/documents/:documentId/versions/:versionId/verify` | Public | Verify candidate file against saved proof |
| `POST` | `/documents/verify-embedded` | Public | Verify candidate file via its embedded proof |
| `PATCH` | `/documents/:documentId` | Session + CSRF | Update document metadata / labels |
| `DELETE` | `/documents/:documentId/versions/:versionId` | Session + CSRF | Delete a specific version |
| `DELETE` | `/documents/:documentId` | Session + CSRF | Delete a document and all versions |

### Organisations (`/api/v1/organisations`)
See [Vault.organisations.md](./Vault.organisations.md) for all 16 endpoints.

### Co-Sign (`/api/v1/cosign`)
See [Vault.cosign.md](./Vault.cosign.md) for all 7 endpoints.
