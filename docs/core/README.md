# Vault Core Engines & Document Pipelines (`v1.0.0`)

`backend/core/` contains the framework-agnostic cryptographic, preflight, segmentation, and verification engines of Vault. It has zero dependency on Express, MongoDB, or HTTP transport.

## Core Modules

<table>
  <thead>
    <tr>
      <th align="left">Module</th>
      <th align="left">What It Does</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>core/crypto/</code></td>
      <td>Ed25519 signature verification, canonical JSON formatting, and 64 KiB Merkle hashing</td>
    </tr>
    <tr>
      <td><code>core/sign/</code></td>
      <td>Builds signed proof manifests, checks key certificates, and runs the verification pipeline</td>
    </tr>
    <tr>
      <td><code>core/documents/</code></td>
      <td>Detects the uploaded file type and routes it to the matching format handler</td>
    </tr>
    <tr>
      <td><code>core/ooxml/</code></td>
      <td>Shared ZIP safety checks (macros, passwords, zip-bombs) and lossless embedded proofs for Office files</td>
    </tr>
    <tr>
      <td><code>core/pdf/</code></td>
      <td>PDF safety checks, page/paragraph extraction, and comment-tail embedded proofs</td>
    </tr>
    <tr>
      <td><code>core/docx/</code></td>
      <td>Word (<code>.docx</code>) safety checks and paragraph extraction</td>
    </tr>
    <tr>
      <td><code>core/xlsx/</code></td>
      <td>Excel (<code>.xlsx</code>) safety checks, sheet/row/formula extraction</td>
    </tr>
    <tr>
      <td><code>core/pptx/</code></td>
      <td>PowerPoint (<code>.pptx</code>) safety checks and slide text extraction</td>
    </tr>
  </tbody>
</table>

## End-to-End Signing & Verification Flow

<p align="center">
  <img src="../assets/diagram-core-e2e.png" alt="Core Engine End-to-End Flow" width="100%" />
</p>

## Format-Specific Pipelines

<ul>
  <li><strong><a href="./PDF_PIPELINE.md">PDF Pipeline (<code>core/pdf/</code>)</a></strong> — Safety checks, page/paragraph bounding boxes, and PDF comment-tail proof.</li>
  <li><strong><a href="./DOCX_PIPELINE.md">Word <code>.docx</code> Pipeline (<code>core/docx/</code>)</a></strong> — Office safety checks, paragraph extraction, and ZIP comment proof.</li>
  <li><strong><a href="./XLSX_PIPELINE.md">Excel <code>.xlsx</code> Pipeline (<code>core/xlsx/</code>)</a></strong> — Multi-sheet row &amp; formula extraction and ZIP comment proof.</li>
  <li><strong><a href="./PPTX_PIPELINE.md">PowerPoint <code>.pptx</code> Pipeline (<code>core/pptx/</code>)</a></strong> — Slide-ordered text &amp; table extraction and ZIP comment proof.</li>
</ul>

## Verification Stages — Why They Matter & What Results Mean

<p align="center">
  <img src="../assets/diagram-verification-stages.png" alt="4-Stage Verification Pipeline" width="100%" />
</p>

<table>
  <thead>
    <tr>
      <th align="left">Stage</th>
      <th align="left">Why It Matters</th>
      <th align="left">What the Result Tells You</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Stage 0 — Pre-Flight</strong></td>
      <td>Stops corrupted files, hidden scripts, macros, and password locks before they are processed.</td>
      <td>If accepted, the file is safe and readable. If rejected, Vault explains why (e.g., <em>"Contains macros"</em> or <em>"Password-protected"</em>).</td>
    </tr>
    <tr>
      <td><strong>Stage 1 — Authenticity</strong></td>
      <td>Proves the document actually came from the claimed signer and any team co-signers.</td>
      <td>Tells you if the signature is genuine, who signed it, and whether their key is still <strong>Active</strong>, <strong>Retired</strong> (older rotated key), or <strong>Revoked</strong>.</td>
    </tr>
    <tr>
      <td><strong>Stage 2 — Byte Integrity</strong></td>
      <td>Catches even a 1-bit edit — including swapped images, charts, or hidden metadata.</td>
      <td>If the byte hash matches, the file is <strong>100% identical</strong> to the signed original. If it differs, Vault flags it as <strong>Modified</strong> and pinpoints which regions of the file changed.</td>
    </tr>
    <tr>
      <td><strong>Stage 3 — Content Diff</strong></td>
      <td>Separates harmless file re-saves from real edits to your words, numbers, or slides.</td>
      <td>Shows if only metadata changed (<em>0 content edits</em>) or highlights every <strong>Added</strong>, <strong>Modified</strong>, <strong>Removed</strong>, and <strong>Moved</strong> section. Public checks show where changes happened while keeping original text private.</td>
    </tr>
  </tbody>
</table>
