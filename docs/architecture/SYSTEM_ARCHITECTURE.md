# Vault System Architecture (`v1.0.0`)

This document describes the cryptographic design, preflight security model, lossless proof embedding, and multi-tenant data flows of Vault `1.0.0`.

---

## 1. Cryptographic Trust Chain

Every signature in Vault is anchored to a verifiable three-tier trust chain:

1. **Platform Root Key (OpenBao)**: Signs user key certificates (`vault-key-certificate/v1`) binding a `userId`, `keyId`, `keyVersion`, `algorithm: 'ed25519'`, and public key.
2. **User Signing Key (OpenBao Transit)**: Each user (or rotated key version) has an Ed25519 keypair managed in OpenBao. Private keys never leave OpenBao memory.
3. **Canonical Proof Manifest (`vault-signature/v1`)**:
   - Serialized using **RFC 8785** canonical JSON (`backend/core/crypto/canonicalize.ts`).
   - Commits to the file SHA-256, 64 KiB Merkle root (`vault-merkle-v1`), preflight policy/parser toolchain, signer identity, key version, and format-specific content Merkle root.
   - Signed with the user's Ed25519 key.

### Key Rotation & Revocation Semantics
- **Rotation** increments `keyVersion` (`v1` → `v2`) and marks `v1` as `retired`. Historical documents signed with `v1` continue to verify with `signatureValid: true` and `keyStatus: 'retired'`.
- **Revocation** marks the active key version as `revoked`. Subsequent verifications flag `keyStatus: 'revoked'` so verifiers know the key was compromised or retired prematurely.

---

## 2. Format Preflight & Security Isolation

Before any file is fingerprinted or stored, it passes through a format-specific preflight handler registered in `backend/src/modules/document/document.instance.ts`:

- **PDF**: Magic-byte sniff (`%PDF-`) → `qpdf` structural validation → rejection of `/JavaScript`, `/Launch`, `/XFA`, existing `/ByteRange` signatures, and encrypted PDFs → `pdfjs-dist` worker extraction with page/memory/timeout limits.
- **OOXML (`.docx`, `.xlsx`, `.pptx`)**: ZIP header + central directory path sniff (`word/`, `xl/`, `ppt/`) → `jszip` archive validation → rejection of password-encrypted packages (`EncryptionInfo` / `EncryptedPackage`), VBA macros (`vbaProject.bin`), excessive entry counts, and uncompressed XML size bombs → `fast-xml-parser` deterministic extraction.

---

## 3. Lossless Embedded Proof Architecture

When a user downloads a signed version (`GET /api/v1/documents/:documentId/versions/:versionId/download`), Vault embeds the proof manifest, signature, certificate, chunk leaves, and **AES-GCM encrypted segment index** into the downloaded file **without altering the original file's hashable payload**:

- **PDF**: Appends a `%VAULT_PROOF_V1:` comment block followed by a valid `startxref ... %%EOF` tail. Extracting strips from the marker byte offset, restoring the exact original PDF byte-for-byte.
- **OOXML (`.docx`, `.xlsx`, `.pptx`)**: Writes a gzipped `VAULT_OOXML_PROOF_V1:` payload into the ZIP **End-of-Central-Directory (EOCD)** comment and updates the 2-byte comment length field. All ZIP entries and central directory offsets remain untouched, so stripping the EOCD comment restores the exact original OOXML archive 100% losslessly.

---

## 4. 3-Stage Verification & Privacy Model

```mermaid
sequenceDiagram
    participant V as Verifier (Owner or Anonymous)
    participant API as Verify Service
    participant OB as OpenBao
    participant PF as Preflight Engine

    V->>API: Upload Candidate (Lookup or Embedded)
    API->>API: Strip Embedded Proof (if present) -> rawBytes
    API->>API: Stage 1: Verify Certificate, Ed25519 Manifest & Co-Signers
    API->>API: Stage 2: ChunkFingerprinter (64 KiB Merkle Tree) -> chunk diff
    API->>PF: Stage 3: Extract Candidate Segments (PDF / DOCX / XLSX / PPTX)
    alt Authorized Owner or Org Member
        API->>OB: Decrypt stored segment index
        API-->>V: Full diff + original/current text + word-level tokens
    else Anonymous / Public Verifier
        API-->>V: Localization only (status, page/sheet/slide, segmentId) — text redacted
    end
```

---

## 5. Multi-Tenant Organisations & Co-Signing

- Documents can belong to a personal workspace or an **Organisation** (`orgId`).
- Organisation members (`owner`, `admin`, `member`) share access to org documents; non-members receive `403`.
- Any org member can be invited to **co-sign** a specific document version. Co-signers sign the exact same canonical manifest bytes with their own OpenBao Ed25519 key, and co-signatures are verified alongside the primary signer during Stage 1.
