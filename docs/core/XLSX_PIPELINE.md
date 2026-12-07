# Excel (`.xlsx`) Pipeline (`core/xlsx/`) — `v1.0.0`

## Pipeline Flow

<p align="center">
  <img src="../assets/diagram-xlsx-pipeline.png" alt="XLSX Pipeline Flow" width="100%" />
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
      <td>Verifies the file is a valid Excel ZIP archive containing <code>xl/</code> workbook entries.</td>
      <td>Ensures only genuine Excel spreadsheets enter the spreadsheet pipeline.</td>
      <td>Rejects spoofed or non-Excel files immediately.</td>
    </tr>
    <tr>
      <td><strong>2. Safety Pre-Flight</strong></td>
      <td>Rejects macro-enabled workbooks (<code>vbaProject.bin</code>), password-locked files, and XML zip-bombs.</td>
      <td>Blocks dangerous Excel macros and malformed spreadsheet payloads.</td>
      <td>Passes when safe; otherwise blocks upload with a clear macro or encryption reason.</td>
    </tr>
    <tr>
      <td><strong>3. Sheet &amp; Formula Extraction</strong></td>
      <td>Reads every worksheet in order, resolving shared text, cell coordinates (e.g. <code>B2</code>), values, and formulas (e.g. <code>=SUM(...)</code>).</td>
      <td>Catches sneaky changes to formulas even when the displayed number looks similar.</td>
      <td>Records total sheet count and populated row count across the workbook.</td>
    </tr>
    <tr>
      <td><strong>4. Fingerprinting &amp; Signing</strong></td>
      <td>Hashes the exact <code>.xlsx</code> bytes and sheet rows, then signs the manifest with your Ed25519 key.</td>
      <td>Detects any altered cell, formula, sheet name, or embedded chart image.</td>
      <td>Confirms signer authenticity and whether the workbook is byte-identical or modified.</td>
    </tr>
    <tr>
      <td><strong>5. Lossless Embedded Proof</strong></td>
      <td>Stores the proof in the ZIP End-of-Central-Directory comment without altering any worksheet XML.</td>
      <td>Excel opens the file cleanly while the workbook carries its own offline verification proof.</td>
      <td>Embedded verification restores the exact original <code>.xlsx</code> bytes (<strong>100% identical</strong>).</td>
    </tr>
    <tr>
      <td><strong>6. Visual Grid Diff</strong></td>
      <td>Renders all sheet tabs, formulas, and embedded charts, highlighting changed rows on the exact sheet.</td>
      <td>Reviewers jump straight to the altered sheet tab and row instead of hunting through thousands of cells.</td>
      <td><strong>Exact match</strong> if untouched; otherwise highlights the modified sheet tab and exact row/formula diff.</td>
    </tr>
  </tbody>
</table>
