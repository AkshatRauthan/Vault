# PDF Pipeline (`core/pdf/`) — `v1.0.0`

## Pipeline Flow

<p align="center">
  <img src="../assets/diagram-pdf-pipeline.png" alt="PDF Pipeline Flow" width="100%" />
</p>

## Phase-by-Phase Breakdown

<table>
  <thead>
    <tr>
      <th align="left">Phase</th>
      <th align="left">How It Works</th>
      <th align="left">Why It Matters</th>
      <th align="left">What the Result Tells You</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>1. File Check</strong></td>
      <td>Verifies the file starts with a genuine <code>%PDF-</code> header.</td>
      <td>Stops non-PDF files disguised with a <code>.pdf</code> extension immediately.</td>
      <td>If invalid, rejects the upload as an unsupported file type.</td>
    </tr>
    <tr>
      <td><strong>2. Safety Pre-Flight</strong></td>
      <td>Scans the PDF structure with <code>qpdf</code> for JavaScript, launch actions, XFA forms, existing signatures, or password locks.</td>
      <td>Prevents malicious scripts or locked PDFs from entering your workspace.</td>
      <td>Passes when clean; otherwise explains the exact block reason (e.g., <em>"Encrypted PDF"</em> or <em>"Contains JavaScript"</em>).</td>
    </tr>
    <tr>
      <td><strong>3. Layout Extraction</strong></td>
      <td>Reads each page in an isolated worker and records paragraph text along with exact X/Y positions.</td>
      <td>Lets Vault highlight changed paragraphs right on top of the PDF pages.</td>
      <td>Records total page count and paragraph count for comparison.</td>
    </tr>
    <tr>
      <td><strong>4. Fingerprinting &amp; Signing</strong></td>
      <td>Hashes the exact file bytes and extracted paragraphs, then signs the proof with your Ed25519 key.</td>
      <td>Creates an unforgeable seal linking the signer to both the raw file and its text.</td>
      <td>Confirms who signed it and whether the signing key is Active, Retired, or Revoked.</td>
    </tr>
    <tr>
      <td><strong>5. Lossless Embedded Proof</strong></td>
      <td>Appends the proof in a trailing PDF comment block without changing any PDF page or object.</td>
      <td>Anyone can verify the downloaded PDF directly without needing a Document ID.</td>
      <td>When verified, strips the proof tail and confirms the original PDF bytes are <strong>100% untouched</strong>.</td>
    </tr>
    <tr>
      <td><strong>6. Visual Diff Check</strong></td>
      <td>Compares the candidate PDF against the signed original byte-by-byte and paragraph-by-paragraph.</td>
      <td>You don't just get a pass/fail — you see exactly what changed and where.</td>
      <td><strong>Exact match</strong> if unchanged; <strong>Modified</strong> with highlighted Added, Edited, Removed, or Moved paragraphs on each page.</td>
    </tr>
  </tbody>
</table>
