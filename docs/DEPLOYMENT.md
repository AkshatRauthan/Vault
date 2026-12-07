# Production Deployment Guide (`v1.0.0`)

This guide covers deploying Vault (`backend` + `frontend`) in a production environment.

---

## 1. Infrastructure Requirements

| Component | Purpose | Notes |
|---|---|---|
| **Node.js `24+`** | Backend runtime | Run compiled output (`dist/src/index.js`) |
| **MongoDB `7+`** | Document metadata, versions, proofs, orgs, audit events | Enable replica set & TLS in production |
| **Redis `7+`** | Sessions, CSRF tokens, re-auth windows, OTPs | Persistent/replicated instance recommended |
| **OpenBao** | Ed25519 Transit keys, platform certificates, AES-GCM text-index encryption | Must run over TLS and be unsealed on boot |
| **Supabase Storage** | Original file & avatar object storage | Private bucket (`SUPABASE_BUCKET=vault`) |
| **`qpdf`** | PDF structural validation & preflight | Must be installed on the backend host (`PREFLIGHT_QPDF_PATH=qpdf`) |

---

## 2. Environment Configuration (`backend/.env`)

Start from `backend/.env.example` and set production values:

### Server & Security
- `NODE_ENV=production` — enables strict `express-rate-limit` enforcement across auth, signing, verification, and key endpoints.
- `PORT=3300`, `HOST=0.0.0.0`
- `CORS_ORIGINS` — exact comma-separated origin(s) of the deployed frontend (e.g. `https://vault.yourdomain.com`).
- `CSRF_TOKEN_SECRET` & `SESSION_COOKIE_SECRET` — generate two independent 32+ byte random secrets.

### OpenBao & Trust Anchors
- `OPENBAO_ADDR`, `OPENBAO_CA_CERT_PATH`, `OPENBAO_TOKEN` (use a scoped `vault-app` policy token, never the root/admin token).
- `VAULT_PLATFORM_PINNED_KEYS_JSON` — copy the pinned platform key array generated during bootstrap; retain old entries across platform key rotations so historical certificates remain verifiable.

### Storage & Preflight
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET=vault`
- `PREFLIGHT_MAX_FILE_SIZE_BYTES=50000000` (50 MB), `PREFLIGHT_MAX_PAGES=1000`, `PREFLIGHT_MAX_WORKER_MEMORY_MB=512`, `PREFLIGHT_TIMEOUT_MS=30000`

### SMTP (Email Verification OTPs)
- Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM` so `/api/v1/auth/verify-email/send` delivers live OTP emails.

---

## 3. Build & Start

```bash
# Backend
cd backend
pnpm install --frozen-lockfile
pnpm build
NODE_ENV=production pnpm start

# Frontend (static assets -> frontend/dist/)
cd ../frontend
pnpm install --frozen-lockfile
pnpm build
```

Serve `frontend/dist/` behind a reverse proxy (Nginx / Caddy / Cloudflare) with HTTPS terminated at the edge, forwarding `/api/*` to the backend (`127.0.0.1:3300`) and preserving `Host`, `X-Forwarded-For`, and `X-Forwarded-Proto` headers.

---

## 4. Health & Readiness Probe

Poll `GET /api/health` (`200 OK` when `status === "ok"`). It checks live connectivity and latency for `database` (MongoDB), `cache` (Redis), `signing` (OpenBao), and `storage`.
