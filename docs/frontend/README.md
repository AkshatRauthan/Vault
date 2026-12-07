# Vault Frontend Engineering Guide (`v1.0.0`)

The Vault frontend is a **React 18 + TypeScript + Vite 8** single-page application providing document signing, multi-format visual diff inspection, organisation workspaces, co-signing workflows, and user security/profile management.

---

## 1. Technology Stack

- **Core**: React `18.3`, TypeScript `5.9`, Vite `8.4`, React Router `6.30`
- **Document & Diff Rendering**:
  - `pdfjs-dist` (`PdfEvidenceViewer.tsx`) — Canvas rendering + X/Y bounding-box diff overlays
  - `docx-preview` (`DocxEvidenceViewer.tsx`) — Native DOM Word rendering (preserving images, tables, headers/footers) + inline paragraph diff highlights
  - `jszip` + browser `DOMParser` (`XlsxEvidenceViewer.tsx`, `PptxEvidenceViewer.tsx`) — Client-side workbook grid/formula/media rendering and slide canvas/shape/table/media rendering
- **UI & Avatars**: `lucide-react`, `@dicebear/core` + `@dicebear/collection`, custom CSS design system (`styles/global.css`)

---

## 2. Directory Layout (`frontend/src/`)

```text
frontend/src/
├── App.tsx                     # Public & authenticated routes
├── main.tsx                    # Root mount & providers
├── auth/                       # AuthContext (session state, login, register, TOTP, logout)
├── workspace/                  # Personal vs Organisation workspace switcher context
├── theme/                      # Light / Dark / System theme provider
├── lib/
│   ├── api.ts                  # Typed fetch client (CSRF sync, blob downloads, MIME helpers)
│   └── format.ts               # Byte, date, ID, and title formatting utilities
├── components/
│   ├── PdfEvidenceViewer.tsx   # PDF canvas + bounding-box diff overlays + legend
│   ├── DocxEvidenceViewer.tsx  # DOCX DOM renderer + word-diff popovers
│   ├── XlsxEvidenceViewer.tsx  # XLSX multi-sheet grid + formula badges + embedded images + row diffs
│   ├── PptxEvidenceViewer.tsx  # PPTX slide stage + shapes + tables + embedded images + text diffs
│   ├── AvatarStudioModal.tsx   # DiceBear character studio + custom image upload
│   ├── CommandPalette.tsx      # Keyboard navigation (Cmd/Ctrl+K)
│   ├── Layouts.tsx             # Public & App shells, headers, footers, mobile drawer
│   ├── useFreshAuth.tsx        # 15-minute password re-authentication modal hook
│   └── UI.tsx                  # Shared primitives (Button, Field, Notice, Status, Avatar)
└── pages/
    ├── PublicPages.tsx         # Landing page, Login, Register, Embedded/Lookup Verify, Public Proof
    ├── VerificationPages.tsx   # 5-stage Verification Report + Unified/Side-by-Side Diff Workspace
    ├── WorkspacePages.tsx      # Dashboard, Documents, Upload/Sign, Document/Version Detail, Keys, Profile, Sessions
    ├── OrganisationPages.tsx   # Org creation, invites, member roles, activity feed, org settings
    ├── CosignPages.tsx         # Co-sign inbox, sign & decline actions
    └── LegalPages.tsx          # Privacy, Terms, Security/Architecture, Contact
```

---

## 3. Multi-Format Visual Diff Workspace

In `VerificationPages.tsx` (`VerifyResultsPage`) and `WorkspacePages.tsx` (`VersionDetailPage`):
- **Automatic Format Routing**: Inspects `result.mediaType` (or file extension) to mount `PdfEvidenceViewer`, `DocxEvidenceViewer`, `XlsxEvidenceViewer`, or `PptxEvidenceViewer`.
- **Unified & Side-by-Side Comparison**: Authorized owners/org members fetch the signed original via `api.documents.download(...)` (`response.blob()`) and compare it side-by-side against the candidate file with **synced page/sheet/slide navigation, zoom, and scroll**, plus `First / Next / Last change` jump controls.
- **Zero-Account Privacy**: Public verifiers see highlight locations and change counts without ever receiving decrypted original text.

---

## 4. Local Development & Build

```bash
cd frontend

# Install dependencies
pnpm install

# Start Vite dev server (http://localhost:5173)
pnpm dev

# Strict typecheck + production bundle (dist/)
pnpm build

# Preview production bundle
pnpm preview
```
