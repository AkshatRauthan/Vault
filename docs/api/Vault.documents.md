# Documents module

**Prefix:** `/api/v1/documents`  
**Purpose:** accept and sign PDFs, manage a user's document/version history, expose signed proofs, and verify submitted candidate PDFs.

Only PDF uploads are currently accepted. The API exposes document and version operations; it does not expose a raw proof-store or paragraph-index endpoint.

## Endpoint summary

| Method | Path | Access | Success |
|---|---|---|---|
| `POST` | `/` | Session + CSRF + fresh password authentication | `201` accepted; `422` preflight rejected |
| `GET` | `/` | Session | `200` |
| `GET` | `/:documentId/versions` | Session; document owner only | `200` |
| `GET` | `/:documentId/versions/:versionId/download` | Session; version owner only | `200` binary PDF |
| `GET` | `/:documentId/versions/:versionId/proof` | Public | `200` |
| `POST` | `/:documentId/versions/:versionId/verify` | Public; CSRF if a valid cookie is present | `200` verification result |

## PDF upload format

Both upload and verify use **`multipart/form-data`** and a single file field named `file`.

In Postman select **Body → form-data**, add a row named `file`, change its type to **File**, and select a PDF. Do not manually set `Content-Type`; Postman must generate the multipart boundary.

### `POST /`

Uploads and signs a new PDF document, or adds a version to an existing document owned by the caller. A successful upload requires:

- a valid session cookie;
- the current `X-CSRF-Token`;
- password authentication within the previous 15 minutes (register/login/re-authentication establishes this window);
- a PDF that passes the configured preflight checks.

**Create a new document** — include `displayName` and omit `documentId`:

| Form field | Type | Example |
|---|---|---|
| `file` | File | `sample-contract.pdf` |
| `displayName` | Text | `Sample Contract - Demo` |

**Add a version to an existing document** — include `documentId` and omit `displayName`:

| Form field | Type | Example |
|---|---|---|
| `file` | File | `sample-contract-v2.pdf` |
| `documentId` | Text | `0192f5b0-7c21-7abc-8def-0123456789ab` |

Rules:

- `file` is required.
- `displayName` is optional in the schema but required when creating a new document; after trimming it must be 1–200 characters.
- `documentId` is optional and must be a UUID when supplied.
- When `documentId` is supplied, the existing document must belong to the current user; otherwise the API returns `404 Document not found`.
- Each accepted upload receives a new `versionId` and incrementing `versionNumber`.

`201 Created` (shape abbreviated to the API's important public fields):

```json
{
  "accepted": true,
  "document": {
    "documentId": "0192f5b0-7c21-7abc-8def-0123456789ab",
    "ownerId": "0192f5b0-7c21-7abc-8def-0123456789ac",
    "displayName": "Sample Contract - Demo",
    "latestVersionNumber": 1,
    "latestVersionId": "0192f5b0-7c21-7abc-8def-0123456789ad",
    "createdAt": "2026-12-04T00:00:00.000Z",
    "updatedAt": "2026-12-04T00:00:00.000Z"
  },
  "version": {
    "versionId": "0192f5b0-7c21-7abc-8def-0123456789ad",
    "documentId": "0192f5b0-7c21-7abc-8def-0123456789ab",
    "versionNumber": 1,
    "ownerId": "0192f5b0-7c21-7abc-8def-0123456789ac",
    "mediaType": "application/pdf",
    "sizeBytes": 246810,
    "sha256": "<sha256-hex>",
    "profile": "vault-pdf-paragraph-v1",
    "profileDowngraded": false,
    "proofId": "0192f5b0-7c21-7abc-8def-0123456789ae",
    "storageAvailable": true,
    "createdAt": "2026-12-04T00:00:00.000Z"
  },
  "manifest": { "schema": "vault-signature/v1", "profile": "vault-pdf-paragraph-v1" },
  "proof": {
    "proofId": "0192f5b0-7c21-7abc-8def-0123456789ae",
    "documentId": "0192f5b0-7c21-7abc-8def-0123456789ab",
    "versionId": "0192f5b0-7c21-7abc-8def-0123456789ad",
    "manifest": { "schema": "vault-signature/v1", "profile": "vault-pdf-paragraph-v1" },
    "signature": "<base64-ed25519-signature>",
    "certificate": { "payload": { "schema": "vault-key-certificate/v1" }, "signature": "<base64-certificate-signature>" }
  }
}
```

The snippets above abbreviate nested manifest/certificate fields for readability; the endpoint returns the complete stored records. Timestamps are ISO date strings. `storagePath` is not included in the response when absent.

### PDF signing profiles and downgrade behavior

The response always identifies the profile actually signed. If paragraph text extraction is available, the API signs using `vault-pdf-paragraph-v1` with `pdf-paragraph-v1` segmentation and `canonical-v1` canonicalization. When preflight succeeds but text extraction is not eligible on every page, the PDF can still be accepted under `vault-strict-v1`; the response sets `profileDowngraded: true` and includes `downgradeReason`. This downgrade is explicit, never silent.

An unsuccessful preflight returns `422 Unprocessable Entity` and persists no document/version/proof for that rejected upload:

```json
{
  "accepted": false,
  "reason": "encrypted",
  "detail": "Document is encrypted"
}
```

Possible rejection reasons:

| `reason` | Meaning |
|---|---|
| `unsupported-media-type` | Uploaded file signature is not a supported PDF |
| `encrypted` | PDF is encrypted/password-protected |
| `xfa-form` | XFA form is not supported |
| `javascript-or-launch-action` | Prohibited JavaScript or Launch action was found |
| `existing-signature` | PDF already contains a digital signature |
| `malformed-or-unrecoverable` | PDF structure/content could not be reliably parsed |
| `limits-exceeded` | Configured page/resource/time limits were exceeded |

Other documented errors: `400` missing file, invalid `documentId` or missing/invalid `displayName`; `401 Authentication required`; `403 Invalid CSRF token` or `Re-authentication required`; `404 Document not found`; `409` version/storage-path conflict; `429` upload rate limit; `503` signing or paragraph-index encryption unavailable.

Upload limits are configurable. The current `.env.example` sets `PREFLIGHT_MAX_FILE_SIZE_BYTES=50000000`, `PREFLIGHT_MAX_PAGES=1000`, `PREFLIGHT_MAX_WORKER_MEMORY_MB=512` and `PREFLIGHT_TIMEOUT_MS=30000`.

## `GET /`

Lists the authenticated user's documents, newest first.

`200 OK`:

```json
{
  "documents": [
    {
      "documentId": "0192f5b0-7c21-7abc-8def-0123456789ab",
      "ownerId": "0192f5b0-7c21-7abc-8def-0123456789ac",
      "displayName": "Sample Contract - Demo",
      "latestVersionNumber": 2,
      "latestVersionId": "0192f5b0-7c21-7abc-8def-0123456789af",
      "createdAt": "2026-12-04T00:00:00.000Z",
      "updatedAt": "2026-12-04T00:10:00.000Z"
    }
  ]
}
```

Errors: `401 Authentication required`.

## `GET /:documentId/versions`

Lists all versions for a document owned by the current user, newest version number first.

Example: `GET /api/v1/documents/{{documentId}}/versions`

`200 OK`:

```json
{
  "versions": [
    {
      "versionId": "0192f5b0-7c21-7abc-8def-0123456789af",
      "documentId": "0192f5b0-7c21-7abc-8def-0123456789ab",
      "versionNumber": 2,
      "ownerId": "0192f5b0-7c21-7abc-8def-0123456789ac",
      "mediaType": "application/pdf",
      "sizeBytes": 251000,
      "sha256": "<sha256-hex>",
      "profile": "vault-pdf-paragraph-v1",
      "profileDowngraded": false,
      "proofId": "0192f5b0-7c21-7abc-8def-0123456789b0",
      "storageAvailable": true,
      "createdAt": "2026-12-04T00:10:00.000Z"
    }
  ]
}
```

Errors: `400 Invalid document id`, `401 Authentication required`, `404 Document not found` (also used when the document belongs to another user).

## `GET /:documentId/versions/:versionId/download`

Downloads the original PDF bytes for a version owned by the current user. Requires a session; no CSRF header is needed for `GET`.

- `200 OK`: binary PDF response, with `Content-Type` set to the stored media type and an attachment filename of `<documentId>-v<versionNumber>.pdf`.
- `400`: invalid document/version UUID.
- `401`: authentication required.
- `404 Document version not found`: version missing or not owned by caller.
- `410 The original file is no longer available for download`: the signature/proof remains available, but original file storage is unavailable.

## `GET /:documentId/versions/:versionId/proof`

Public endpoint. Anyone with the identifiers can retrieve the proof for a version. No Vault session is required.

`200 OK`:

```json
{
  "manifest": {
    "schema": "vault-signature/v1",
    "profile": "vault-pdf-paragraph-v1",
    "documentId": "0192f5b0-7c21-7abc-8def-0123456789ab",
    "versionId": "0192f5b0-7c21-7abc-8def-0123456789ad",
    "file": { "sha256": "<sha256-hex>", "size": 246810, "mediaType": "application/pdf" },
    "key": { "keyId": "0192f5b0-7c21-7abc-8def-0123456789b1", "keyVersion": 1, "algorithm": "ed25519" }
  },
  "signature": "<base64-ed25519-signature>",
  "certificate": {
    "payload": {
      "schema": "vault-key-certificate/v1",
      "certificateId": "0192f5b0-7c21-7abc-8def-0123456789b2",
      "issuer": { "keyId": "platform-certification", "keyVersion": 1 },
      "userId": "0192f5b0-7c21-7abc-8def-0123456789ac",
      "keyId": "0192f5b0-7c21-7abc-8def-0123456789b1",
      "keyVersion": 1,
      "algorithm": "ed25519",
      "purpose": "document-signing",
      "publicKey": "<base64-raw-ed25519-public-key>",
      "createdAt": "2026-12-04T00:00:00.000Z"
    },
    "signature": "<base64-certificate-signature>"
  }
}
```

The example is abbreviated; the response contains the complete manifest and certificate objects. Errors: `400` invalid identifier, `404 Document version not found`, `404 Proof not found for this version`.

## `POST /:documentId/versions/:versionId/verify`

Public PDF verification endpoint. Submit a candidate PDF using multipart form-data with field `file`.

Example:

```http
POST /api/v1/documents/{{documentId}}/versions/{{versionId}}/verify
Content-Type: multipart/form-data
```

A failed integrity comparison is still a normal verification result (`200 OK`), not `400` or `422`.

Example result shape:

```json
{
  "byteEvidence": {
    "certificateValid": true,
    "signerBinding": true,
    "signatureValid": true,
    "keyStatus": "active",
    "indexTrusted": true,
    "byteIdentical": false,
    "sizeMatches": false,
    "originalSize": 246810,
    "candidateSize": 247020,
    "firstDifferingChunk": 0,
    "differingChunks": [
      {
        "index": 0,
        "original": { "from": 0, "to": 65536 },
        "candidate": { "from": 0, "to": 65536 }
      }
    ],
    "reasons": [],
    "localization": "Positional chunk comparison. Ranges after a size change may be shifted. Not page-level."
  },
  "paragraphEvidence": {
    "indexTrusted": true,
    "rootMatches": false,
    "pageCountMatches": true,
    "segmentCountMatches": true,
    "originalPageCount": 2,
    "candidatePageCount": 2,
    "originalSegmentCount": 8,
    "candidateSegmentCount": 8,
    "coordinateSpace": "pdf-user-space-bottom-left",
    "changes": [
      {
        "status": "modified",
        "segmentId": "p1-s2-<segment-id>",
        "page": 1,
        "original": {
          "segmentId": "p1-s2-<segment-id>",
          "page": 1,
          "ordinal": 1,
          "bounds": [72, 600, 520, 650],
          "lineBounds": [[72, 630, 520, 650], [72, 600, 400, 620]],
          "viewBox": [0, 0, 612, 792],
          "text": "Original paragraph text"
        },
        "current": {
          "segmentId": "p1-s2-<segment-id>",
          "page": 1,
          "ordinal": 1,
          "bounds": [72, 600, 520, 650],
          "lineBounds": [[72, 630, 520, 650], [72, 600, 400, 620]],
          "viewBox": [0, 0, 612, 792],
          "text": "Modified paragraph text"
        },
        "words": [
          { "status": "removed", "text": "Original" },
          { "status": "added", "text": "Modified" }
        ]
      }
    ],
    "reasons": []
  }
}
```

### Understanding verification fields

`byteEvidence` is always returned when the proof/version can be loaded. It reports independent facts; do not collapse them into one boolean:

- `certificateValid`: certificate signature validates against a configured pinned platform key.
- `signerBinding`: certificate identity/key fields bind to the signer and key in the manifest.
- `signatureValid`: manifest signature validates with the certified document-signing public key.
- `keyStatus`: online status of the signing key version (`active`, `retired`, `revoked` or `unknown`). A retired/revoked key does not by itself rewrite the historical signature result.
- `indexTrusted`: stored byte-segment index reconstructs the signed Merkle root.
- `byteIdentical`: candidate file bytes match the signed file hash/size.
- `differingChunks`: at most 100 positional chunk differences; these ranges are not page-level localization.

For `vault-pdf-paragraph-v1`, `paragraphEvidence` includes the authenticated stored paragraph index comparison. Change statuses are `added`, `removed`, `modified` and `moved`. Each `original` and/or `current` snapshot can include `segmentId`, `page`, `ordinal`, `bounds`, `lineBounds`, optional `viewBox` and (for the owner) `text`. `bounds` and each `lineBounds` entry are `[x1, y1, x2, y2]` rectangles in PDF user-space points with a bottom-left origin. The line rectangles are preferred for highlighting because they avoid filling whitespace between lines.

`words` contains `{ status, text }` parts with status `unchanged`, `added` or `removed` for owner-only word-level display. Unchanged paragraphs are omitted from `changes`.

**Privacy behavior:** public/anonymous verification remains available, and still returns the changed paragraph geometry. If the caller is not the document owner, the API omits paragraph `text` and `words` from the `original`/`current` snapshots. The owner receives the paragraph text and word-level diff.

`paragraphEvidenceUnavailableReason` may be returned while `byteEvidence` is still provided. Examples include candidate extraction failure, parser/toolchain-version mismatch, missing/decryption-failed original paragraph index or an index that does not match the signed page/segment counts. Legacy `vault-pdf-text-v1` proofs may return `textEvidence` instead. Strict-only proofs return only `byteEvidence`.

Errors: `400` missing file or invalid UUID, `404 Document version not found`, `404 Proof not found for this version`, `429 Too many verification requests. Try again later.`

## Suggested test cases

| Case | Upload/verify behavior |
|---|---|
| Valid text PDF | `201`; usually `vault-pdf-paragraph-v1`, `profileDowngraded: false` |
| Valid PDF with no extractable text on one or more pages | May be accepted as `vault-strict-v1`; `profileDowngraded: true` with `downgradeReason` |
| Encrypted PDF | Upload returns `422`, reason `encrypted` |
| XFA PDF | Upload returns `422`, reason `xfa-form` |
| PDF with JavaScript/Launch action | Upload returns `422`, reason `javascript-or-launch-action` |
| PDF containing an existing digital signature | Upload returns `422`, reason `existing-signature` |
| Non-PDF file | Upload returns `422`, reason `unsupported-media-type` |
| Verify the exact original PDF | `200`; `byteEvidence.byteIdentical: true` |
| Verify a changed PDF | `200`; `byteIdentical: false`; paragraph-level changes if stored index and parser are available |
| Verify as a non-owner | Geometry remains available; paragraph text and `words` are omitted |
| Download after original storage is unavailable | `410`; proof/verification data may still be available |

## Postman usage

The **Documents** collection folder includes create, add-version, list, versions, download, get proof, verify-original, verify-modified and a negative unsupported-file request. Successful uploads/reads populate `documentId` and `versionId` automatically. Select an actual local file for the `file` field before sending each multipart request. Run **Auth → Reauth** when required before upload/signing.

---

## Multi-Format Support, Embedded Verification & Lifecycle

Vault supports **PDF** (`application/pdf`), **Word** (`.docx`), **Excel** (`.xlsx`), and **PowerPoint** (`.pptx`):

- **`POST /api/v1/documents`** (Session + CSRF + fresh auth): Accepts `.pdf`, `.docx`, `.xlsx`, or `.pptx` (`orgId?`, `keyId?`, `labels?`, `documentId?`).
- **`GET /api/v1/documents/:documentId/versions/:versionId/download`** (Session): Returns the original file with the Vault proof embedded losslessly (PDF comment tail or OOXML ZIP EOCD comment) and matching `.pdf`/`.docx`/`.xlsx`/`.pptx` extension.
- **`POST /api/v1/documents/verify-embedded`** (Public): Verifies any proof-embedded PDF, DOCX, XLSX, or PPTX without needing `documentId`/`versionId`.
- **`GET /api/v1/documents/:documentId/versions/:versionId/verifications`** (Session): Lists verification audit events for a version.
- **`PATCH /api/v1/documents/:documentId`** (Session + CSRF): Updates document `displayName` or `labels`.
- **`DELETE /api/v1/documents/:documentId/versions/:versionId`** (Session + CSRF): Deletes a specific version.
- **`DELETE /api/v1/documents/:documentId`** (Session + CSRF): Deletes a document and all of its versions/proofs.
