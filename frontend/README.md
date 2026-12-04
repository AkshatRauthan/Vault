# Vault frontend

React + TypeScript frontend for the Vault PDF document-integrity backend. The interface follows the Vault **Signal** design guide and `src/styles/vault-signal-tokens.css` is the source of truth for design tokens.

## Requirements

- Node.js 20.19+ (Node 22 recommended)
- npm 10+
- Vault backend available at `http://127.0.0.1:3300` for local development

## Install and develop

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`. The Vite development proxy forwards `/api/*` to `VITE_DEV_API_TARGET`.

## Production build and start

```bash
npm run build
npm run start
```

`npm run build` type-checks the TypeScript application and writes the static production bundle to `build/`. `npm run start` serves **that `build/` directory** using the included Node static server, including SPA route fallback for URLs such as `/app/settings/sessions`.

Default production static server address: `http://localhost:4173`. Set `HOST` and `PORT` to override it.

> `npm run start` serves the frontend bundle only. The Vault API backend must run separately.

## Environment variables

Development:

```env
VITE_API_BASE_URL=
VITE_DEV_API_TARGET=http://127.0.0.1:3300
VITE_MAX_UPLOAD_BYTES=50000000
```

Production: set `VITE_API_BASE_URL` to the backend origin **including `/api/v1` before running `npm run build`**. Optionally set `VITE_HEALTH_URL` to the backend's `/api/health` endpoint.

## Screens and API coverage

- `docs/SCREEN-INVENTORY.md` lists all 15 mandatory product screens and the additional `/verify` lookup utility route.
- `docs/API-INTEGRATION.md` maps all 22 exposed endpoints across Health, Auth, Users, Documents and Keys to the frontend screens and documents cookie sessions, CSRF and fresh-password flows.
- `docs/DESIGN-GUIDE.md` contains the Signal frontend rules.

## Authentication model

The backend uses signed, opaque HttpOnly session cookies, not JWTs. The frontend uses `credentials: include`, restores sessions with `GET /auth/me`, keeps the CSRF token in memory, and sends `X-CSRF-Token` on mutating requests. Sessions are refreshed when the tab becomes visible or regains focus. The Active Sessions screen calls `GET /auth/sessions`, displays current and remote sessions, and revokes a remote session with its opaque `ref`; it never receives raw session IDs. Security Settings calls `/auth/change-password` and `/auth/logout-all`. Sensitive signing and key operations use `/auth/reauth` when the server requires fresh authentication.

## Important scope limits

The current backend has no password-reset, email-verification, email/tag-edit, document-delete, sharing/team or non-PDF signing endpoints. The frontend intentionally does not simulate those features.

## Backend CORS requirement

For credentialed browser requests, the backend must allow the CSRF header and an explicit frontend origin. Apply the exact patch in `docs/BACKEND-CORS-PATCH.md`. Do not use `CORS_ORIGINS=*` with `credentials: true`. OpenBao remains server-to-server; no browser CORS change is needed.
