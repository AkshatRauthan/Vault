# Platform Testing Guide (`v1.0.0`)

Vault includes a 4-tier TypeScript testing and telemetry suite in `tests/` built with **Vitest**, **Zod**, **Playwright**, and a custom **Telemetry Reporter**.

---

## 1. Quick Start

```bash
cd tests
pnpm install

# Optional: start Mailpit (Email OTP sink) & lightweight headless Chromium (~280 MB)
pnpm test:env:up
```

---

## 2. Running Test Tiers

| Command | Tier | Requires Live Backend? | What It Verifies |
|---|---|---|---|
| `pnpm typecheck` | Static | No | Strict TypeScript check across all 4 tiers |
| `pnpm test:engine` | Tier 1 (`engine`) | No | RFC 8785, 64 KiB Merkle bit-flips, Ed25519, lossless PDF/ZIP EOCD proofs, OOXML preflight |
| `pnpm test:api` | Tier 2 (`api`) | Yes (`:3300`) | Zod contracts, Health, Auth/CSRF/TOTP/Email OTP, Keys, PDF/DOCX/XLSX/PPTX, Versioning, Orgs & Co-sign |
| `pnpm test:telemetry` | Tier 4 (`telemetry`) | Yes (`:3300`) | Parallel mixed-format sign/download/verify bursts & `p95` SLO gate |
| `pnpm test` | Tiers 1 + 2 + 4 | Yes (`:3300`) | Full backend + engine + concurrency suite with telemetry scorecard |
| `pnpm test:e2e:docker` | Tier 3 (`e2e`) | Yes (`:3300` + `:5173`) | Playwright Chromium UI E2E via containerized Chrome (`:9222`) |

---

## 3. Telemetry & CI Reports

Every `pnpm test` run automatically cleans up uploaded test documents (`afterAll` hooks) and generates:
- `tests/reports/telemetry-latest.json` — endpoint latency percentiles (`min`, `avg`, `p50`, `p95`, `p99`, `max`), throughput, format benchmarks, and `/api/health` snapshots.
- `tests/reports/junit-latest.xml` — CI-ready JUnit XML report.
