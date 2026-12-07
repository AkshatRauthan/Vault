# Security Policy & Threat Model (`v1.0.0`)

## 1. Cryptographic Guarantees

- **Signatures**: Ed25519 (`ed25519`) managed inside OpenBao Transit — private keys never touch Node.js memory or disk.
- **Canonicalization**: Proof manifests (`vault-signature/v1`) are serialized using **RFC 8785** canonical JSON before signing.
- **Byte Integrity**: 64 KiB chunked Merkle tree (`vault-merkle-v1`) + full-file SHA-256 enables exact localization of tampered byte ranges.
- **Lossless Embedded Proofs**:
  - PDFs carry `%VAULT_PROOF_V1:` in a comment tail + `startxref` trailer without modifying original PDF objects.
  - OOXML files (`.docx`, `.xlsx`, `.pptx`) carry `VAULT_OOXML_PROOF_V1:` in the ZIP EOCD comment without modifying compressed ZIP entries.
- **Password & Session Security**: Argon2id password hashing, HTTP-only signed session cookies backed by Redis, `X-CSRF-Token` validation on mutating routes, 15-minute re-authentication window for signing/key rotation, and RFC 6238 TOTP 2FA.

---

## 2. Preflight Sandboxing & Active-Content Rejection

Every uploaded document is inspected before fingerprinting or storage:

| Format | Rejected Threats (`HTTP 422`) |
|---|---|
| **PDF** | `/JavaScript`, `/Launch` actions, `/XFA` forms, pre-existing `/ByteRange` signatures, password-encrypted PDFs, malformed xref/streams (`qpdf`), page/memory/timeout limit breaches |
| **DOCX / XLSX / PPTX** | Macro-enabled packages (`vbaProject.bin`), password-encrypted packages (`EncryptionInfo` / `EncryptedPackage`), malformed ZIP archives, excessive entry counts (`> 2000`), XML expansion/zip-bombs (`> 35 MB` uncompressed XML), spoofed extensions |

---

## 3. Zero-Account Privacy Model

Segment text indexes (PDF paragraphs, DOCX paragraphs, XLSX rows, PPTX slide text) are encrypted with **OpenBao AES-GCM** before persistence.
- **Authorized Owners / Org Members**: Receive decrypted original text and word-level diffs during verification.
- **Anonymous / Public Verifiers**: Receive cryptographic validity, Merkle chunk localization, and change locations (`status`, `page`/`sheet`/`slide`, `segmentId`) — original text is strictly redacted.

---

## 4. Reporting a Vulnerability

Please report security issues privately to the maintainers with reproduction steps rather than opening a public issue.
