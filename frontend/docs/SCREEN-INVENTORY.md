# Vault frontend — mandatory screen inventory

The first frontend milestone covers the 15 screens agreed for Vault. The `/verify` identifier-entry page is an additional utility route used to reach public verification and is not counted as a separate core product screen.

| # | Screen | Route | Access | Main behavior |
|---:|---|---|---|---|
| 01 | Landing page | `/` | Public | Product overview, how-it-works, trust principles, API health indication, register and verify entry points |
| 02 | Sign in | `/login` | Public | Email or tag, password, short/long session choice, preserve requested destination |
| 03 | Create account | `/register` | Public | Name, tag availability, email, password validation, account creation and short session |
| 04 | Public proof viewer | `/proof/:documentId/:versionId` | Public | Read manifest, SHA-256, signature, certificate and signed key metadata |
| 05 | Public document verification | `/verify/:documentId/:versionId` | Public | Submit a candidate PDF for byte and paragraph verification |
| 06 | Verification results | `/verify/:documentId/:versionId/results` | Public; richer text evidence for owner | Signature/certificate evidence, byte match, paragraph change list and PDF location highlights |
| 07 | Dashboard | `/app` | Authenticated | User greeting, document count, recent records and live backend/dependency status |
| 08 | My documents | `/app/documents` | Authenticated | Search/list of the current user's documents |
| 09 | Upload and sign | `/app/documents/new` | Authenticated + fresh password auth | Create a document or add a version, preflight rejection feedback, signing flow |
| 10 | Document details and version history | `/app/documents/:documentId` | Owner | Append-only version timeline and add-version action |
| 11 | Version details and PDF viewer | `/app/documents/:documentId/versions/:versionId` | Owner | Fingerprint, profile, proof, original PDF preview/download and verification entry point |
| 12 | Signing key management | `/app/settings/keys` | Authenticated + fresh password auth for changes | Key history, active key, public bundle lookup, rotate and revoke |
| 13 | Profile settings | `/app/settings/profile` | Authenticated | Update display name; show immutable tag/email as read-only |
| 14 | Security settings | `/app/settings/security` | Authenticated | Change password and sign out all sessions |
| 15 | Active sessions | `/app/settings/sessions` | Authenticated | List current and remote sessions, see IP/browser/expiry/short-vs-long/suspicious status, revoke remote sessions or sign out current browser |

## Additional utility route

| Route | Purpose |
|---|---|
| `/verify` | Accepts document and version UUIDs from a Vault proof link, then navigates to screen 05 |

## API limitations reflected in the UI

The current backend does not expose password reset, email verification, email/tag changes, document deletion, sharing/team accounts, or non-PDF signing. The frontend does not present these as working features.
