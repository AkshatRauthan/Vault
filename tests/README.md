# Vault System-Wide Testing & Telemetry Platform

Production-grade TypeScript testing and observability suite for Vault, built with **Vitest**, **Zod**, **Playwright**, and a cross-worker **Telemetry Reporter**. 

All PDF, DOCX, XLSX, and PPTX fixtures (including adversarial security payloads) are generated **programmatically in memory** on every run — zero stale static binary blobs required.

---

## Architecture (4 Verification Tiers)

| Tier | Module | Project | Location | What It Covers |
|---|---|---|---|---|
| 1 | **Engine** | `engine` | `tests/engine/*.spec.ts` | Direct `@core/*` invariants: RFC 8785 canonicalization, 64 KiB Merkle chunk bit-flip localization, Ed25519 verification, lossless PDF & ZIP EOCD proof round-trips, OOXML macro/encryption/malformed preflight rejections |
| 2 | **Live API** | `api` | `tests/api/*.spec.ts` | Zod-validated HTTP contracts against live MongoDB, Redis, OpenBao & Storage: `/api/health`, Auth/CSRF/TOTP 2FA/Email OTP/Sessions/Profile, Keys lifecycle, PDF/DOCX/XLSX/PPTX 3-stage pipelines, Versioning/Audit/Erasure, Organisations & Co-signing |
| 3 | **Browser E2E** | `e2e` | `tests/e2e/*.spec.ts` | Playwright Chromium E2E across the live React UI (`PdfEvidenceViewer`, `DocxEvidenceViewer`, `XlsxEvidenceViewer`, `PptxEvidenceViewer`) with zero-pageerror assertions |
| 4 | **Telemetry & SLO** | `telemetry` | `tests/telemetry/*.spec.ts` | Parallel mixed-format sign/download/verify bursts, `/api/health` dependency snapshots, `p50`/`p95`/`p99` latency SLIs |

---

## Quick Start

### 1. Start the Test Environment (Mailpit + Chromium)
```bash
cd tests
pnpm test:env:up
```
This launches:
- **Mailpit** (`axllent/mailpit`) — SMTP on `:1025`, HTTP API & Web UI on `:8025` (persisted in `tests/.docker/mailpit`)
- **Headless Chromium** (`chromedp/headless-shell`) — Chrome DevTools Protocol (CDP) on `:9222` (~280 MB lightweight image)

> Point your backend `.env` to `SMTP_HOST=127.0.0.1` and `SMTP_PORT=1025` so the Email OTP test in Suite 02 captures live verification emails from Mailpit.

### 2. Run Tests
```bash
cd tests

# Strict TypeScript type-check across all 4 tiers
pnpm typecheck

# Tier 1: Fast deterministic engine & crypto invariants (no running server required)
pnpm test:engine

# Full backend system-wide suite + concurrency + telemetry (requires live backend)
pnpm test

# Tier 3: Playwright Browser E2E (requires live frontend + backend)
pnpm test:e2e:docker   # uses containerized Chromium (http://127.0.0.1:9222)
# or: pnpm test:e2e    # uses local Chromium if installed

# Everything (Vitest + Playwright)
pnpm test:all
```

### 3. Manage Test Containers
```bash
pnpm test:env:stop     # stop containers
pnpm test:env:start    # start stopped containers
pnpm test:env:logs     # tail container logs
pnpm test:env:delete   # remove containers
pnpm test:env:reset    # remove containers and wipe tests/.docker/
```

---

## Suite Catalog

- **`tests/engine/merkle-and-signing.spec.ts`** — RFC 8785 determinism, 64 KiB `ChunkFingerprinter` bit-flip localization, `0-segment`/`1-leaf`/odd-leaf Merkle trees, Unicode NFC normalization, Ed25519 signature & tamper rejection.
- **`tests/engine/embedded-proof-invariants.spec.ts`** — Lossless `extract(embed(bytes)) === bytes` invariants for PDF comments and OOXML ZIP EOCD comments (`.docx`, `.xlsx`, `.pptx`) + corruption detection.
- **`tests/engine/preflight-adversarial.spec.ts`** — Mutual exclusivity of `sniffDocx` / `sniffXlsx` / `sniffPptx`, `vbaProject.bin` macro rejection, `EncryptionInfo` rejection, malformed ZIP & size-limit checks.
- **`tests/api/01-health-security.spec.ts`** — `/api/health` dependency checks (`database`, `cache`, `signing`, `storage`), Helmet headers, structured `404` envelope.
- **`tests/api/02-auth-csrf-totp-profile.spec.ts`** — Registration, duplicate `409`, wrong password `401`, CSRF `403` enforcement, profile & avatar validation, RFC 6238 TOTP 2FA lifecycle, Mailpit Email OTP verification, session revocation & re-auth.
- **`tests/api/03-keys-lifecycle.spec.ts`** — Key create/rename, rotation (`v1 -> retired` still verifies), revocation (`v2 -> revoked`), cross-user isolation (`403`/`404`).
- **`tests/api/04-pdf-pipeline.spec.ts`** — Adversarial `422` preflight matrix, multi-page contract signing, lossless `download -> verify-embedded`, modified/metadata-only localization, anonymous text redaction, 0-segment & Unicode NFC PDFs.
- **`tests/api/05-ooxml-pipelines.spec.ts`** — Full DOCX, XLSX (multi-sheet + formulas), and PPTX (multi-slide) sign -> lossless embedded download -> `verify-embedded` -> diff localization -> anonymous redaction -> `422` macro/encrypted/spoofed rejections.
- **`tests/api/06-versioning-audit-erasure.spec.ts`** — Multi-version append (`PDF` -> `DOCX`), label filtering, verification audit logs, public proof endpoint, version & document deletion (`404` afterwards).
- **`tests/api/07-orgs-and-cosign.spec.ts`** — Org creation, invite codes, non-member `403` isolation, org-scoped DOCX/XLSX/PPTX uploads, co-sign `request -> inbox -> sign`, `decline`, `revoke`, member role promotion (`admin`) & removal.
- **`tests/telemetry/concurrency-slo.spec.ts`** — Parallel mixed-format sign/download/verify burst, `/api/health` pre/post snapshots, `0` 5xx & `p95` SLO assertions.

---

## Configuration

| Variable | Default | Description |
|---|---|---|
| `VAULT_ORIGIN` | `http://127.0.0.1:3300` | Backend origin (used for `/api/health`) |
| `VAULT_API_BASE` | `http://127.0.0.1:3300/api/v1` | Backend API v1 base URL |
| `VAULT_UI_BASE` | `http://127.0.0.1:5173` | Frontend URL for Playwright E2E |
| `MAILPIT_URL` | `http://127.0.0.1:8025` | Mailpit HTTP API for Email OTP tests |
| `PLAYWRIGHT_CDP_URL` | *(unset)* | Set to `http://127.0.0.1:9222` for Docker Chromium |
| `VAULT_LOAD_CONCURRENCY` | `4` | Parallel worker count in Tier 4 burst test |

---

## Telemetry & CI Reports

Every Vitest run writes:
- `tests/reports/telemetry-latest.json` (plus timestamped `telemetry-<iso>.json`) — endpoint `min`/`avg`/`p50`/`p95`/`p99`/`max` latencies, throughput, per-format benchmarks, and `/api/health` snapshots.
- `tests/reports/junit-latest.xml` — standard JUnit XML report for CI/CD.
