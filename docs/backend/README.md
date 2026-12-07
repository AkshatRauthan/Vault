# Vault Backend Engineering Guide (`v1.0.0`)

The Vault backend is a **Node.js 24 + Express 4 + TypeScript** service responsible for cryptographic signing, preflight sandboxing, 3-stage document verification, session/CSRF security, organisation RBAC, and co-signing orchestration.

---

## 1. Technology Stack

- **Runtime & Framework**: Node.js `v24+`, Express `4.x`, TypeScript `5.3+`, Zod validation
- **Database & Cache**: MongoDB (`mongoose`), Redis (`ioredis`) for sessions, CSRF tokens, re-auth windows, and OTPs
- **Key Management & Encryption**: OpenBao (`VAULT_ADDR` / Transit Ed25519 + AES-GCM text-index encryption)
- **Object Storage**: Supabase Storage (`backend/src/infra/storage/`) for original documents and avatars
- **Document Engines**: `qpdf` + `pdfjs-dist` (PDF), `jszip` + `fast-xml-parser` (DOCX, XLSX, PPTX), `diff` (word-level diffs)
- **Security**: `argon2`, `helmet`, `cors`, `express-rate-limit`, `cookie-parser`, `winston`

---

## 2. Directory Layout (`backend/`)

```text
backend/
├── core/                       # Framework-agnostic domain & crypto engines
│   ├── crypto/                 # Ed25519, RFC 8785 canonical JSON, 64 KiB ChunkFingerprinter, Merkle trees
│   ├── sign/                   # Manifest builders, certificate chain validation, verifyCandidate()
│   ├── documents/              # IDocumentHandler registry (sniff -> preflight dispatch)
│   ├── ooxml/                  # Shared ZIP security preflight & lossless EOCD proof embedding
│   ├── pdf/                    # PDF preflight, paragraph tree, comment-tail proof embedding
│   ├── docx/                   # DOCX preflight (<w:p> extraction)
│   ├── xlsx/                   # XLSX preflight (sheets, sharedStrings, rows, formulas)
│   └── pptx/                   # PPTX preflight (presentation slide order, <a:p> extraction)
├── src/
│   ├── app.ts                  # Express app, Helmet, CORS, rate limiting, CSRF & session middleware
│   ├── index.ts                # Server bootstrap & graceful shutdown
│   ├── config/                 # Typed environment & policy configs (preflight, signing, OpenBao, mail, etc.)
│   ├── infra/                  # MongoDB, Redis, OpenBao, Storage, and Nodemailer adapters
│   ├── modules/                # Feature modules: auth, user, session, keys, document, proof, organisation, cosign, storage, health
│   ├── routes/                 # Versioned /api/v1 router
│   └── shared/                 # Error classes, async handlers, Zod validation, rate-limit middlewares
└── scripts/openbao/            # Dev TLS cert generation & OpenBao bootstrap/unseal helpers
```

---

## 3. Security & Middleware Pipeline (`src/app.ts`)

1. **`helmet()` & `CorsConfig`**: Sets strict security headers and origin allow-lists.
2. **`globalRateLimit`**: IPv6-safe rate limiting (`skip` in `development`/`test` environments; active in production alongside `authRateLimit`, `signRateLimit`, `verifyRateLimit`, `keyManagementRateLimit`).
3. **`sessionLoader` & `csrfProtection`**: Resolves HTTP-only signed session cookies from Redis and enforces `X-CSRF-Token` on all mutating routes.
4. **`requireFreshAuth`**: Enforces a 15-minute password re-authentication window before signing documents or rotating/revoking keys.

---

## 4. Local Development & Operations

```bash
cd backend

# 1. Start infrastructure containers (MongoDB, Redis, OpenBao)
pnpm dev:env:up

# 2. Generate dev TLS certs & bootstrap/unseal OpenBao (first time)
pnpm openbao:certs
pnpm openbao:bootstrap

# 3. Run in watch mode (port 3300)
pnpm dev

# 4. Production build (tsc + tsc-alias)
pnpm build
pnpm start
```

### Container Management Scripts
- `pnpm dev:env:stop` / `pnpm dev:env:start` — pause or resume infra containers
- `pnpm dev:env:delete` / `pnpm dev:env:reset` — tear down containers (or wipe `.docker/` state)
- `pnpm openbao:unseal` — unseal OpenBao after a container restart
