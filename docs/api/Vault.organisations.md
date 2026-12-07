# Organisations API (`/api/v1/organisations`)

All organisation endpoints require a valid session (`Cookie`), and mutating requests require `X-CSRF-Token`.

| Method | Path | Description |
|---|---|---|
| `GET` | `/organisations` | List organisations the current user belongs to |
| `POST` | `/organisations` | Create an organisation (`{ name, slug }`) |
| `POST` | `/organisations/join` | Join an organisation by invite code (`{ code }`) |
| `GET` | `/organisations/invitations` | List incoming direct invitations for current user |
| `POST` | `/organisations/invitations/:invitationId/accept` | Accept a direct invitation |
| `POST` | `/organisations/invitations/:invitationId/decline` | Decline a direct invitation |
| `GET` | `/organisations/:orgId` | Get organisation details, members & role |
| `GET` | `/organisations/:orgId/activity` | List organisation audit activity |
| `PATCH` | `/organisations/:orgId` | Update organisation name/slug (`owner`/`admin`) |
| `DELETE` | `/organisations/:orgId` | Delete organisation (`owner` only) |
| `POST` | `/organisations/:orgId/logo` | Upload organisation logo (`multipart/form-data`, field `file`) |
| `DELETE` | `/organisations/:orgId/logo` | Delete organisation logo |
| `GET` | `/organisations/:orgId/invites` | List active invite links/codes |
| `POST` | `/organisations/:orgId/invites` | Create invite code (`{ role: 'member' \| 'admin' }`) or direct invite |
| `DELETE` | `/organisations/:orgId/invites/:inviteId` | Revoke an invite |
| `PATCH` | `/organisations/:orgId/members/:userId` | Update member role (`{ role: 'member' \| 'admin' }`) |
| `DELETE` | `/organisations/:orgId/members/:userId` | Remove a member from the organisation |
