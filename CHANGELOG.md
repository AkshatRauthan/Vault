# Changelog

All notable changes to Vault are documented in this file. This project adheres to [Semantic Versioning](https://semver.org/).

## [1.0.0] — 2026-12-07

### Added
- **Multi-Format Cryptographic Signing & 3-Stage Verification**:
  - Full support for **PDF** (`vault-pdf-paragraph-v1`), **Word `.docx`** (`vault-docx-paragraph-v1`), **Excel `.xlsx`** (`vault-xlsx-sheet-v1`), and **PowerPoint `.pptx`** (`vault-pptx-slide-v1`).
  - Byte-lossless embedded proofs for PDF (comment tail) and OOXML ZIP packages (EOCD comment).
  - 64 KiB Merkle chunk localization (`vault-merkle-v1`) and word-level diffing with owner-only encrypted text privacy.
- **Identity, Security & Key Management**:
  - Argon2id authentication, Redis-backed HTTP-only sessions, CSRF protection, 15-minute re-authentication gate, RFC 6238 TOTP 2FA, and Email OTP verification.
  - OpenBao-backed Ed25519 signing keys with creation, renaming, rotation (`retired` historical validity), and revocation.
- **Organisations & Multi-Party Co-Signing**:
  - Team workspaces with roles (`owner`, `admin`, `member`), invite codes, direct invitations, activity feeds, and multi-signer Ed25519 co-signing (`request`, `sign`, `decline`, `revoke`, `remind`).
- **Frontend Visual Diff & Workspace App**:
  - Format-specific visual diff viewers (`PdfEvidenceViewer`, `DocxEvidenceViewer`, `XlsxEvidenceViewer`, `PptxEvidenceViewer`) with unified/side-by-side comparison, synced scroll/zoom, and embedded image/graphic rendering.
  - Custom avatar studio (DiceBear presets + custom uploads), command palette, and dark/light theme support.
- **Testing & Telemetry Platform (`tests/`)**:
  - 4-tier Vitest + Zod + Playwright + Telemetry suite with containerized Mailpit & headless Chromium (`docker-compose.test.yaml`).
