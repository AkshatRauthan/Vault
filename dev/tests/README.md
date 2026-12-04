# Vault PDF Test Suite

This folder contains a reproducible set of **25 PDF test cases** covering signing, preflight rejections, byte-level integrity, paragraph-level tamper localization, multi-column layouts, Unicode/whitespace normalization, Merkle tree boundaries, and anonymous verification.

## Files

- `generate-test-pdfs.mjs` — Generates all 25 test PDFs into `dev/tests/pdfs/` using `pdf-lib` and `qpdf`.
- `run-pdf-tests.mjs` — End-to-end API test runner that signs parent PDFs, tests preflight rejections, runs verification on every candidate against its parent, tests anonymous verification, and prints pinpointed diffs.

## Quick Start

```bash
# 1. Regenerate all 25 test PDFs (optional, already generated in dev/tests/pdfs/)
node dev/tests/generate-test-pdfs.mjs

# 2. Run the full API test suite against http://127.0.0.1:3300
node dev/tests/run-pdf-tests.mjs
```

> Override the target API URL with `VAULT_API_BASE=http://127.0.0.1:3300/api/v1 node dev/tests/run-pdf-tests.mjs`.

---

## Test Case Catalog

### Group A — Core Contract Suite (Parent: `01-contract-original.pdf`)

| # | File | Parent | Significance / What It Tests | Expected Result |
|---:|---|---|---|---|
| 01 | `01-contract-original.pdf` | *(Self — Parent)* | Clean 3-page Master Services Agreement. Tests `vault-pdf-paragraph-v1` signing and exact-match verification. | Sign `201`; Verify `byteIdentical: true`, `0` changes |
| 02 | `02-contract-modified-1-para.pdf` | `01-contract-original.pdf` | Modifies Section 3 on Page 2 (`$25,000` → `$45,000`, `30 days` → `15 days`). Tests single-paragraph `modified` detection and word-level diff. | `byteIdentical: false`, `1` modified paragraph on Page 2 |
| 03 | `03-contract-added-removed.pdf` | `01-contract-original.pdf` | Removes Section 2 on Page 1 and adds Section 9 on Page 3. Tests `removed` and `added` detection across pages. | `byteIdentical: false`, removed (Page 1) + added (Page 3) |
| 04 | `04-contract-moved-reflow.pdf` | `01-contract-original.pdf` | Moves Section 2 from Page 1 to the top of Page 2. Tests cross-page `moved` paragraph detection. | `byteIdentical: false`, `moved` paragraph (`Page 1 → Page 2`) |
| 05 | `05-contract-metadata-only.pdf` | `01-contract-original.pdf` | Changes only PDF `Title`/`Author` metadata. Tests that byte hash differs while canonical paragraph Merkle root still matches. | `byteIdentical: false`, `paragraphEvidence.rootMatches: true`, `0` changes |
| 23 | `23-single-file-2-edits.pdf` | `01-contract-original.pdf` | 2 surgical edits in one file: Page 1 (`"managed"` → `"dedicated"`) and Page 3 (`"Delaware"` → `"New York"`). | `byteIdentical: false`, `2` modified paragraphs (Pages 1 & 3) |
| 24 | `24-single-file-3-edits.pdf` | `01-contract-original.pdf` | 3 edits across all 3 pages: Page 1 (`4` → `15`), Page 2 (`25, 30` → `75, 45`), Page 3 (`thirty, 30` → `ninety, 90`). | `byteIdentical: false`, `3` modified paragraphs (Pages 1, 2, 3) |
| 25 | `25-single-file-mixed-3-changes.pdf` | `01-contract-original.pdf` | Mixed change types in one file: Page 1 `modified` (`24` → `36`), Page 2 Section 4 `removed`, Page 3 Section 9 `added`. | `byteIdentical: false`, mixed `modified` + `removed` + `added` changes |

---

### Group B — Preflight Rejections (No Parent — Rejected at Upload)

| # | File | Parent | Significance / What It Tests | Expected Result |
|---:|---|---|---|---|
| 06 | `06-reject-javascript.pdf` | — | Contains `/JavaScript` OpenAction dictionary. Tests prohibited active-content rejection. | `422` (`javascript-or-launch-action`) |
| 07 | `07-reject-signature.pdf` | — | Contains `/ByteRange` signature dictionary. Tests rejection of already-signed PDFs. | `422` (`existing-signature`) |
| 08 | `08-reject-xfa.pdf` | — | Contains `/XFA` AcroForm entry. Tests rejection of unsupported XFA forms. | `422` (`xfa-form`) |
| 09 | `09-reject-not-a-pdf.pdf` | — | Plain text file with `.pdf` extension. Tests magic-byte sniffing. | `422` (`unsupported-media-type`) |
| 10 | `10-reject-malformed.pdf` | — | Valid `%PDF-1.7` header with corrupted/truncated body. Tests `qpdf` structural check. | `422` (`malformed-or-unrecoverable`) |
| 22 | `22-reject-encrypted.pdf` | — | Password-encrypted PDF generated via `qpdf --encrypt`. Tests encrypted PDF rejection. | `422` (`encrypted`) |

---

### Group C — Multi-Page, Multi-Column & Edge-Case Suites

| # | File | Parent | Significance / What It Tests | Expected Result |
|---:|---|---|---|---|
| 11 | `11-multipage-6p-original.pdf` | *(Self — Parent)* | 6-page Enterprise Agreement baseline. | Sign `201`; Verify `byteIdentical: true` |
| 12 | `12-multipage-6p-multi-edits.pdf` | `11-multipage-6p-original.pdf` | Edits across Pages 1, 2, 3, 5, and 6 (modifications, removal, addition). Tests multi-page localization. | `byteIdentical: false`, changes pinpointed across Pages 1, 2, 3, 5, 6 |
| 13 | `13-two-column-original.pdf` | *(Self — Parent)* | 2-column Security Brief baseline (2 pages). | Sign `201`; Verify `byteIdentical: true` |
| 14 | `14-two-column-modified.pdf` | `13-two-column-original.pdf` | Modifies Page 1 right column and Page 2 left column. Tests column-aware paragraph bounding boxes. | `byteIdentical: false`, `2` modified paragraphs (Pages 1 & 2) |
| 15 | `15-three-column-original.pdf` | *(Self — Parent)* | 3-column landscape Spec Sheet baseline. | Sign `201`; Verify `byteIdentical: true` |
| 16 | `16-three-column-modified.pdf` | `15-three-column-original.pdf` | Modifies middle column and adds a block in the 3rd column. Tests 3-column segmentation & `added` detection. | `byteIdentical: false`, modified + added changes |
| 17 | `17-unicode-original.pdf` | *(Self — Parent)* | Accented/Unicode characters (`café`, `Zürich`, `€12,500`, `François Müller`, `naïve`) and extra spaces. | Sign `201`; Verify `byteIdentical: true` |
| 18 | `18-unicode-modified.pdf` | `17-unicode-original.pdf` | Modifies Unicode amount & phrasing (`€12,500` → `€19,800`, `assumption` → `condition`). Tests NFC canonicalization & diffing. | `byteIdentical: false`, `1` modified paragraph with Unicode word diff |
| 19 | `19-blank-vector-only.pdf` | *(Self — Parent)* | Vector-only PDF with zero extractable text. Tests handling of 0-segment PDFs. | Sign `201` (`vault-pdf-paragraph-v1`, `segmentCount: 0`); Verify `byteIdentical: true` |
| 20 | `20-single-paragraph-original.pdf` | *(Self — Parent)* | 1-paragraph PDF. Tests single-leaf Merkle tree boundary. | Sign `201`; Verify `byteIdentical: true` |
| 21 | `21-single-paragraph-modified.pdf` | `20-single-paragraph-original.pdf` | Modifies the single paragraph (`+ "modified"`). Tests single-leaf Merkle root mismatch & diff. | `byteIdentical: false`, `1` modified paragraph |
