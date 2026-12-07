# Backend Local Startup Guide (`v1.0.0`)

Follow these steps to bring up the Vault backend and all supporting infrastructure locally.

---

## 1. Prerequisites

- **Node.js `v24+`** and **`pnpm`**
- **Docker & Docker Compose** (runs MongoDB, Redis, and OpenBao)
- **`qpdf`** installed on your `PATH` (`sudo apt install qpdf` / `brew install qpdf`)

---

## 2. Configure Environment

```bash
cd backend
cp .env.example .env
pnpm install
```

Generate random secrets for `CSRF_TOKEN_SECRET` and `SESSION_COOKIE_SECRET` inside `backend/.env`, and configure your `SUPABASE_*` credentials.

---

## 3. Start Infrastructure & Bootstrap OpenBao

```bash
cd backend

# 1. Start MongoDB, Redis, and OpenBao containers
pnpm dev:env:up

# 2. Generate dev TLS certificates for OpenBao (first time only)
pnpm openbao:certs

# 3. Initialize, unseal, and create Transit mounts + app token (first time only)
pnpm openbao:bootstrap
```

> Copy the `VAULT_PLATFORM_PINNED_KEYS_JSON` and `OPENBAO_TOKEN` printed by `pnpm openbao:bootstrap` into `backend/.env`.

If you restart your machine or containers later, unseal OpenBao with:
```bash
pnpm openbao:unseal
```

---

## 4. Run the Backend Server

```bash
cd backend
pnpm dev
```

Verify the server and all 4 dependencies (`database`, `cache`, `signing`, `storage`) are `up`:
```bash
curl -s http://127.0.0.1:3300/api/health
```
