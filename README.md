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
  <img src="https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white" alt="Redis" />
  <img src="https://img.shields.io/badge/OpenBao-181717?style=for-the-badge&logo=vault&logoColor=white" alt="OpenBao" />
  <img src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
  <img src="https://img.shields.io/badge/Kubernetes-326CE5?style=for-the-badge&logo=kubernetes&logoColor=white" alt="Kubernetes" />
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

## Environments & Cluster Architecture

Vault runs seamlessly both in a lightweight local workspace and on a production-grade **native `k3s` cluster**:

- **Local Development:** Spins up local **Redis**, **RedisInsight** (`:8082`), and TLS-enabled **OpenBao** (`:8200`) via [`backend/docker-compose.dev.yaml`](./backend/docker-compose.dev.yaml) (`pnpm dev:env:up` & `pnpm openbao:bootstrap`), paired with hot-reloading Express (`tsx watch` on `:3300`) and Vite (`:5173`) plus external **MongoDB Atlas** & **Supabase Storage**. See the [Backend Startup Guide](./docs/backend/STARTUP_GUIDE.md) and [Local Deployment Guide](./docs/LOCAL_DEPLOYMENT.md).
- **Native `k3s` Kubernetes & Observability:** Runs minimal multi-stage Alpine images (`node:24-alpine` + `qpdf`, `nginx:1.27-alpine`) imported directly into k3s containerd (`vault-frontend`, `vault-backend` `2–5` HPA + PDB), `NetworkPolicy`-isolated **Redis + Redis Exporter** and **OpenBao Raft TLS** (`1Gi` / `2Gi` PVCs), **Traefik** ingress (`vault.local` & `grafana.vault.local`), external **MongoDB Atlas**, and a full **Prometheus + Blackbox Exporter + Loki + Promtail + Grafana** stack (`k8s/monitoring/`). See the [k3s Deployment Guide](./docs/DEPLOYMENT_K3S.md).

<p align="center">
  <img src="./docs/assets/diagram-k3s-architecture.png" alt="Vault v1.0.0 Native k3s Cluster & Observability Architecture" width="100%" />
</p>

## Documentation (`v1.0.0`)

| Guide | Description |
|---|---|
| **[System Architecture](./docs/architecture/SYSTEM_ARCHITECTURE.md)** | Cryptographic trust chain, lossless embedded proofs, and 3-stage verification design |
| **[Core Engines & Pipelines](./docs/core/README.md)** | Deep dive into PDF, DOCX, XLSX & PPTX pipelines, verification phases, and result semantics |
| **[Backend Guide](./docs/backend/README.md)** | Backend stack, core engines, security middleware, and local/Docker setup |
| **[Backend Startup Guide](./docs/backend/STARTUP_GUIDE.md)** | Step-by-step local setup: Docker infra, OpenBao TLS/bootstrap, and health check |
| **[Frontend Guide](./docs/frontend/README.md)** | React/Vite architecture, multi-format visual diff viewers, and workspace UX |
| **[Testing Guide](./docs/TESTING_GUIDE.md)** | 4-tier Vitest, Zod, Playwright E2E, Mailpit OTP, and telemetry guide |
| **[Local / Bare-Metal Deployment Guide](./docs/LOCAL_DEPLOYMENT.md)** | Single-host production environment reference, reverse proxy, and OpenBao readiness |
| **[k3s Deployment Guide](./docs/DEPLOYMENT_K3S.md)** | Native k3s cluster setup: minimal Alpine builds, Atlas config, Prometheus/Loki/Grafana |
| **[Security Policy](./docs/SECURITY.md)** | Cryptographic guarantees, preflight sandboxing, and privacy model |
| **[HTTP API Reference](./docs/api/Vault.api.md)** | Complete REST endpoint docs + Postman collection & environment |
| **[Changelog](./CHANGELOG.md)** | Version `1.0.0` release notes |
