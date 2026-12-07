# Co-Sign API (`/api/v1/cosign`)

Multi-party Ed25519 co-signing for organisation documents (`.pdf`, `.docx`, `.xlsx`, `.pptx`). All endpoints require a valid session, and mutating requests require `X-CSRF-Token`.

| Method | Path | Description |
|---|---|---|
| `GET` | `/cosign/inbox` | List pending/historical co-signature requests assigned to current user |
| `GET` | `/cosign/documents/:documentId/versions/:versionId` | List co-signature requests for a specific document version |
| `POST` | `/cosign/requests` | Create a co-sign request (`{ documentId, versionId, identifier, note? }`) |
| `POST` | `/cosign/requests/:requestId/sign` | Sign the manifest with your personal Ed25519 key |
| `POST` | `/cosign/requests/:requestId/decline` | Decline a co-signature request |
| `DELETE` | `/cosign/requests/:requestId` | Revoke a pending co-signature request |
| `POST` | `/cosign/requests/:requestId/remind` | Send a reminder for a pending request |
