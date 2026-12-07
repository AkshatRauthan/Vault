# PowerPoint (`.pptx`) Pipeline (`core/pptx/`) — `v1.0.0`

## Pipeline Flow

<p align="center">
  <img src="../assets/diagram-pptx-pipeline.png" alt="PPTX Pipeline Flow" width="100%" />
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
      <td>Verifies the file is a valid PowerPoint ZIP archive containing <code>ppt/</code> presentation entries.</td>
      <td>Ensures only genuine PowerPoint decks enter the presentation pipeline.</td>
      <td>Rejects spoofed or non-PowerPoint files immediately.</td>
    </tr>
    <tr>
      <td><strong>2. Safety Pre-Flight</strong></td>
      <td>Rejects macro-enabled decks (<code>vbaProject.bin</code>), password-locked files, and malformed XML archives.</td>
      <td>Blocks embedded presentation macros and unsafe ZIP structures.</td>
      <td>Passes when clean; otherwise blocks upload and explains why.</td>
    </tr>
    <tr>
      <td><strong>3. Slide Extraction</strong></td>
      <td>Reads slides in exact presentation order and extracts text from all shapes and tables on each slide.</td>
      <td>Preserves slide numbering so changes are pinpointed to the exact slide.</td>
      <td>Records total slide count and text segment count.</td>
    </tr>
    <tr>
      <td><strong>4. Fingerprinting &amp; Signing</strong></td>
      <td>Hashes the exact <code>.pptx</code> bytes and slide text, then signs the manifest with your Ed25519 key.</td>
      <td>Detects both text edits and swapped slide images or graphics.</td>
      <td>Confirms signer authenticity and whether the deck is byte-identical or modified.</td>
    </tr>
    <tr>
      <td><strong>5. Lossless Embedded Proof</strong></td>
      <td>Stores the proof in the ZIP End-of-Central-Directory comment without touching any slide XML or media.</td>
      <td>PowerPoint opens the deck normally while carrying its own self-contained proof.</td>
      <td>Embedded verification restores the exact original <code>.pptx</code> bytes (<strong>100% identical</strong>).</td>
    </tr>
    <tr>
      <td><strong>6. Visual Slide Diff</strong></td>
      <td>Renders each slide's layout, tables, and embedded images, highlighting changed text directly on the slide.</td>
      <td>Reviewers jump straight to the altered slide and see the exact wording change in context.</td>
      <td><strong>Exact match</strong> if untouched; otherwise highlights the exact slide and changed text with word diffs.</td>
    </tr>
  </tbody>
</table>
