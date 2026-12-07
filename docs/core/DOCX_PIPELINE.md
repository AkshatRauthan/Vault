# Word (`.docx`) Pipeline (`core/docx/`) — `v1.0.0`

## Pipeline Flow

<p align="center">
  <img src="../assets/diagram-docx-pipeline.png" alt="DOCX Pipeline Flow" width="100%" />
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
      <td>Verifies the file is a valid Word ZIP archive containing <code>word/</code> entries.</td>
      <td>Prevents corrupted or misnamed files from being processed as Word documents.</td>
      <td>Rejects spoofed files immediately with a clear format error.</td>
    </tr>
    <tr>
      <td><strong>2. Safety Pre-Flight</strong></td>
      <td>Rejects macro-enabled files (<code>vbaProject.bin</code>), password-encrypted documents, and oversized XML archives.</td>
      <td>Protects users from malicious Word macros and malformed archives.</td>
      <td>Passes when clean; otherwise blocks the upload and states whether macros or encryption were detected.</td>
    </tr>
    <tr>
      <td><strong>3. Paragraph Extraction</strong></td>
      <td>Reads <code>word/document.xml</code> and extracts every paragraph in reading order while normalizing spacing.</td>
      <td>Avoids false alarms from harmless formatting or whitespace re-saves.</td>
      <td>Records the exact paragraph count inside the document.</td>
    </tr>
    <tr>
      <td><strong>4. Fingerprinting &amp; Signing</strong></td>
      <td>Hashes the exact <code>.docx</code> bytes and paragraph list, then signs the proof with your Ed25519 key.</td>
      <td>Detects both text edits and swapped embedded images or tables.</td>
      <td>Confirms signer identity and whether the document is byte-identical or modified.</td>
    </tr>
    <tr>
      <td><strong>5. Lossless Embedded Proof</strong></td>
      <td>Stores the compressed proof inside the ZIP End-of-Central-Directory comment without touching any internal files.</td>
      <td>Microsoft Word opens the file normally while carrying its full cryptographic proof inside.</td>
      <td>Embedded verification strips the comment and confirms the original <code>.docx</code> is <strong>100% intact</strong>.</td>
    </tr>
    <tr>
      <td><strong>6. Visual Diff Check</strong></td>
      <td>Renders the Word document with images and tables intact, highlighting changed paragraphs inline.</td>
      <td>Lets reviewers inspect word-level additions, edits, and deletions directly on the document.</td>
      <td><strong>Exact match</strong> if untouched; otherwise highlights every changed paragraph with word-by-word diffs.</td>
    </tr>
  </tbody>
</table>
