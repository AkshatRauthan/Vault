# Required backend CORS change

The frontend sends the session-bound CSRF token in `X-CSRF-Token` for unsafe methods (`POST`, `PATCH`, `PUT`, `DELETE`). The backend CORS allowlist must include that header for cross-origin browser deployments.

In `backend/src/config/cors.config.ts`, change:

```ts
allowedHeaders: ['Content-Type', 'Authorization'],
```

to:

```ts
allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
```

For local Vite development, set the backend `.env` to an explicit origin:

```env
CORS_ORIGINS=http://localhost:5173
```

For production, set `CORS_ORIGINS` to the exact deployed frontend origin(s), comma-separated if needed. Do not use `*` with `credentials: true`.

The frontend uses the backend's `HttpOnly` session cookie with `credentials: 'include'`. It never reads the cookie, never stores session IDs, and does not use JWTs or localStorage for authentication. OpenBao is server-to-server and does not need browser CORS configuration.
