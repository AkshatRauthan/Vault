<div align="center">
  <h1>Vault</h1>
  <strong>Document integrity, made inspectable.</strong>
  <br />
  Cryptographic signing, team co-signing, and visual tamper detection for PDF, Word, Excel, and PowerPoint.
</div>
<br />

<div align="center">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React" />
  <img src="https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white" alt="Redis" />
  <img src="https://img.shields.io/badge/OpenBao-181717?style=for-the-badge&logo=vault&logoColor=white" alt="OpenBao" />
  <img src="https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest" />
  <img src="https://img.shields.io/badge/Playwright-2EAD33?style=for-the-badge&logo=playwright&logoColor=white" alt="Playwright" />
  <br />
  <img src="https://img.shields.io/badge/Version-1.0.0-2EA44F?style=for-the-badge" alt="Version 1.0.0" />
  <img src="https://img.shields.io/badge/Formats-PDF_%7C_DOCX_%7C_XLSX_%7C_PPTX-6366F1?style=for-the-badge" alt="Supported Formats" />
  <img src="https://img.shields.io/badge/Status-Production_Ready-0EA5E9?style=for-the-badge" alt="Production Ready" />
</div>

## Product Showcase

<p align="center">
  <img src="./docs/assets/showcase-hero.png" alt="Vault Hero Showcase" width="100%" />
</p>

<br />

<p align="center">
  <img src="./docs/assets/showcase-visual-diff.png" alt="Vault Visual Tamper Localization" width="100%" />
</p>

<br />

<p align="center">
  <img src="./docs/assets/showcase-workspace.png" alt="Vault Workspace and Co-Signing" width="100%" />
</p>

## The Problem

Important documents — contracts, financial spreadsheets, board decks, and compliance reports — are constantly shared, forwarded, and reviewed across organisations. Once a file leaves your workspace:

- **Silent tampering is hard to spot:** A single changed figure in a spreadsheet, a tweaked clause in a contract, or an altered slide can go unnoticed.
- **Pass/fail hashes aren't enough:** Knowing *that* a file changed doesn't tell you **what** changed or **where** it happened.
- **Traditional signing alters your file:** Many tools wrap or re-save documents, changing the original bytes and breaking downstream workflows.
- **Privacy vs. verifiability:** Sharing a document for public verification often exposes sensitive original text to anyone inspecting it.

## Our Solution

**Vault** gives every document a tamper-evident cryptographic seal **without modifying a single byte of your original file**.

When someone verifies a copy against Vault — or drops a self-contained proof-embedded file into the public checker — Vault confirms **who signed it**, checks **byte-for-byte integrity**, and **visually highlights every added, modified, removed, or moved section** directly on the document, spreadsheet, or slide.

<p align="center">
  <img src="./docs/assets/diagram-workflow.png" alt="Vault 3-Step Workflow" width="100%" />
</p>

## Key Features

- **Multi-Format Support (`PDF`, `DOCX`, `XLSX`, `PPTX`):** Sign, preview, download, and visually diff PDFs, Word documents, multi-sheet Excel workbooks (with formulas and embedded charts), and PowerPoint presentations (preserving shapes, tables, and graphics).
- **Visual Tamper Localization:** Inspect changes in unified or side-by-side views with synced scrolling, zoom, word-level diffs, and jump-to-change navigation.
- **Self-Contained Embedded Proofs:** Download signed files with their proof embedded losslessly inside the file itself — anyone can verify them without needing a Document ID.
- **Public Verification with Privacy:** Anyone can verify a document without creating an account. Public checks confirm signature validity and highlight *where* changes occurred, while original text remains encrypted and visible only to authorized owners.
- **Organisations & Multi-Party Co-Signing:** Create team workspaces, manage roles and invites, upload shared documents, and collect personal signatures from multiple teammates on any version.
- **Append-Only Version History & Audit Logs:** Track every version of a document, inspect verification activity logs, and manage signing key rotation or revocation cleanly.
- **Built-in File Safety:** Automatically blocks password-protected files, macro-enabled Office files, and active PDF scripts before signing.

## Documentation (`v1.0.0`)

| Guide | Description |
|---|---|
| **[System Architecture](./docs/architecture/SYSTEM_ARCHITECTURE.md)** | Cryptographic trust chain, lossless embedded proofs, and 3-stage verification design |
| **[Core Engines & Pipelines](./docs/core/README.md)** | Deep dive into PDF, DOCX, XLSX & PPTX pipelines, verification phases, and result semantics |
| **[Backend Guide](./docs/backend/README.md)** | Backend stack, core engines, security middleware, and local/Docker setup |
| **[Backend Startup Guide](./docs/backend/STARTUP_GUIDE.md)** | Step-by-step local setup: Docker infra, OpenBao TLS/bootstrap, and health check |
| **[Frontend Guide](./docs/frontend/README.md)** | React/Vite architecture, multi-format visual diff viewers, and workspace UX |
| **[Testing Guide](./docs/TESTING_GUIDE.md)** | 4-tier Vitest, Zod, Playwright E2E, Mailpit OTP, and telemetry guide |
| **[Deployment Guide](./docs/DEPLOYMENT.md)** | Production environment reference, reverse proxy, and OpenBao readiness |
| **[Security Policy](./docs/SECURITY.md)** | Cryptographic guarantees, preflight sandboxing, and privacy model |
| **[HTTP API Reference](./docs/api/Vault.api.md)** | Complete REST endpoint docs + Postman collection & environment |
| **[Changelog](./CHANGELOG.md)** | Version `1.0.0` release notes |
