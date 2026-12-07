import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  FileCheck2,
  FilePlus2,
  FileText,
  KeyRound,
  Link2,
  LogOut,
  Pencil,
  PenTool,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Wifi,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { api, DOCX_MEDIA_TYPE, isSupportedDocumentFile, PPTX_MEDIA_TYPE, SUPPORTED_DOCUMENT_ACCEPT, XLSX_MEDIA_TYPE, type ActiveSession, type DocumentVersion, type KeyVersion, type OrgMember, type ProofBundle, type SignatureRequest, type VaultDocument, type VerificationEvent } from '../lib/api';
import { browserLabel, errorMessage, formatBytes, formatDate, shortId, titleCase } from '../lib/format';
import { Avatar, Button, CopyButton, EmptyState, Field, LabelChipInput, Modal, Notice, PageHeading, Select, Spinner, Status } from '../components/UI';
import { SettingsSubNav } from '../components/Layouts';
import { AvatarStudioModal } from '../components/AvatarStudioModal';
import { ThemeSegmentedControl } from '../components/ThemeToggle';
import { PdfEvidenceViewer } from '../components/PdfEvidenceViewer';
import { DocxEvidenceViewer } from '../components/DocxEvidenceViewer';
import { XlsxEvidenceViewer } from '../components/XlsxEvidenceViewer';
import { PptxEvidenceViewer } from '../components/PptxEvidenceViewer';
import { useFreshAuth } from '../components/useFreshAuth';
import { useToast } from '../components/ToastContext';

function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    setBusy(true);
    setError('');
    loader()
      .then((result) => {
        if (live) setData(result);
      })
      .catch((cause) => {
        if (live) setError(errorMessage(cause));
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reload]);

  return { data, busy, error, reload: () => setReload((v) => v + 1), setData };
}

function keyDisplayName(key: Pick<KeyVersion, 'name' | 'keyId' | 'keyVersion'>): string {
  const custom = key.name?.trim();
  if (custom) return custom;
  return `Key ${key.keyId.slice(0, 8)}`;
}

export function DashboardPage() {
  const { user } = useAuth();
  const { activeOrgId, activeOrg } = useWorkspace();
  const docs = useLoad(() => api.documents.list(activeOrgId || undefined), [activeOrgId]);
  const keysState = useLoad(() => api.keys.mine(activeOrgId || undefined), [activeOrgId]);
  const cosignState = useLoad(() => api.cosign.inbox(), []);
  const health = useLoad<any>(() => api.health(), []);

  const documents = docs.data?.documents || [];
  const latest = useMemo(
    () => [...documents].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)).slice(0, 6),
    [documents],
  );
  const activeKeys = (keysState.data?.keys || []).filter((k) => k.status === 'active');
  const activeKey = activeKeys[0];
  const pendingRequests = useMemo(
    () => (cosignState.data?.requests || []).filter((r) => r.status === 'pending'),
    [cosignState.data],
  );
  const allUp = health.data?.status === 'ok';
  const greeting = new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening';

  return (
    <>
      <section className="workspace-hero-card" aria-label="Workspace identity">
        <div className="workspace-hero-left">
          <Avatar
            name={activeOrg ? activeOrg.name : user?.name || 'Vault'}
            src={activeOrg ? activeOrg.logoUrl : user?.avatarUrl}
            size={52}
          />
          <div className="workspace-hero-copy">
            <div className="workspace-hero-badges">
              <span className="eyebrow">
                {activeOrg ? `ORGANISATION · ${activeOrg.role.toUpperCase()}` : 'PERSONAL WORKSPACE'}
              </span>
              {user?.isVerified ? (
                <Status state="ok">Email verified</Status>
              ) : (
                <Link to="/app/settings/profile" className="status-action-pill">
                  <AlertCircle size={13} /> Verify email
                </Link>
              )}
            </div>
            <h1>
              Good {greeting}, {user?.name?.split(' ')[0] || 'there'}.
            </h1>
            <p>
              {activeOrg
                ? `Managing shared PDFs, co-signatures, and Ed25519 keys for ${activeOrg.name}.`
                : 'Your signed documents, cryptographic proofs, and co-signing activity in one place.'}
            </p>
          </div>
        </div>
        <div className="workspace-hero-actions">
          <Link className="button button-secondary" to="/verify">
            <ShieldCheck size={16} /> Verify PDF
          </Link>
          <Link className="button button-primary" to="/app/documents/new">
            <Plus size={16} /> Sign a PDF
          </Link>
        </div>
      </section>

      {docs.error ? (
        <Notice kind="error">
          {docs.error}{' '}
          <button type="button" className="inline-action" onClick={docs.reload}>
            Retry
          </button>
        </Notice>
      ) : null}

      <section className="dashboard-stats" aria-label="Workspace overview">
        <article className="stat-card">
          <div className="stat-card-top">
            <span>Signed documents</span>
            <FileText size={16} />
          </div>
          <div className="stat-card-value">{docs.busy || docs.error ? '—' : documents.length}</div>
          <div className="stat-card-sub">
            {docs.error ? (
              'Could not load count'
            ) : (
              <>
                {documents.length === 1 ? '1 record in library' : `${documents.length} records in library`} ·{' '}
                <Link className="inline-action" to="/app/documents">
                  View all
                </Link>
              </>
            )}
          </div>
        </article>

        <article className={`stat-card ${pendingRequests.length > 0 ? 'stat-card-attention' : ''}`}>
          <div className="stat-card-top">
            <span>Pending co-signatures</span>
            <PenTool size={16} />
          </div>
          <div className="stat-card-value">{cosignState.busy ? '—' : pendingRequests.length}</div>
          <div className="stat-card-sub">
            {cosignState.busy ? (
              'Checking inbox…'
            ) : pendingRequests.length > 0 ? (
              <>
                Awaiting your signature ·{' '}
                <Link className="inline-action" to="/app/requests">
                  Review queue
                </Link>
              </>
            ) : (
              <>
                All caught up ·{' '}
                <Link className="inline-action" to="/app/requests">
                  Open inbox
                </Link>
              </>
            )}
          </div>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span>{activeKeys.length > 1 ? 'Signing keys' : 'Active signing key'}</span>
            <KeyRound size={16} />
          </div>
          <div className="stat-card-value" style={{ fontSize: activeKeys.length === 1 ? '1.25rem' : undefined }}>
            {keysState.busy
              ? '—'
              : activeKeys.length > 1
                ? `${activeKeys.length} active`
                : activeKey
                  ? keyDisplayName(activeKey)
                  : 'None'}
          </div>
          <div className="stat-card-sub">
            {keysState.busy ? (
              'Checking key status…'
            ) : activeKeys.length > 0 ? (
              <>
                Ed25519 ready ·{' '}
                <Link className="inline-action" to="/app/settings/keys">
                  Manage keys
                </Link>
              </>
            ) : (
              <>
                Auto-issued on upload ·{' '}
                <Link className="inline-action" to="/app/settings/keys">
                  Create key
                </Link>
              </>
            )}
          </div>
        </article>
      </section>

      <div className="dashboard-main-grid">
        <section className="dashboard-section">
          <div className="section-title-row">
            <div>
              <div className="eyebrow">RECENT RECORDS</div>
              <h2>Latest documents</h2>
            </div>
            <Link className="text-link" to="/app/documents">
              All documents <ArrowRight size={15} />
            </Link>
          </div>
          {docs.busy ? (
            <Spinner label="Loading documents" />
          ) : docs.error ? null : latest.length ? (
            <div className="document-list">
              {latest.map((document) => (
                <DocumentRow key={document.documentId} document={document} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="Your vault is ready"
              description="The first signed document becomes the start of your immutable document history."
              icon={<FileText size={22} />}
              action={
                <Link className="button button-primary" to="/app/documents/new">
                  <Plus size={16} /> Sign your first PDF
                </Link>
              }
            />
          )}
        </section>

        <aside className="dashboard-rail" aria-label="Workspace shortcuts">
          <section className="rail-card">
            <div className="rail-card-head">
              <div>
                <div className="eyebrow">CO-SIGN QUEUE</div>
                <h3>Needs your signature</h3>
              </div>
              <Link className="inline-action" to="/app/requests">
                Inbox
              </Link>
            </div>
            {cosignState.busy ? (
              <Spinner label="Loading requests" />
            ) : pendingRequests.length ? (
              <div className="rail-queue-list">
                {pendingRequests.slice(0, 3).map((req) => (
                  <Link
                    key={req.requestId}
                    to={`/app/documents/${req.documentId}/versions/${req.versionId}`}
                    className="rail-queue-item"
                  >
                    <div>
                      <strong>{req.documentName || 'Organisation document'}</strong>
                      <span>From {req.requestedByName}</span>
                    </div>
                    <ArrowRight size={15} />
                  </Link>
                ))}
              </div>
            ) : (
              <p className="rail-empty-copy">No pending co-sign requests right now.</p>
            )}
          </section>

          <Link to="/verify" className="quick-action-link">
            <FileCheck2 size={20} />
            <span>
              <strong>Verify any PDF</strong>
              <small>Check an embedded proof or compare against a stored version.</small>
            </span>
            <ArrowUpRight size={17} />
          </Link>

          <div className="service-status-bar">
            <span className="health-dot" data-state={health.busy ? 'checking' : allUp ? 'ok' : 'degraded'} />
            <span>
              {health.busy
                ? 'Checking API status…'
                : allUp
                  ? 'All cryptographic & storage services healthy'
                  : 'Service status degraded'}
            </span>
          </div>
        </aside>
      </div>
    </>
  );
}

function DocumentRow({ document, onDelete }: { document: VaultDocument; onDelete?: (doc: VaultDocument) => void }) {
  return (
    <div className="document-row">
      <Link to={`/app/documents/${document.documentId}`} className="document-row-link">
        <div className="document-row-icon">
          <FileText size={19} />
        </div>
        <div className="document-row-main">
          <strong>{document.displayName}</strong>
          <span>Updated {formatDate(document.updatedAt)}</span>
        </div>
        <div className="document-row-version">
          <span>Latest</span>
          <strong>v{document.latestVersionNumber}</strong>
        </div>
      </Link>
      <div className="document-row-actions">
        <CopyButton
          value={`${window.location.origin}/verify/${document.documentId}/${document.latestVersionId}`}
          label="Copy verification link"
          toastMessage="Verification link copied"
        />
        <Link
          to={`/proof/${document.documentId}/${document.latestVersionId}`}
          className="button button-quiet button-small"
          title="View public proof record"
        >
          Proof
        </Link>
        <Link
          to={`/verify/${document.documentId}/${document.latestVersionId}`}
          className="button button-quiet button-small"
          title="Check a PDF against latest version"
        >
          Verify
        </Link>
        <Link
          to={`/app/documents/new?documentId=${document.documentId}`}
          className="button button-secondary button-small"
          title="Upload a new version"
        >
          <Plus size={14} /> New version
        </Link>
        {onDelete ? (
          <button
            type="button"
            className="icon-button"
            onClick={() => onDelete(document)}
            aria-label={`Delete ${document.displayName}`}
            title="Delete document and all versions"
          >
            <Trash2 size={15} />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function DocumentsPage() {
  const { activeOrgId } = useWorkspace();
  const { data, busy, error, reload } = useLoad(() => api.documents.list(activeOrgId || undefined), [activeOrgId]);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'updated_desc' | 'updated_asc' | 'name_asc' | 'versions_desc'>('updated_desc');
  const [expandedDocIds, setExpandedDocIds] = useState<Record<string, boolean>>({});
  const [versionsByDoc, setVersionsByDoc] = useState<Record<string, DocumentVersion[]>>({});
  const [loadingDocIds, setLoadingDocIds] = useState<Record<string, boolean>>({});
  const [docErrors, setDocErrors] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<VaultDocument | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const fresh = useFreshAuth();
  const { notify } = useToast();

  async function toggleDocument(documentId: string) {
    const nextOpen = !expandedDocIds[documentId];
    setExpandedDocIds((prev) => ({ ...prev, [documentId]: nextOpen }));
    if (nextOpen && !versionsByDoc[documentId] && !loadingDocIds[documentId]) {
      setLoadingDocIds((prev) => ({ ...prev, [documentId]: true }));
      setDocErrors((prev) => ({ ...prev, [documentId]: '' }));
      try {
        const res = await api.documents.versions(documentId);
        const sorted = [...(res.versions || [])].sort((a, b) => b.versionNumber - a.versionNumber);
        setVersionsByDoc((prev) => ({ ...prev, [documentId]: sorted }));
      } catch (cause) {
        setDocErrors((prev) => ({ ...prev, [documentId]: errorMessage(cause, 'Could not load versions.') }));
      } finally {
        setLoadingDocIds((prev) => ({ ...prev, [documentId]: false }));
      }
    }
  }

  async function confirmDeleteDocument() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await fresh.run(async () => {
        await api.documents.deleteDocument(deleteTarget.documentId);
      });
      notify('Document and all versions deleted', 'success');
      setDeleteTarget(null);
      reload();
    } catch (cause) {
      setDeleteError(errorMessage(cause, 'Could not delete document.'));
    } finally {
      setDeleteBusy(false);
    }
  }

  const documents = data?.documents || [];
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = documents.filter(
      (doc) => doc.displayName.toLowerCase().includes(q) || doc.documentId.toLowerCase().includes(q),
    );
    return [...list].sort((a, b) => {
      if (sortBy === 'updated_asc') return +new Date(a.updatedAt) - +new Date(b.updatedAt);
      if (sortBy === 'name_asc') return a.displayName.localeCompare(b.displayName);
      if (sortBy === 'versions_desc') return b.latestVersionNumber - a.latestVersionNumber;
      return +new Date(b.updatedAt) - +new Date(a.updatedAt);
    });
  }, [documents, query, sortBy]);

  return (
    <>
      <PageHeading
        eyebrow="DOCUMENT LIBRARY"
        title="Documents"
        description="Every PDF you sign, with its proof and version history."
        action={
          <Link className="button button-primary" to="/app/documents/new">
            <Plus size={16} /> Upload PDF
          </Link>
        }
      />
      <div className="list-toolbar">
        <div className="search-field">
          <input
            aria-label="Search documents"
            placeholder="Search by document name or ID"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="toolbar-right">
          <div style={{ minWidth: '11rem' }}>
            <Select
              size="small"
              align="right"
              ariaLabel="Sort documents"
              value={sortBy}
              onChange={(val) => setSortBy(val as typeof sortBy)}
              options={[
                { value: 'updated_desc', label: 'Recently updated' },
                { value: 'updated_asc', label: 'Oldest updated' },
                { value: 'name_asc', label: 'Name (A–Z)' },
                { value: 'versions_desc', label: 'Most versions' },
              ]}
            />
          </div>
          <span className="list-count">
            {filtered.length} {filtered.length === 1 ? 'record' : 'records'}
          </span>
        </div>
      </div>
      {error ? (
        <Notice kind="error">
          {error}{' '}
          <button type="button" className="inline-action" onClick={reload}>
            Retry
          </button>
        </Notice>
      ) : null}
      {busy ? (
        <Spinner label="Loading your documents" />
      ) : error ? null : filtered.length ? (
        <div className="key-group-list">
          {filtered.map((document) => {
            const isOpen = Boolean(expandedDocIds[document.documentId]);
            const versions = versionsByDoc[document.documentId] || [];
            const isLoadingVersions = Boolean(loadingDocIds[document.documentId]);
            const versionError = docErrors[document.documentId];
            return (
              <article className={`key-group-card ${isOpen ? 'is-open' : ''}`} key={document.documentId}>
                <button
                  type="button"
                  className="key-group-trigger"
                  aria-expanded={isOpen}
                  onClick={() => void toggleDocument(document.documentId)}
                >
                  <div className="key-group-left">
                    <div className="key-group-icon is-active">
                      <FileText size={18} />
                    </div>
                    <div className="key-group-title-wrap">
                      <div className="key-group-name-row">
                        <strong>{document.displayName}</strong>
                      </div>
                      <div className="key-group-sub">
                        <code>{shortId(document.documentId)}</code>
                        <span>·</span>
                        <span>Updated {formatDate(document.updatedAt)}</span>
                        <span>·</span>
                        <span>
                          {document.latestVersionNumber}{' '}
                          {document.latestVersionNumber === 1 ? 'version' : 'versions'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="key-group-right">
                    <Status state="ok">Latest · v{document.latestVersionNumber.toString().padStart(2, '0')}</Status>
                    <ChevronDown size={17} className={`key-group-chevron ${isOpen ? 'is-open' : ''}`} />
                  </div>
                </button>

                {isOpen ? (
                  <div className="key-group-body">
                    <div className="key-group-toolbar">
                      <div className="key-group-id-bar">
                        <span>Document ID</span>
                        <code>{document.documentId}</code>
                        <CopyButton value={document.documentId} label="Copy document ID" toastMessage="Document ID copied" />
                      </div>
                      <div className="key-current-actions">
                        <Link to={`/app/documents/${document.documentId}`} className="button button-quiet button-small">
                          Open record <ArrowRight size={14} />
                        </Link>
                        <Link
                          to={`/app/documents/new?documentId=${document.documentId}`}
                          className="button button-secondary button-small"
                        >
                          <Plus size={14} /> New version
                        </Link>
                        <Button variant="danger" size="small" onClick={() => setDeleteTarget(document)}>
                          <Trash2 size={14} /> Delete
                        </Button>
                      </div>
                    </div>

                    {isLoadingVersions ? (
                      <Spinner label="Loading versions" />
                    ) : versionError ? (
                      <Notice kind="error">{versionError}</Notice>
                    ) : versions.length ? (
                      <div className="key-versions-list">
                        {versions.map((ver) => (
                          <div className="key-version-item" key={ver.versionId}>
                            <div className="key-version-main">
                              <span className="key-version-pill">v{ver.versionNumber.toString().padStart(2, '0')}</span>
                              <Status state={ver.versionNumber === document.latestVersionNumber ? 'ok' : 'neutral'}>
                                {ver.versionNumber === document.latestVersionNumber ? 'Latest' : 'Archived'}
                              </Status>
                              <div className="key-version-dates">
                                <span>Signed {formatDate(ver.createdAt, true)}</span>
                                <span>· {formatBytes(ver.sizeBytes)}</span>
                              </div>
                            </div>
                            <div className="key-version-actions">
                              <CopyButton
                                value={`${window.location.origin}/verify/${document.documentId}/${ver.versionId}`}
                                label="Copy verification link"
                                toastMessage="Verification link copied"
                              />
                              <Link
                                to={`/proof/${document.documentId}/${ver.versionId}`}
                                className="button button-quiet button-small"
                              >
                                Proof
                              </Link>
                              <Link
                                to={`/verify/${document.documentId}/${ver.versionId}`}
                                className="button button-quiet button-small"
                              >
                                Verify
                              </Link>
                              <Link
                                to={`/app/documents/${document.documentId}/versions/${ver.versionId}`}
                                className="button button-secondary button-small"
                              >
                                Inspect <ArrowRight size={14} />
                              </Link>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title={query ? 'No matching documents' : 'No signed documents yet'}
          description={query ? 'Try another document name or ID.' : 'Upload a PDF to create your first signed record.'}
          icon={<FileText size={22} />}
          action={
            !query ? (
              <Link className="button button-primary" to="/app/documents/new">
                <Plus size={16} /> Upload PDF
              </Link>
            ) : undefined
          }
        />
      )}
      {deleteTarget ? (
        <Modal
          title="Delete document"
          onClose={() => !deleteBusy && setDeleteTarget(null)}
          footer={
            <>
              <Button variant="quiet" onClick={() => setDeleteTarget(null)} disabled={deleteBusy}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => void confirmDeleteDocument()} loading={deleteBusy}>
                <Trash2 size={15} /> Delete document
              </Button>
            </>
          }
        >
          <p>
            Permanently delete <strong>{deleteTarget.displayName}</strong> and all {deleteTarget.latestVersionNumber}{' '}
            {deleteTarget.latestVersionNumber === 1 ? 'version' : 'versions'}? This removes the signed proofs and
            wipes the stored PDFs from Vault storage.
          </p>
          {deleteError ? <Notice kind="error">{deleteError}</Notice> : null}
        </Modal>
      ) : null}
      {fresh.dialog}
    </>
  );
}

export function UploadPage() {
  const [params] = useSearchParams();
  const initialDocId = params.get('documentId') || '';
  const { activeOrgId, activeOrg } = useWorkspace();
  const docsState = useLoad(() => api.documents.list(activeOrgId || undefined), [activeOrgId]);
  const keysState = useLoad(() => api.keys.mine(activeOrgId || undefined), [activeOrgId]);
  const documents = docsState.data?.documents || [];
  const activeKeys = useMemo(
    () => (keysState.data?.keys || []).filter((k) => k.status === 'active'),
    [keysState.data],
  );

  const [mode, setMode] = useState<'new' | 'version'>(initialDocId ? 'version' : 'new');
  const [selectedDocId, setSelectedDocId] = useState(initialDocId);
  const [selectedKeyId, setSelectedKeyId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [batchItems, setBatchItems] = useState<
    { id: string; file: File; name: string; status: 'pending' | 'signing' | 'done' | 'error'; error?: string; documentId?: string; versionId?: string }[]
  >([]);
  const [dragging, setDragging] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [labels, setLabels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rejection, setRejection] = useState<any>(null);
  const navigate = useNavigate();
  const fresh = useFreshAuth();
  const { notify } = useToast();

  useEffect(() => {
    if (initialDocId) {
      setMode('version');
      setSelectedDocId(initialDocId);
    }
  }, [initialDocId]);

  useEffect(() => {
    if (!selectedKeyId && activeKeys.length > 0) {
      setSelectedKeyId(activeKeys[0].keyId);
    }
  }, [activeKeys, selectedKeyId]);

  const maxUploadBytes = Number(import.meta.env.VITE_MAX_UPLOAD_BYTES || 50_000_000);
  const sizeLimitMb = Math.round(maxUploadBytes / 1_000_000);

  function chooseFiles(fileList: FileList | File[] | null) {
    setError('');
    setRejection(null);
    const list = fileList ? Array.from(fileList) : [];
    if (list.length === 0) {
      setFile(null);
      setBatchItems([]);
      return;
    }
    const invalid = list.find((f) => !isSupportedDocumentFile(f));
    if (invalid) {
      setError(`Vault accepts PDF, DOCX, XLSX, or PPTX files only (${invalid.name}).`);
      return;
    }
    const oversized = list.find((f) => f.size > maxUploadBytes);
    if (oversized) {
      setError(`${oversized.name} exceeds the ${sizeLimitMb} MB upload limit.`);
      return;
    }
    if (list.length > 1 && mode === 'new') {
      setFile(null);
      setBatchItems(
        list.map((f, idx) => ({
          id: `${idx}-${f.name}`,
          file: f,
          name: f.name.replace(/\.(pdf|docx|xlsx|pptx)$/i, ''),
          status: 'pending',
        })),
      );
      return;
    }
    const next = list[0];
    setBatchItems([]);
    setFile(next);
    if (mode === 'new' && !displayName.trim()) {
      setDisplayName(next.name.replace(/\.(pdf|docx|xlsx|pptx)$/i, ''));
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setRejection(null);

    if (batchItems.length > 1 && mode === 'new') {
      const action = async () => {
        let okCount = 0;
        for (const item of batchItems) {
          if (item.status === 'done') {
            okCount++;
            continue;
          }
          setBatchItems((prev) => prev.map((b) => (b.id === item.id ? { ...b, status: 'signing', error: undefined } : b)));
          try {
            const form = new FormData();
            form.append('file', item.file);
            form.append('displayName', item.name.trim() || item.file.name.replace(/\.(pdf|docx|xlsx|pptx)$/i, ''));
            if (activeOrgId) form.append('orgId', activeOrgId);
            if (labels.length > 0) form.append('labels', JSON.stringify(labels));
            if (selectedKeyId) form.append('keyId', selectedKeyId);
            const result = await api.documents.upload(form);
            if (result?.accepted === false) {
              setBatchItems((prev) =>
                prev.map((b) => (b.id === item.id ? { ...b, status: 'error', error: result.reason || 'Rejected' } : b)),
              );
            } else {
              okCount++;
              setBatchItems((prev) =>
                prev.map((b) =>
                  b.id === item.id
                    ? { ...b, status: 'done', documentId: result.document.documentId, versionId: result.version.versionId }
                    : b,
                ),
              );
            }
          } catch (cause) {
            setBatchItems((prev) =>
              prev.map((b) => (b.id === item.id ? { ...b, status: 'error', error: errorMessage(cause, 'Failed') } : b)),
            );
          }
        }
        if (okCount > 0) notify(`Signed ${okCount} PDF${okCount === 1 ? '' : 's'}`, 'success');
      };

      setBusy(true);
      try {
        await fresh.run(action);
      } catch (cause) {
        setError(errorMessage(cause, 'Batch signing failed.'));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!file) {
      setError('Choose a PDF, DOCX, XLSX, or PPTX file to continue.');
      return;
    }
    if (!isSupportedDocumentFile(file)) {
      setError('Vault accepts PDF, DOCX, XLSX, or PPTX files only.');
      return;
    }
    if (mode === 'version' && !selectedDocId) {
      setError('Select a document to add a new version.');
      return;
    }

    const action = async () => {
      const form = new FormData();
      form.append('file', file);
      if (mode === 'version') {
        form.append('documentId', selectedDocId);
      } else {
        form.append('displayName', displayName.trim());
        if (activeOrgId) {
          form.append('orgId', activeOrgId);
        }
      }
      if (labels.length > 0) {
        form.append('labels', JSON.stringify(labels));
      }
      if (selectedKeyId) {
        form.append('keyId', selectedKeyId);
      }
      const result = await api.documents.upload(form);
      if (result?.accepted === false) {
        setRejection(result);
        return;
      }
      notify('PDF signed and proof stored', 'success');
      navigate(`/app/documents/${result.document.documentId}/versions/${result.version.versionId}`, {
        state: { uploaded: true },
      });
    };

    setBusy(true);
    try {
      await fresh.run(action);
    } catch (cause: any) {
      if (cause?.status === 422 && cause.body?.accepted === false) setRejection(cause.body);
      else setError(errorMessage(cause, 'Could not sign this PDF.'));
    } finally {
      setBusy(false);
    }
  }

  const rejectionText: Record<string, string> = {
    'unsupported-media-type': 'This file is not recognized as a supported PDF, DOCX, XLSX, or PPTX.',
    encrypted: 'This document is encrypted or password-protected.',
    'xfa-form': 'XFA forms are not supported.',
    'javascript-or-launch-action': 'This file contains a prohibited script, macro, or launch action.',
    'existing-signature': 'This document already contains a digital signature.',
    'malformed-or-unrecoverable': 'Vault could not safely parse this document.',
    'limits-exceeded': 'This document exceeded a configured processing limit.',
  };

  return (
    <>
      <PageHeading
        eyebrow={mode === 'version' ? 'NEW DOCUMENT VERSION' : activeOrg ? `NEW RECORD · ${activeOrg.name.toUpperCase()}` : 'NEW SIGNED RECORD'}
        title={mode === 'version' ? 'Add a version' : 'Upload and sign'}
        description={
          mode === 'version'
            ? 'A new version gets its own signature and proof. Earlier versions stay unchanged.'
            : activeOrg
              ? `Choose a PDF, DOCX, XLSX, or PPTX to create a shared signed record in ${activeOrg.name}.`
              : 'Choose a PDF, DOCX, XLSX, or PPTX to create a signed document record.'
        }
      />
      <div className="upload-layout">
        <form className="form-panel form-stack" onSubmit={submit}>
          <div className="mode-tabs" role="group" aria-label="Upload mode">
            <button
              type="button"
              aria-pressed={mode === 'new'}
              onClick={() => setMode('new')}
            >
              New document
            </button>
            <button
              type="button"
              aria-pressed={mode === 'version'}
              onClick={() => setMode('version')}
              disabled={!docsState.busy && documents.length === 0 && !initialDocId}
            >
              Add version to existing
            </button>
          </div>

          {mode === 'new' && batchItems.length === 0 ? (
            <Field
              label="Document name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={200}
              required
              placeholder="e.g. Service agreement"
              hint="This name identifies the document in your Vault library."
            />
          ) : mode === 'version' ? (
            <div className="field">
              <label htmlFor="existing-document-select">Target document</label>
              <Select
                id="existing-document-select"
                value={selectedDocId}
                onChange={setSelectedDocId}
                placeholder="Select a document…"
                options={documents.map((doc) => ({
                  value: doc.documentId,
                  label: doc.displayName,
                  sublabel: `Latest v${doc.latestVersionNumber}`,
                }))}
              />
              <small className="field-hint">
                Appends an immutable new version to this document's history.
              </small>
            </div>
          ) : null}

          <div className="field">
            <label htmlFor="pdf-file">PDF file{mode === 'new' ? 's (drop 1 or multiple for batch signing)' : ''}</label>
            <label
              className={`drop-zone ${file || batchItems.length > 0 ? 'has-file' : ''} ${dragging ? 'is-dragging' : ''}`}
              htmlFor="pdf-file"
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                chooseFiles(event.dataTransfer.files);
              }}
            >
              <UploadCloud size={25} />
              <strong>
                {batchItems.length > 1
                  ? `${batchItems.length} documents queued for batch signing`
                  : file
                    ? file.name
                    : mode === 'new'
                      ? 'Choose one or more PDF, DOCX, XLSX, or PPTX files'
                      : 'Choose a PDF, DOCX, XLSX, or PPTX to sign'}
              </strong>
              <span>
                {batchItems.length > 1
                  ? 'Review document names below and click Sign documents'
                  : file
                    ? `${formatBytes(file.size)} · ready to upload`
                    : `Drop PDF, DOCX, XLSX, or PPTX files here or browse · up to ${sizeLimitMb} MB each`}
              </span>
              <input
                id="pdf-file"
                type="file"
                multiple={mode === 'new'}
                accept={SUPPORTED_DOCUMENT_ACCEPT}
                onChange={(e) => chooseFiles(e.target.files)}
              />
            </label>
          </div>

          {batchItems.length > 1 ? (
            <div className="batch-queue">
              {batchItems.map((item) => (
                <div className="batch-queue-row" key={item.id}>
                  <input
                    value={item.name}
                    disabled={busy || item.status === 'done'}
                    onChange={(e) =>
                      setBatchItems((prev) => prev.map((b) => (b.id === item.id ? { ...b, name: e.target.value } : b)))
                    }
                    aria-label={`Document name for ${item.file.name}`}
                  />
                  <div className="batch-queue-meta">
                    <Status state={item.status === 'done' ? 'ok' : item.status === 'error' ? 'danger' : item.status === 'signing' ? 'warning' : 'neutral'}>
                      {item.status === 'done' ? 'Signed' : item.status === 'error' ? 'Failed' : item.status === 'signing' ? 'Signing…' : 'Queued'}
                    </Status>
                    {item.status === 'done' && item.documentId && item.versionId ? (
                      <>
                        <CopyButton
                          value={`${window.location.origin}/verify/${item.documentId}/${item.versionId}`}
                          label="Copy verify link"
                          toastMessage="Verify link copied"
                        />
                        <Link
                          to={`/app/documents/${item.documentId}/versions/${item.versionId}`}
                          className="button button-quiet button-small"
                        >
                          Open
                        </Link>
                      </>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <LabelChipInput labels={labels} onChange={setLabels} />

          {activeKeys.length > 0 ? (
            <div className="field">
              <label htmlFor="signing-key-select">Signing key</label>
              <Select
                id="signing-key-select"
                value={selectedKeyId}
                onChange={setSelectedKeyId}
                options={activeKeys.map((k) => ({
                  value: k.keyId,
                  label: keyDisplayName(k),
                  sublabel: k.tags?.length ? k.tags.join(', ') : `Ed25519 · v${k.keyVersion}`,
                }))}
              />
              <small className="field-hint">
                Choose which active Ed25519 key signs this document proof.{' '}
                <Link className="inline-action" to="/app/settings/keys">
                  Manage keys
                </Link>
              </small>
            </div>
          ) : !keysState.busy ? (
            <Notice kind="warning">
              No active signing key in this workspace yet. Vault will provision one automatically on upload, or you can{' '}
              <Link className="inline-action" to="/app/settings/keys">
                create a named key first
              </Link>
              .
            </Notice>
          ) : null}

          <div className="upload-requirements">
            <div>
              <CheckCircle2 size={16} />
              <span>Document preflight before signing</span>
            </div>
            <div>
              <CheckCircle2 size={16} />
              <span>SHA-256 fingerprint and Ed25519 signature</span>
            </div>
            <div>
              <CheckCircle2 size={16} />
              <span>Paragraph evidence when text extraction is eligible</span>
            </div>
          </div>

          {error ? <Notice kind="error">{error}</Notice> : null}
          {rejection ? (
            <Notice kind="warning">
              <strong>Document was not accepted: {titleCase(rejection.reason)}</strong>
              <br />
              {rejectionText[rejection.reason] || rejection.detail || 'This file did not pass preflight.'}
            </Notice>
          ) : null}

          <Button
            type="submit"
            block
            loading={busy}
            disabled={batchItems.length > 1 ? false : !file || (mode === 'new' ? !displayName.trim() : !selectedDocId)}
          >
            {batchItems.length > 1 ? `Sign ${batchItems.length} documents` : 'Sign document'} <ArrowRight size={16} />
          </Button>
          <p className="form-footnote">
            Signing requires a recent password confirmation. If your session is older than 15 minutes, Vault will ask
            you to re-authenticate.
          </p>
        </form>

        <aside className="upload-aside">
          <div className="eyebrow">HOW SIGNING WORKS</div>
          <ol className="process-list">
            <li>
              <span>01</span>
              <div>
                <strong>Safety &amp; format check</strong>
                <p>Vault checks that your file is readable and free of passwords, macros, scripts, or conflicting signatures.</p>
              </div>
            </li>
            <li>
              <span>02</span>
              <div>
                <strong>Tamper-proof fingerprint</strong>
                <p>Creates a unique digital fingerprint of the file and encrypts the document's paragraph structure.</p>
              </div>
            </li>
            <li>
              <span>03</span>
              <div>
                <strong>Digitally sign &amp; save</strong>
                <p>Signs the record with your personal signing key (created automatically on first use) and saves it to your history.</p>
              </div>
            </li>
          </ol>
          <div className="upload-privacy">
            <ShieldCheck size={18} />
            <p>Your private signing key never leaves the server.</p>
          </div>
        </aside>
      </div>
      {fresh.dialog}
    </>
  );
}

export function DocumentDetailPage() {
  const { documentId = '' } = useParams();
  const [versionsState, setVersionsState] = useState<{ versions: DocumentVersion[] } | null>(null);
  const [documentName, setDocumentName] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [deleteDocOpen, setDeleteDocOpen] = useState(false);
  const [deleteVersionTarget, setDeleteVersionTarget] = useState<DocumentVersion | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const navigate = useNavigate();
  const fresh = useFreshAuth();
  const { notify } = useToast();

  async function confirmDeleteDocument() {
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await fresh.run(async () => {
        await api.documents.deleteDocument(documentId);
      });
      notify('Document and all versions deleted', 'success');
      navigate('/app/documents');
    } catch (cause) {
      setDeleteError(errorMessage(cause, 'Could not delete document.'));
    } finally {
      setDeleteBusy(false);
    }
  }

  async function confirmDeleteVersion() {
    if (!deleteVersionTarget) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      let deletedDocument = false;
      await fresh.run(async () => {
        const res = await api.documents.deleteVersion(documentId, deleteVersionTarget.versionId);
        deletedDocument = res.deletedDocument;
      });
      notify('Version deleted', 'success');
      if (deletedDocument) {
        navigate('/app/documents');
        return;
      }
      setVersionsState((prev) =>
        prev
          ? { versions: prev.versions.filter((v) => v.versionId !== deleteVersionTarget.versionId) }
          : prev,
      );
      setDeleteVersionTarget(null);
    } catch (cause) {
      setDeleteError(errorMessage(cause, 'Could not delete version.'));
    } finally {
      setDeleteBusy(false);
    }
  }

  const { activeOrgId } = useWorkspace();

  useEffect(() => {
    let live = true;
    setBusy(true);
    Promise.all([api.documents.versions(documentId), api.documents.list(activeOrgId || undefined)])
      .then(([result, listing]) => {
        if (live) {
          setVersionsState(result);
          setDocumentName(listing.documents.find((doc) => doc.documentId === documentId)?.displayName || 'Document');
        }
      })
      .catch((cause) => {
        if (live) setError(errorMessage(cause));
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [documentId]);

  const versions = versionsState?.versions || [];
  const newest = versions[0];

  return (
    <>
      <div className="back-link-row">
        <Link to="/app/documents">← All documents</Link>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <code>{shortId(documentId, 12)}</code>
          <CopyButton value={documentId} label="Copy document ID" toastMessage="Document ID copied" />
        </div>
      </div>

      <section className="workspace-hero-card">
        <div className="workspace-hero-left">
          <div className="doc-hero-icon">
            <FileText size={24} />
          </div>
          <div className="workspace-hero-copy">
            <div className="workspace-hero-badges">
              <span className="eyebrow">DOCUMENT RECORD</span>
              {newest ? <Status state="ok">Latest · v{newest.versionNumber.toString().padStart(2, '0')}</Status> : null}
            </div>
            <h1>{newest ? documentName : 'Document details'}</h1>
            <p>Each version is signed separately with its own immutable proof record and verification link.</p>
          </div>
        </div>
        <div className="workspace-hero-actions">
          <Button
            variant="danger"
            onClick={() => {
              setDeleteError('');
              setDeleteDocOpen(true);
            }}
          >
            <Trash2 size={15} /> Delete document
          </Button>
          <Link className="button button-primary" to={`/app/documents/new?documentId=${documentId}`}>
            <Plus size={15} /> Add version
          </Link>
        </div>
      </section>

      {error ? <Notice kind="error">{error}</Notice> : null}
      {busy ? (
        <Spinner label="Loading version history" />
      ) : error ? null : versions.length ? (
        <section className="timeline-section">
          <div className="section-title-row">
            <div>
              <div className="eyebrow">VERSION HISTORY</div>
              <h2>
                {versions.length} {versions.length === 1 ? 'version' : 'versions'}
              </h2>
            </div>
            <span className="list-count">Newest first</span>
          </div>
          <div className="doc-version-list">
            {versions.map((version, index) => (
              <article className={`doc-version-card ${index === 0 ? 'is-latest' : ''}`} key={version.versionId}>
                <div className="doc-version-card-head">
                  <div className="doc-version-title-group">
                    <span className="key-version-pill">v{version.versionNumber.toString().padStart(2, '0')}</span>
                    <strong>Version {version.versionNumber}</strong>
                    {index === 0 ? <Status state="ok">Latest</Status> : <Status state="neutral">Archived</Status>}
                    {version.profileDowngraded ? <Status state="warning">Strict mode</Status> : null}
                    {version.labels?.map((lbl) => (
                      <span key={lbl} className="label-chip is-readonly">
                        {lbl}
                      </span>
                    ))}
                  </div>
                  <div className="doc-version-meta">
                    <span>{formatDate(version.createdAt, true)}</span>
                    <span>·</span>
                    <span>{formatBytes(version.sizeBytes)}</span>
                    <span>·</span>
                    <span>{version.storageAvailable ? 'Original file stored' : 'Original unavailable'}</span>
                  </div>
                </div>

                <div className="doc-version-fields">
                  <div className="doc-version-field">
                    <span className="doc-version-field-label">File Fingerprint (SHA-256)</span>
                    <div className="doc-version-field-val">
                      <code>{version.sha256}</code>
                      <CopyButton value={version.sha256} label="Copy SHA-256" toastMessage="SHA-256 hash copied" />
                    </div>
                  </div>
                  <div className="doc-version-field">
                    <span className="doc-version-field-label">Shareable Verification Link</span>
                    <div className="doc-version-field-val">
                      <code>{`${window.location.origin}/verify/${documentId}/${version.versionId}`}</code>
                      <CopyButton
                        value={`${window.location.origin}/verify/${documentId}/${version.versionId}`}
                        label="Copy verification link"
                        toastMessage="Verification link copied"
                      />
                    </div>
                  </div>
                </div>

                <div className="doc-version-actions">
                  <div className="doc-version-actions-left">
                    <Link
                      className="button button-secondary button-small"
                      to={`/app/documents/${documentId}/versions/${version.versionId}`}
                    >
                      Inspect version <ArrowRight size={14} />
                    </Link>
                    <Link
                      className="button button-quiet button-small"
                      to={`/verify/${documentId}/${version.versionId}`}
                    >
                      Verify file <ArrowRight size={14} />
                    </Link>
                    <Link
                      className="button button-quiet button-small"
                      to={`/proof/${documentId}/${version.versionId}`}
                    >
                      Public proof <ArrowUpRight size={14} />
                    </Link>
                  </div>
                  <Button
                    variant="danger"
                    size="small"
                    onClick={() => {
                      setDeleteError('');
                      setDeleteVersionTarget(version);
                    }}
                  >
                    <Trash2 size={14} /> Delete version
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : (
        <EmptyState title="No versions found" description="This document does not have any visible versions." />
      )}
      {deleteDocOpen ? (
        <Modal
          title="Delete document"
          onClose={() => !deleteBusy && setDeleteDocOpen(false)}
          footer={
            <>
              <Button variant="quiet" onClick={() => setDeleteDocOpen(false)} disabled={deleteBusy}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => void confirmDeleteDocument()} loading={deleteBusy}>
                <Trash2 size={15} /> Delete document
              </Button>
            </>
          }
        >
          <p>
            Permanently delete <strong>{documentName || 'this document'}</strong> and all {versions.length}{' '}
            {versions.length === 1 ? 'version' : 'versions'}? This removes all signed proofs and wipes the stored files
            from Vault storage.
          </p>
          {deleteError ? <Notice kind="error">{deleteError}</Notice> : null}
        </Modal>
      ) : null}
      {deleteVersionTarget ? (
        <Modal
          title={`Delete Version ${deleteVersionTarget.versionNumber}`}
          onClose={() => !deleteBusy && setDeleteVersionTarget(null)}
          footer={
            <>
              <Button variant="quiet" onClick={() => setDeleteVersionTarget(null)} disabled={deleteBusy}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => void confirmDeleteVersion()} loading={deleteBusy}>
                <Trash2 size={15} /> Delete version
              </Button>
            </>
          }
        >
          <p>
            Permanently delete <strong>Version {deleteVersionTarget.versionNumber}</strong>? This removes its signed
            proof and wipes the stored file from Vault storage.
            {versions.length === 1 ? ' Because this is the only version, the document record will also be removed.' : ''}
          </p>
          {deleteError ? <Notice kind="error">{deleteError}</Notice> : null}
        </Modal>
      ) : null}
      {fresh.dialog}
    </>
  );
}

export function VersionDetailPage() {
  const { documentId = '', versionId = '' } = useParams();
  const location = useLocation();
  const justUploaded = Boolean((location.state as { uploaded?: boolean } | null)?.uploaded);
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [proof, setProof] = useState<ProofBundle | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [preview, setPreview] = useState<Blob | null>(null);
  const [labelsDraft, setLabelsDraft] = useState<string[]>([]);
  const [labelsBusy, setLabelsBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [cosignRequests, setCosignRequests] = useState<SignatureRequest[]>([]);
  const [orgMembers, setOrgMembers] = useState<OrgMember[]>([]);
  const [cosignIdentifier, setCosignIdentifier] = useState('');
  const [cosignNote, setCosignNote] = useState('');
  const [cosignDeadline, setCosignDeadline] = useState('');
  const [cosignBusy, setCosignBusy] = useState(false);
  const [remindingId, setRemindingId] = useState('');
  const [verificationEvents, setVerificationEvents] = useState<VerificationEvent[]>([]);
  const { user } = useAuth();
  const navigate = useNavigate();
  const fresh = useFreshAuth();
  const { notify } = useToast();

  async function confirmDeleteVersion() {
    setDeleteBusy(true);
    setDeleteError('');
    try {
      let deletedDocument = false;
      await fresh.run(async () => {
        const res = await api.documents.deleteVersion(documentId, versionId);
        deletedDocument = res.deletedDocument;
      });
      notify('Version deleted', 'success');
      navigate(deletedDocument ? '/app/documents' : `/app/documents/${documentId}`);
    } catch (cause) {
      setDeleteError(errorMessage(cause, 'Could not delete version.'));
    } finally {
      setDeleteBusy(false);
    }
  }

  const version = versions.find((item) => item.versionId === versionId);

  useEffect(() => {
    setLabelsDraft(version?.labels || []);
  }, [version?.versionId, version?.labels]);

  useEffect(() => {
    let live = true;
    setBusy(true);
    Promise.all([
      api.documents.versions(documentId),
      api.documents.proof(documentId, versionId),
      api.documents.verifications(documentId, versionId).catch(() => ({ events: [] })),
    ])
      .then(async ([v, p, verRes]) => {
        if (!live) return;
        setVersions(v.versions);
        setProof(p);
        setVerificationEvents(verRes.events || []);
        const found = v.versions.find((item) => item.versionId === versionId);
        if (found?.orgId) {
          const [reqs, orgDetails] = await Promise.all([
            api.cosign.forVersion(documentId, versionId).catch(() => ({ requests: [] })),
            api.organisations.getDetails(found.orgId).catch(() => ({ members: [] })),
          ]);
          if (live) {
            setCosignRequests(reqs.requests);
            setOrgMembers(orgDetails.members);
          }
        } else {
          setCosignRequests([]);
          setOrgMembers([]);
        }
      })
      .catch((cause) => {
        if (live) setError(errorMessage(cause));
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [documentId, versionId]);

  async function loadPreview() {
    setPreviewBusy(true);
    setError('');
    try {
      setPreview(await api.documents.download(documentId, versionId));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPreviewBusy(false);
    }
  }

  async function download() {
    setDownloadBusy(true);
    setError('');
    try {
      const blob = await api.documents.download(documentId, versionId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      const ext =
        version?.mediaType === DOCX_MEDIA_TYPE
          ? 'docx'
          : version?.mediaType === XLSX_MEDIA_TYPE
            ? 'xlsx'
            : version?.mediaType === PPTX_MEDIA_TYPE
              ? 'pptx'
              : 'pdf';
      anchor.download = `${documentId}-v${version?.versionNumber || '1'}.${ext}`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      notify(`Original ${ext.toUpperCase()} downloaded`, 'success');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setDownloadBusy(false);
    }
  }

  function downloadProofJson() {
    if (!proof) return;
    const blob = new Blob([JSON.stringify(proof, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `vault-proof-v${version?.versionNumber || '1'}-${shortId(versionId, 8)}.proof.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify('Proof JSON downloaded', 'success');
  }

  async function copyVerifyLink() {
    const url = `${window.location.origin}/verify/${documentId}/${versionId}`;
    try {
      await navigator.clipboard.writeText(url);
      notify('Shareable verify link copied', 'success');
    } catch {
      notify('Could not copy link', 'error');
    }
  }

  async function sendCosignRequest(event: React.FormEvent) {
    event.preventDefault();
    if (!cosignIdentifier.trim()) return;
    setCosignBusy(true);
    try {
      const res = await api.cosign.createRequest({
        documentId,
        versionId,
        identifier: cosignIdentifier.trim(),
        ...(cosignNote.trim() ? { note: cosignNote.trim() } : {}),
        ...(cosignDeadline ? { expiresAt: new Date(`${cosignDeadline}T23:59:59`).toISOString() } : {}),
      });
      setCosignRequests((prev) => [...prev, res.request]);
      setCosignIdentifier('');
      setCosignNote('');
      setCosignDeadline('');
      notify('Co-signature request sent', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not send co-signature request.'), 'error');
    } finally {
      setCosignBusy(false);
    }
  }

  async function remindCosignRequest(requestId: string) {
    setRemindingId(requestId);
    try {
      const res = await api.cosign.remindRequest(requestId);
      setCosignRequests((prev) => prev.map((r) => (r.requestId === requestId ? res.request : r)));
      notify('Reminder sent', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not send reminder.'), 'error');
    } finally {
      setRemindingId('');
    }
  }

  async function cancelCosignRequest(requestId: string) {
    try {
      await api.cosign.cancelRequest(requestId);
      setCosignRequests((prev) => prev.filter((r) => r.requestId !== requestId));
      notify('Co-signature request cancelled', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not cancel request.'), 'error');
    }
  }

  async function saveLabels() {
    if (!version) return;
    setLabelsBusy(true);
    setError('');
    try {
      const res = await api.documents.updateVersionLabels(documentId, versionId, labelsDraft);
      setVersions((prev) => prev.map((v) => (v.versionId === versionId ? res.version : v)));
      notify('Version labels updated', 'success');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLabelsBusy(false);
    }
  }

  const labelsChanged =
    JSON.stringify(labelsDraft) !== JSON.stringify(version?.labels || []);

  if (busy) return <Spinner label="Loading signed version" />;
  if (error && !version) {
    return (
      <>
        <PageHeading title="Version unavailable" description={error} />
        <Link className="text-link" to={`/app/documents/${documentId}`}>
          Back to document history
        </Link>
      </>
    );
  }

  const manifest = proof?.manifest || {};
  const merkle = manifest.merkle || {};
  const textEvidence = manifest.textEvidence || null;
  const preflight = manifest.preflight || {};

  return (
    <>
      <div className="back-link-row">
        <Link to={`/app/documents/${documentId}`}>← Version history</Link>
      </div>
      <section className="workspace-hero-card">
        <div className="workspace-hero-left">
          <div className="doc-hero-icon">
            <FileText size={24} />
          </div>
          <div className="workspace-hero-copy">
            <div className="workspace-hero-badges">
              <span className="eyebrow">VERSION {version?.versionNumber ?? ''}</span>
              {version?.storageAvailable ? (
                <Status state="ok">Original file stored</Status>
              ) : version ? (
                <Status state="warning">Original unavailable</Status>
              ) : null}
            </div>
            <h1>Version {version?.versionNumber ?? ''}</h1>
            <p>The file fingerprint, cryptographic proof, and co-signatures are bound specifically to this version.</p>
          </div>
        </div>
        <div className="workspace-hero-actions">
          {proof ? (
            <Button variant="secondary" onClick={downloadProofJson}>
              <ArrowDownToLine size={15} /> Proof JSON
            </Button>
          ) : null}
          <Button onClick={download} loading={downloadBusy} disabled={!version?.storageAvailable}>
            <ArrowDownToLine size={15} /> Download file
          </Button>
          {version ? (
            <Button
              variant="danger"
              onClick={() => {
                setDeleteError('');
                setDeleteOpen(true);
              }}
            >
              <Trash2 size={15} /> Delete version
            </Button>
          ) : null}
        </div>
      </section>
      {error ? <Notice kind="error">{error}</Notice> : null}
      {justUploaded ? (
        <Notice kind="success">
          <strong>Document signed and proof stored.</strong> You can now download the proof JSON, copy the shareable
          verification link, or test a candidate document against this record.
        </Notice>
      ) : null}
      {version ? (
        <>
          {version.profileDowngraded ? (
            <Notice kind="warning">
              This version was signed under the strict byte-only profile (<code>{version.profile}</code>) because text
              extraction was not eligible. {version.downgradeReason || ''}
            </Notice>
          ) : null}
          {!version.storageAvailable ? (
            <Notice kind="warning">
              The cryptographic proof was saved, but original file storage is unavailable. File download and preview are
              disabled, while proof inspection and verification remain active.
            </Notice>
          ) : null}
          <section className="version-overview">
            <div className="version-overview-main">
              <span>FILE FINGERPRINT (SHA-256)</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <code style={{ flex: 1, minWidth: 0, wordBreak: 'break-all' }}>{version.sha256}</code>
                <CopyButton value={version.sha256} label="Copy SHA-256" toastMessage="SHA-256 hash copied" />
              </div>
              <span>VERIFICATION LINK</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <code style={{ flex: 1, minWidth: 0, wordBreak: 'break-all' }}>
                  {`${window.location.origin}/verify/${documentId}/${versionId}`}
                </code>
                <CopyButton
                  value={`${window.location.origin}/verify/${documentId}/${versionId}`}
                  label="Copy verification link"
                  toastMessage="Verification link copied"
                />
              </div>
            </div>
            <div className="version-overview-side">
              <div>
                <span>Signed profile</span>
                <strong>{version.profile}</strong>
              </div>
              <div>
                <span>File size</span>
                <strong>{formatBytes(version.sizeBytes)}</strong>
              </div>
              <div>
                <span>Created</span>
                <strong>{formatDate(version.createdAt, true)}</strong>
              </div>
              <div>
                <span>Original file</span>
                <Status state={version.storageAvailable ? 'ok' : 'warning'}>
                  {version.storageAvailable ? 'Available' : 'Unavailable'}
                </Status>
              </div>
              <div>
                <span>Document ID</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <code>{shortId(documentId, 10)}</code>
                  <CopyButton value={documentId} label="Copy document ID" toastMessage="Document ID copied" />
                </div>
              </div>
              <div>
                <span>Version ID</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <code>{shortId(versionId, 10)}</code>
                  <CopyButton value={versionId} label="Copy version ID" toastMessage="Version ID copied" />
                </div>
              </div>
            </div>
          </section>

          <section className="proof-section">
            <div className="section-title-row">
              <div>
                <div className="eyebrow">VERSION LABELS</div>
                <h2>Custom labels</h2>
                <p>Tag this version to distinguish drafts, approvals, or recipients.</p>
              </div>
              {labelsChanged ? (
                <Button size="small" onClick={() => void saveLabels()} loading={labelsBusy}>
                  Save labels
                </Button>
              ) : null}
            </div>
            <LabelChipInput
              labels={labelsDraft}
              onChange={setLabelsDraft}
              label="Labels"
              hint="Press Enter or comma to add up to 10 labels. Click Save labels when finished."
            />
          </section>

          <section className="proof-section">
            <div className="section-title-row">
              <div>
                <div className="eyebrow">VERIFICATION ACTIVITY</div>
                <h2>Recent checks</h2>
                <p>Recorded whenever anyone verifies this version via link, ID, or embedded proof.</p>
              </div>
              <span className="list-count">
                {verificationEvents.length} {verificationEvents.length === 1 ? 'check' : 'checks'}
              </span>
            </div>
            {verificationEvents.length ? (
              <div className="document-list">
                {verificationEvents.slice(0, 10).map((evt) => (
                  <div className="document-row" key={evt.eventId}>
                    <div className="document-row-link" style={{ cursor: 'default' }}>
                      <div className="document-row-icon">
                        <ShieldCheck size={17} />
                      </div>
                      <div className="document-row-main">
                        <strong>{evt.mode === 'embedded' ? 'Embedded proof check' : 'Verification link / ID check'}</strong>
                        <span>{formatDate(evt.checkedAt, true)}</span>
                      </div>
                    </div>
                    <div className="document-row-actions">
                      <Status state={evt.outcome === 'verified' ? 'ok' : evt.outcome === 'modified' ? 'warning' : 'danger'}>
                        {titleCase(evt.outcome)}
                      </Status>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--mut)' }}>
                No verification checks recorded for this version yet.
              </p>
            )}
          </section>

          <section className="proof-section">
            <div className="section-title-row">
              <div>
                <div className="eyebrow">
                  ORIGINAL{' '}
                  {version.mediaType === DOCX_MEDIA_TYPE
                    ? 'DOCX'
                    : version.mediaType === XLSX_MEDIA_TYPE
                      ? 'XLSX'
                      : version.mediaType === PPTX_MEDIA_TYPE
                        ? 'PPTX'
                        : 'PDF'}
                </div>
                <h2>Document preview</h2>
              </div>
              {!preview ? (
                <Button
                  variant="secondary"
                  onClick={loadPreview}
                  loading={previewBusy}
                  disabled={!version.storageAvailable}
                >
                  Load{' '}
                  {version.mediaType === DOCX_MEDIA_TYPE
                    ? 'DOCX'
                    : version.mediaType === XLSX_MEDIA_TYPE
                      ? 'XLSX'
                      : version.mediaType === PPTX_MEDIA_TYPE
                        ? 'PPTX'
                        : 'PDF'}{' '}
                  preview
                </Button>
              ) : null}
            </div>
            {preview ? (
              version.mediaType === DOCX_MEDIA_TYPE ? (
                <DocxEvidenceViewer file={preview} title={`Version ${version.versionNumber} · Signed DOCX`} />
              ) : version.mediaType === XLSX_MEDIA_TYPE ? (
                <XlsxEvidenceViewer file={preview} title={`Version ${version.versionNumber} · Signed XLSX`} />
              ) : version.mediaType === PPTX_MEDIA_TYPE ? (
                <PptxEvidenceViewer file={preview} title={`Version ${version.versionNumber} · Signed PPTX`} />
              ) : (
                <PdfEvidenceViewer file={preview} title={`Version ${version.versionNumber} · Signed PDF`} />
              )
            ) : (
              <p>
                The original file is stored separately from its proof. Load it here when you need to inspect the signed{' '}
                {version.mediaType === DOCX_MEDIA_TYPE
                  ? 'DOCX'
                  : version.mediaType === XLSX_MEDIA_TYPE
                    ? 'XLSX'
                    : version.mediaType === PPTX_MEDIA_TYPE
                      ? 'PPTX'
                      : 'PDF'}
                .
              </p>
            )}
          </section>

          <div className="detail-columns">
            <section className="proof-section">
              <h2>Proof manifest</h2>
              <div className="detail-row">
                <span>Schema</span>
                <code>{manifest.schema || '—'}</code>
              </div>
              <div className="detail-row">
                <span>Profile</span>
                <strong>{manifest.profile || '—'}</strong>
              </div>
              <div className="detail-row">
                <span>Signature algorithm</span>
                <strong>{manifest.key?.algorithm || 'Ed25519'}</strong>
              </div>
              <div className="detail-row">
                <span>Key version</span>
                <strong>{manifest.key?.keyVersion ?? '—'}</strong>
              </div>
              <div className="detail-row">
                <span>Byte Merkle chunks</span>
                <code>
                  {merkle.chunkCount ?? '—'} × {merkle.chunkSize ? `${Math.round(merkle.chunkSize / 1024)} KiB` : '—'}
                </code>
              </div>
              {textEvidence ? (
                <div className="detail-row">
                  <span>Paragraph index</span>
                  <strong>
                    {textEvidence.pageCount ?? '—'} pages · {textEvidence.segmentCount ?? '—'} paragraphs
                  </strong>
                </div>
              ) : null}
              <div className="detail-row">
                <span>Parser toolchain</span>
                <code className="long-code">{preflight.parser || '—'}</code>
              </div>
              <div className="detail-row">
                <span>Proof ID</span>
                <code>{shortId(version.proofId, 12)}</code>
              </div>
              <Link className="text-link" to={`/proof/${documentId}/${versionId}`}>
                Open public proof <ArrowUpRight size={15} />
              </Link>
            </section>
            <section className="proof-section">
              <h2>Verification</h2>
              <p>
                Submit a candidate document to compare it with this signed version. Vault will return byte evidence and
                segment changes when available.
              </p>
              <Link className="button button-secondary" to={`/verify/${documentId}/${versionId}`}>
                Verify a candidate <ArrowRight size={16} />
              </Link>
            </section>
          </div>

          {version.orgId ? (
            <section className="proof-section" style={{ marginTop: '1.25rem' }}>
              <div className="eyebrow">CO-SIGNING</div>
              <h2>Organisation co-signers</h2>
              <p>Invite teammates in this organisation to add their personal Ed25519 signature to this version.</p>
              <form className="form-stack" onSubmit={sendCosignRequest} style={{ marginTop: '0.5rem' }}>
                <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <div style={{ minWidth: '13.5rem' }}>
                    <Select
                      size="small"
                      ariaLabel="Select organisation member"
                      value={cosignIdentifier}
                      onChange={setCosignIdentifier}
                      placeholder="Select an org member…"
                      options={orgMembers
                        .filter((m) => m.userId !== user?.userId)
                        .map((m) => ({
                          value: m.userId,
                          label: m.name,
                          sublabel: `@${m.tag}`,
                        }))}
                    />
                  </div>
                  <input
                    style={{ flex: 1, minWidth: 180 }}
                    placeholder="Optional note (e.g. Please review & sign)"
                    value={cosignNote}
                    onChange={(e) => setCosignNote(e.target.value)}
                    maxLength={240}
                  />
                  <input
                    type="date"
                    aria-label="Signing deadline (optional)"
                    title="Optional signing deadline"
                    value={cosignDeadline}
                    onChange={(e) => setCosignDeadline(e.target.value)}
                    style={{ minWidth: '9.5rem' }}
                  />
                  <Button type="submit" size="small" loading={cosignBusy} disabled={!cosignIdentifier.trim()}>
                    Request co-signature
                  </Button>
                </div>
              </form>
              {cosignRequests.length ? (
                <div className="document-list" style={{ marginTop: '0.75rem' }}>
                  {cosignRequests.map((req) => (
                    <div className="document-row" key={req.requestId}>
                      <div className="document-row-link" style={{ cursor: 'default' }}>
                        <Avatar name={req.signerName} src={req.signerAvatarUrl} small />
                        <div className="document-row-main">
                          <strong>
                            {req.signerName} <span style={{ fontWeight: 400, color: 'var(--mut)' }}>@{req.signerTag}</span>
                          </strong>
                          <span>
                            {req.status === 'signed' && req.signedAt
                              ? `Co-signed ${formatDate(req.signedAt, true)}`
                              : req.note || `Requested ${formatDate(req.createdAt, true)}`}
                            {req.expiresAt && req.status === 'pending' ? ` · Due ${formatDate(req.expiresAt)}` : ''}
                          </span>
                        </div>
                      </div>
                      <div className="document-row-actions">
                        <Status state={req.status === 'signed' ? 'ok' : req.status === 'pending' ? 'warning' : 'neutral'}>
                          {req.status}
                        </Status>
                        {req.status === 'pending' ? (
                          <>
                            <Button
                              variant="quiet"
                              size="small"
                              loading={remindingId === req.requestId}
                              onClick={() => void remindCosignRequest(req.requestId)}
                            >
                              Remind
                            </Button>
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() => void cancelCosignRequest(req.requestId)}
                              aria-label={`Cancel request for ${req.signerName}`}
                              title="Cancel request"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}
      {deleteOpen && version ? (
        <Modal
          title={`Delete Version ${version.versionNumber}`}
          onClose={() => !deleteBusy && setDeleteOpen(false)}
          footer={
            <>
              <Button variant="quiet" onClick={() => setDeleteOpen(false)} disabled={deleteBusy}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => void confirmDeleteVersion()} loading={deleteBusy}>
                <Trash2 size={15} /> Delete version
              </Button>
            </>
          }
        >
          <p>
            Permanently delete <strong>Version {version.versionNumber}</strong>? This removes its signed proof and wipes
            the stored file from Vault storage.
            {versions.length === 1 ? ' Because this is the only version, the document record will also be removed.' : ''}
          </p>
          {deleteError ? <Notice kind="error">{deleteError}</Notice> : null}
        </Modal>
      ) : null}
      {fresh.dialog}
    </>
  );
}

export function KeysPage() {
  const { activeOrgId, activeOrg } = useWorkspace();
  const state = useLoad(() => api.keys.mine(activeOrgId || undefined), [activeOrgId]);
  const keys = state.data?.keys || [];

  const keyGroups = useMemo(() => {
    const map = new Map<string, KeyVersion[]>();
    for (const k of keys) {
      const list = map.get(k.keyId) || [];
      list.push(k);
      map.set(k.keyId, list);
    }
    return Array.from(map.entries())
      .map(([keyId, versions]) => {
        const sorted = [...versions].sort((a, b) => b.keyVersion - a.keyVersion);
        const active = sorted.find((v) => v.status === 'active') || null;
        const latest = active || sorted[0];
        return {
          keyId,
          latest,
          active,
          versions: sorted,
        };
      })
      .sort((a, b) => {
        if (Boolean(a.active) !== Boolean(b.active)) return a.active ? -1 : 1;
        return +new Date(b.latest.createdAt) - +new Date(a.latest.createdAt);
      });
  }, [keys]);

  const activeCount = keyGroups.filter((g) => Boolean(g.active)).length;
  const [expandedKeyIds, setExpandedKeyIds] = useState<Record<string, boolean>>({});
  const [modal, setModal] = useState<'create' | 'edit' | 'rotate' | 'revoke' | null>(null);
  const [targetKey, setTargetKey] = useState<KeyVersion | null>(null);
  const [keyName, setKeyName] = useState('');
  const [keyTags, setKeyTags] = useState<string[]>([]);
  const [reason, setReason] = useState<'other' | 'suspected_compromise'>('other');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [publicBundle, setPublicBundle] = useState<any>(null);
  const [bundleBusy, setBundleBusy] = useState('');
  const [bundleError, setBundleError] = useState('');
  const fresh = useFreshAuth();
  const { notify } = useToast();

  function toggleExpanded(keyId: string) {
    setExpandedKeyIds((prev) => ({ ...prev, [keyId]: !prev[keyId] }));
  }

  function openCreateModal() {
    setTargetKey(null);
    setKeyName('');
    setKeyTags([]);
    setError('');
    setModal('create');
  }

  function openEditModal(key: KeyVersion) {
    setTargetKey(key);
    setKeyName(key.name || '');
    setKeyTags(key.tags || []);
    setError('');
    setModal('edit');
  }

  function openRotateModal(key: KeyVersion) {
    setTargetKey(key);
    setError('');
    setModal('rotate');
  }

  function openRevokeModal(key: KeyVersion) {
    setTargetKey(key);
    setReason('other');
    setError('');
    setModal('revoke');
  }

  async function inspectPublicBundle(key: KeyVersion) {
    const id = `${key.keyId}:${key.keyVersion}`;
    setBundleBusy(id);
    setBundleError('');
    try {
      setPublicBundle(await api.keys.public(key.keyId, key.keyVersion));
    } catch (cause) {
      setBundleError(errorMessage(cause));
    } finally {
      setBundleBusy('');
    }
  }

  async function perform() {
    setBusy(true);
    setError('');
    setMessage('');
    const runFresh = async () => {
      if (modal === 'create') {
        const cleanName = keyName.trim();
        await api.keys.create({
          ...(cleanName ? { name: cleanName } : {}),
          ...(keyTags.length ? { tags: keyTags } : {}),
          ...(activeOrgId ? { orgId: activeOrgId } : {}),
        });
        setMessage(`Created new active signing key${cleanName ? ` "${cleanName}"` : ''}.`);
        notify('New signing key created', 'success');
      }
      if (modal === 'rotate' && targetKey) {
        await api.keys.rotate(targetKey.keyId, activeOrgId || undefined);
        setMessage(
          `Rotated "${keyDisplayName(targetKey)}". A new version is now active and the previous version remains available for historical proofs.`,
        );
        notify('Signing key rotated', 'success');
      }
      if (modal === 'revoke' && targetKey) {
        await api.keys.revoke(reason, targetKey.keyId, activeOrgId || undefined);
        setMessage(`Revoked "${keyDisplayName(targetKey)}" and activated a replacement key version.`);
        notify('Signing key revoked and replaced', 'success');
      }
      state.reload();
      setModal(null);
      setTargetKey(null);
    };

    try {
      if (modal === 'edit' && targetKey) {
        await api.keys.update(targetKey.keyId, {
          name: keyName.trim(),
          tags: keyTags,
          ...(activeOrgId ? { orgId: activeOrgId } : {}),
        });
        setMessage(`Updated "${keyName.trim() || keyDisplayName(targetKey)}".`);
        notify('Signing key updated', 'success');
        state.reload();
        setModal(null);
        setTargetKey(null);
      } else {
        await fresh.run(runFresh);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SettingsSubNav />
      <PageHeading
        eyebrow={activeOrg ? `ORGANISATION KEYS · ${activeOrg.name.toUpperCase()}` : 'ACCOUNT SECURITY'}
        title="Signing keys"
        description="Click any signing key to inspect its versions, rotate keys safely, or view public verification bundles."
        action={
          <Button onClick={openCreateModal} disabled={state.busy}>
            <Plus size={16} />
            Create signing key
          </Button>
        }
      />
      {error ? <Notice kind="error">{error}</Notice> : null}
      {message ? <Notice kind="success">{message}</Notice> : null}
      {state.error ? <Notice kind="error">{state.error}</Notice> : null}
      {bundleError ? <Notice kind="error">{bundleError}</Notice> : null}

      <section className="dashboard-section">
        <div className="section-title-row">
          <div>
            <div className="eyebrow">KEY INVENTORY</div>
            <h2>
              {state.busy
                ? 'Your signing keys'
                : `${keyGroups.length} ${keyGroups.length === 1 ? 'signing key' : 'signing keys'}`}
            </h2>
          </div>
          {!state.busy && !state.error ? (
            <span className="list-count">
              {activeCount} active · {keys.length} total {keys.length === 1 ? 'version' : 'versions'}
            </span>
          ) : null}
        </div>

        {state.busy ? (
          <Spinner label="Loading signing keys" />
        ) : state.error ? null : keyGroups.length > 0 ? (
          <div className="key-group-list">
            {keyGroups.map(({ keyId, latest, active, versions }) => {
              const isOpen = Boolean(expandedKeyIds[keyId]);
              return (
                <article className={`key-group-card ${isOpen ? 'is-open' : ''}`} key={keyId}>
                  <button
                    type="button"
                    className="key-group-trigger"
                    aria-expanded={isOpen}
                    onClick={() => toggleExpanded(keyId)}
                  >
                    <div className="key-group-left">
                      <div className={`key-group-icon ${active ? 'is-active' : ''}`}>
                        <KeyRound size={18} />
                      </div>
                      <div className="key-group-title-wrap">
                        <div className="key-group-name-row">
                          <strong>{keyDisplayName(latest)}</strong>
                          {latest.tags?.map((tag) => (
                            <span key={tag} className="label-chip is-readonly">
                              {tag}
                            </span>
                          ))}
                        </div>
                        <div className="key-group-sub">
                          <code>{shortId(keyId)}</code>
                          <span>·</span>
                          <span>Ed25519</span>
                          <span>·</span>
                          <span>
                            {versions.length} {versions.length === 1 ? 'version' : 'versions'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="key-group-right">
                      <Status state={active ? 'ok' : latest.status === 'revoked' ? 'danger' : 'neutral'}>
                        {active
                          ? `Active · v${active.keyVersion.toString().padStart(2, '0')}`
                          : `${titleCase(latest.status)} · v${latest.keyVersion.toString().padStart(2, '0')}`}
                      </Status>
                      <ChevronDown size={17} className={`key-group-chevron ${isOpen ? 'is-open' : ''}`} />
                    </div>
                  </button>

                  {isOpen ? (
                    <div className="key-group-body">
                      <div className="key-group-toolbar">
                        <div className="key-group-id-bar">
                          <span>Full Key ID</span>
                          <code>{keyId}</code>
                          <CopyButton value={keyId} label="Copy key ID" toastMessage="Key ID copied" />
                        </div>
                        {active ? (
                          <div className="key-current-actions">
                            <Button variant="secondary" size="small" onClick={() => openEditModal(active)}>
                              <Pencil size={14} /> Edit
                            </Button>
                            <Button variant="secondary" size="small" onClick={() => openRotateModal(active)}>
                              <RefreshCw size={14} /> Rotate
                            </Button>
                            <Button variant="danger" size="small" onClick={() => openRevokeModal(active)}>
                              Revoke
                            </Button>
                          </div>
                        ) : null}
                      </div>

                      <div className="key-versions-list">
                        {versions.map((ver) => (
                          <div className="key-version-item" key={`${ver.keyId}-${ver.keyVersion}`}>
                            <div className="key-version-main">
                              <span className="key-version-pill">v{ver.keyVersion.toString().padStart(2, '0')}</span>
                              <Status
                                state={ver.status === 'active' ? 'ok' : ver.status === 'revoked' ? 'danger' : 'neutral'}
                              >
                                {titleCase(ver.status)}
                              </Status>
                              <div className="key-version-dates">
                                <span>Created {formatDate(ver.createdAt, true)}</span>
                                {ver.retiredAt ? <span>· Retired {formatDate(ver.retiredAt)}</span> : null}
                                {ver.revokedAt ? <span>· Revoked {formatDate(ver.revokedAt)}</span> : null}
                              </div>
                            </div>
                            <div className="key-version-actions">
                              {ver.publicKey ? <code className="key-preview">{ver.publicKey.slice(0, 22)}…</code> : null}
                              <Button
                                variant="secondary"
                                size="small"
                                onClick={() => inspectPublicBundle(ver)}
                                loading={bundleBusy === `${ver.keyId}:${ver.keyVersion}`}
                              >
                                Public bundle
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="No signing keys yet"
            description="Create a named Ed25519 signing key now, or Vault will issue one automatically when you sign your first document."
            icon={<KeyRound size={22} />}
            action={
              <Button onClick={openCreateModal}>
                <Plus size={16} /> Create signing key
              </Button>
            }
          />
        )}
      </section>

      {publicBundle ? (
        <Modal
          title="Public key bundle"
          onClose={() => setPublicBundle(null)}
          footer={
            <Button
              onClick={async () => {
                await navigator.clipboard.writeText(JSON.stringify(publicBundle, null, 2));
                notify('Public bundle JSON copied', 'success');
              }}
            >
              Copy bundle JSON
            </Button>
          }
        >
          <p>
            This public record contains the key material and certificate an external verifier uses to inspect
            signatures.
          </p>
          <pre className="public-bundle-pre">{JSON.stringify(publicBundle, null, 2)}</pre>
        </Modal>
      ) : null}

      {modal ? (
        <Modal
          title={
            modal === 'create'
              ? 'Create signing key'
              : modal === 'edit'
                ? 'Edit key name & tags'
                : modal === 'rotate'
                  ? `Rotate "${targetKey ? keyDisplayName(targetKey) : 'signing key'}"?`
                  : `Revoke "${targetKey ? keyDisplayName(targetKey) : 'active key'}"?`
          }
          onClose={() => {
            if (!busy) {
              setModal(null);
              setTargetKey(null);
            }
          }}
          footer={
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setModal(null);
                  setTargetKey(null);
                }}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button
                variant={modal === 'revoke' ? 'danger' : 'primary'}
                onClick={perform}
                loading={busy}
              >
                {modal === 'create'
                  ? 'Create key'
                  : modal === 'edit'
                    ? 'Save changes'
                    : modal === 'rotate'
                      ? 'Confirm rotation'
                      : 'Revoke and replace'}
              </Button>
            </>
          }
        >
          {modal === 'create' || modal === 'edit' ? (
            <div className="form-stack">
              <Field
                label="Key name"
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                maxLength={80}
                placeholder="e.g. Legal & Contracts, Finance Q4"
                hint="Shown across Vault when choosing a signing key and viewing history."
              />
              <LabelChipInput
                labels={keyTags}
                onChange={setKeyTags}
                label="Key tags (optional)"
                hint="Press Enter or comma to add up to 10 tags (e.g. legal, production, q4)."
              />
            </div>
          ) : modal === 'rotate' ? (
            <p>
              Vault will create a new active version for{' '}
              <strong>{targetKey ? keyDisplayName(targetKey) : 'this key'}</strong> and retire the current version.
              Existing signed proofs remain verifiable using their historical key.
            </p>
          ) : (
            <>
              <Notice kind="warning">
                Revoking <strong>{targetKey ? keyDisplayName(targetKey) : 'this key'}</strong> changes its online
                status immediately. Vault will create a replacement active version so future signing with this key can
                continue.
              </Notice>
              <div className="field">
                <label htmlFor="revoke-reason">Reason</label>
                <Select
                  id="revoke-reason"
                  value={reason}
                  onChange={(val) => setReason(val as typeof reason)}
                  options={[
                    { value: 'other', label: 'Other / routine rotation' },
                    { value: 'suspected_compromise', label: 'Suspected compromise' },
                  ]}
                />
              </div>
            </>
          )}
        </Modal>
      ) : null}
      {fresh.dialog}
    </>
  );
}

export function ProfilePage() {
  const { user, updateUser, signOutAll, changePassword: changeAccountPassword } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(user?.name || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpSendBusy, setOtpSendBusy] = useState(false);
  const [otpVerifyBusy, setOtpVerifyBusy] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [resendSecondsLeft, setResendSecondsLeft] = useState(0);
  const [expiresSecondsLeft, setExpiresSecondsLeft] = useState(0);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [avatarStudioOpen, setAvatarStudioOpen] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);

  const [totpSetup, setTotpSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [totpDisablePw, setTotpDisablePw] = useState('');
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpError, setTotpError] = useState('');
  const { notify } = useToast();

  async function startTotpSetup() {
    setTotpBusy(true);
    setTotpError('');
    try {
      const res = await api.auth.setupTotp();
      setTotpSetup(res);
      setTotpCode('');
    } catch (cause) {
      setTotpError(errorMessage(cause, 'Could not start 2FA setup.'));
    } finally {
      setTotpBusy(false);
    }
  }

  async function confirmTotpEnable(event: React.FormEvent) {
    event.preventDefault();
    setTotpBusy(true);
    setTotpError('');
    try {
      const res = await api.auth.enableTotp(totpCode.trim());
      updateUser(res.user);
      setTotpSetup(null);
      setTotpCode('');
      notify('Two-factor authentication enabled', 'success');
    } catch (cause) {
      setTotpError(errorMessage(cause, 'Invalid authenticator code.'));
    } finally {
      setTotpBusy(false);
    }
  }

  async function handleDisableTotp(event: React.FormEvent) {
    event.preventDefault();
    setTotpBusy(true);
    setTotpError('');
    try {
      const res = await api.auth.disableTotp(totpDisablePw);
      updateUser(res.user);
      setTotpDisablePw('');
      notify('Two-factor authentication disabled', 'success');
    } catch (cause) {
      setTotpError(errorMessage(cause, 'Could not disable 2FA.'));
    } finally {
      setTotpBusy(false);
    }
  }

  useEffect(() => {
    if (resendSecondsLeft <= 0 && expiresSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setResendSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setExpiresSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendSecondsLeft > 0, expiresSecondsLeft > 0]);

  async function handleAvatarChange(file: File | null) {
    if (!file) return;
    setAvatarBusy(true);
    setAvatarError('');
    try {
      const res = await api.users.uploadAvatar(file);
      updateUser(res.user);
      setAvatarStudioOpen(false);
      notify('Avatar updated', 'success');
    } catch (cause) {
      setAvatarError(errorMessage(cause, 'Could not upload avatar.'));
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleAvatarRemove() {
    setAvatarBusy(true);
    setAvatarError('');
    try {
      const res = await api.users.deleteAvatar();
      updateUser(res.user);
      notify('Avatar removed', 'success');
    } catch (cause) {
      setAvatarError(errorMessage(cause, 'Could not remove avatar.'));
    } finally {
      setAvatarBusy(false);
    }
  }

  async function sendOtp() {
    setOtpSendBusy(true);
    setOtpError('');
    try {
      const res = await api.auth.sendVerificationOtp();
      setOtpSent(true);
      setResendSecondsLeft(60);
      setExpiresSecondsLeft(res.expiresInSeconds || 600);
      notify('Verification code sent to your email', 'success');
    } catch (cause) {
      const msg = errorMessage(cause, 'Could not send verification code.');
      const waitMatch = msg.match(/wait\s+(\d+)s/i);
      if (waitMatch) {
        setResendSecondsLeft(Number(waitMatch[1]));
      }
      setOtpError(msg);
    } finally {
      setOtpSendBusy(false);
    }
  }

  async function verifyOtp(event: React.FormEvent) {
    event.preventDefault();
    setOtpVerifyBusy(true);
    setOtpError('');
    try {
      const res = await api.auth.confirmVerificationOtp(otp.trim());
      updateUser(res.user);
      setOtp('');
      setOtpSent(false);
      setResendSecondsLeft(0);
      setExpiresSecondsLeft(0);
      notify('Email verified', 'success');
    } catch (cause) {
      setOtpError(errorMessage(cause, 'Could not verify code.'));
    } finally {
      setOtpVerifyBusy(false);
    }
  }

  useEffect(() => {
    setName(user?.name || '');
  }, [user]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await api.users.updateMe(name.trim());
      updateUser(result.user);
      setSuccess('Your profile name has been updated.');
      notify('Profile updated', 'success');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    setPwError('');
    setPwSuccess('');
    if (newPassword !== confirmPassword) {
      setPwError('The new passwords do not match.');
      return;
    }
    setPwBusy(true);
    try {
      await changeAccountPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSuccess('Password updated. Other sessions have been signed out.');
      notify('Password updated', 'success');
    } catch (cause) {
      setPwError(errorMessage(cause));
    } finally {
      setPwBusy(false);
    }
  }

  async function endAllSessions() {
    setPwBusy(true);
    setPwError('');
    try {
      await signOutAll();
      navigate('/login', { replace: true });
    } catch (cause) {
      setPwError(errorMessage(cause));
    } finally {
      setPwBusy(false);
      setShowConfirm(false);
    }
  }

  return (
    <>
      <SettingsSubNav />
      <section className="workspace-hero-card">
        <div className="workspace-hero-left">
          <Avatar name={user?.name || 'Vault'} src={user?.avatarUrl} size={56} />
          <div className="workspace-hero-copy">
            <div className="workspace-hero-badges">
              <span className="eyebrow">ACCOUNT &amp; SECURITY</span>
              <Status state={user?.isVerified ? 'ok' : 'warning'}>
                {user?.isVerified ? 'Email verified' : 'Email unverified'}
              </Status>
            </div>
            <h1>{user?.name || 'Your profile'}</h1>
            <p>
              @{user?.tag} · {user?.email}
            </p>
          </div>
        </div>
        <div className="workspace-hero-actions">
          <Button
            variant="secondary"
            size="small"
            onClick={() => {
              setAvatarError('');
              setAvatarStudioOpen(true);
            }}
          >
            Customize avatar
          </Button>
          {user?.avatarUrl ? (
            <Button variant="quiet" size="small" onClick={() => void handleAvatarRemove()} loading={avatarBusy}>
              Remove
            </Button>
          ) : null}
        </div>
      </section>
      {avatarError ? <Notice kind="error">{avatarError}</Notice> : null}

      {!user?.isVerified ? (
        <section className="profile-verify-card" aria-label="Email verification">
          <div className="profile-verify-head">
            <div>
              <div className="eyebrow">EMAIL VERIFICATION</div>
              <h2>Verify your email address</h2>
              <p>
                Enter the 6-digit code sent to <strong>{user?.email}</strong> to verify your account for co-signing and
                organisation invites.
              </p>
            </div>
          </div>
          <form className="profile-verify-form" onSubmit={verifyOtp}>
            <Field
              label="6-digit verification code"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              maxLength={6}
              required
            />
            <div className="profile-verify-actions">
              <Button type="submit" loading={otpVerifyBusy} disabled={otp.trim().length !== 6}>
                Verify email
              </Button>
              <Button
                variant="secondary"
                onClick={() => void sendOtp()}
                loading={otpSendBusy}
                disabled={resendSecondsLeft > 0}
              >
                {resendSecondsLeft > 0
                  ? `Resend code (${resendSecondsLeft}s)`
                  : otpSent
                    ? 'Resend code'
                    : 'Send code'}
              </Button>
            </div>
          </form>
          {otpError ? <Notice kind="error">{otpError}</Notice> : null}
          {otpSent ? (
            <Notice kind={expiresSecondsLeft > 0 ? 'success' : 'warning'}>
              {expiresSecondsLeft > 0 ? (
                <>
                  Code sent. Expires in{' '}
                  <strong>
                    {String(Math.floor(expiresSecondsLeft / 60)).padStart(2, '0')}:
                    {String(expiresSecondsLeft % 60).padStart(2, '0')}
                  </strong>
                  .
                </>
              ) : (
                'Your verification code has expired. Request a new code above.'
              )}
            </Notice>
          ) : null}
        </section>
      ) : null}

      <div className="profile-sections">
        <section className="profile-section-row">
          <div className="profile-section-meta">
            <div className="eyebrow">IDENTITY</div>
            <h2>Public profile</h2>
            <p>How your name and handle appear on signed documents, proof records, and team co-signatures.</p>
          </div>
          <div className="settings-panel">
            <form className="form-stack" onSubmit={submit}>
              <Field
                label="Display name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={100}
              />
              <div className="profile-readonly-grid">
                <Field label="Vault tag" value={`@${user?.tag || ''}`} disabled />
                <Field label="Email address" value={user?.email || ''} disabled />
              </div>
              {error ? <Notice kind="error">{error}</Notice> : null}
              {success ? <Notice kind="success">{success}</Notice> : null}
              <div>
                <Button type="submit" loading={busy} disabled={!name.trim() || name.trim() === user?.name}>
                  Save changes
                </Button>
              </div>
            </form>
          </div>
        </section>

        <section className="profile-section-row">
          <div className="profile-section-meta">
            <div className="eyebrow">PREFERENCES</div>
            <h2>Appearance</h2>
            <p>Choose how Vault looks in this browser. System follows your OS color scheme automatically.</p>
          </div>
          <div className="settings-panel">
            <div className="field">
              <label>Color theme</label>
              <ThemeSegmentedControl />
            </div>
          </div>
        </section>

        <section className="profile-section-row" id="security">
          <div className="profile-section-meta">
            <div className="eyebrow">PASSWORD &amp; ACCESS</div>
            <h2>Change password</h2>
            <p>Use a strong, unique password. Updating your password keeps this browser signed in and logs out all other devices.</p>
          </div>
          <div className="settings-panel">
            <form className="form-stack" onSubmit={changePassword}>
              <Field
                label="Current password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
              <div className="profile-readonly-grid">
                <Field
                  label="New password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={8}
                  maxLength={128}
                  required
                />
                <Field
                  label="Confirm new password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
              <small className="field-hint">8–128 characters, with a letter, a number and a special character.</small>
              {pwError ? <Notice kind="error">{pwError}</Notice> : null}
              {pwSuccess ? <Notice kind="success">{pwSuccess}</Notice> : null}
              <div>
                <Button type="submit" loading={pwBusy}>
                  Update password
                </Button>
              </div>
            </form>
          </div>
        </section>

        <section className="profile-section-row">
          <div className="profile-section-meta">
            <div className="eyebrow">TWO-FACTOR AUTHENTICATION</div>
            <h2>Authenticator app (TOTP)</h2>
            <p>Require a 6-digit code from Google Authenticator, 1Password, or Authy when signing in.</p>
          </div>
          <div className="settings-panel">
            {user?.totpEnabled ? (
              <form className="form-stack" onSubmit={handleDisableTotp}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <Status state="ok">2FA enabled</Status>
                  <span style={{ fontSize: '0.82rem', color: 'var(--mut)' }}>Protected with authenticator app</span>
                </div>
                <Field
                  label="Confirm password to disable 2FA"
                  type="password"
                  value={totpDisablePw}
                  onChange={(e) => setTotpDisablePw(e.target.value)}
                  required
                />
                {totpError ? <Notice kind="error">{totpError}</Notice> : null}
                <div>
                  <Button type="submit" variant="danger" loading={totpBusy} disabled={!totpDisablePw}>
                    Disable 2FA
                  </Button>
                </div>
              </form>
            ) : totpSetup ? (
              <form className="form-stack" onSubmit={confirmTotpEnable}>
                <div className="totp-setup-box">
                  <span>1. Add this setup key to your authenticator app:</span>
                  <div className="totp-secret-row">
                    <code>{totpSetup.secret}</code>
                    <CopyButton value={totpSetup.secret} label="Copy setup key" toastMessage="Setup key copied" />
                  </div>
                  <a href={totpSetup.otpauthUri} className="inline-action">
                    Open in authenticator app →
                  </a>
                </div>
                <Field
                  label="2. Enter 6-digit verification code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  maxLength={6}
                  required
                />
                {totpError ? <Notice kind="error">{totpError}</Notice> : null}
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <Button type="submit" loading={totpBusy} disabled={totpCode.trim().length !== 6}>
                    Enable 2FA
                  </Button>
                  <Button variant="quiet" onClick={() => setTotpSetup(null)} disabled={totpBusy}>
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <div className="form-stack">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <Status state="neutral">Not enabled</Status>
                  <Button variant="secondary" size="small" onClick={() => void startTotpSetup()} loading={totpBusy}>
                    Set up authenticator
                  </Button>
                </div>
                {totpError ? <Notice kind="error">{totpError}</Notice> : null}
              </div>
            )}
          </div>
        </section>

        <section className="profile-section-row">
          <div className="profile-section-meta">
            <div className="eyebrow">ALL DEVICES</div>
            <h2>Session control</h2>
            <p>End every active Vault session across all browsers, or inspect and revoke individual devices.</p>
          </div>
          <div className="settings-panel danger-panel">
            <h3 className="danger-panel-title">Sign out everywhere</h3>
            <p className="danger-panel-copy">
              Clears your current session and signs you out on every device. You will need to sign in again.
            </p>
            <div className="danger-panel-actions">
              <Button variant="danger" onClick={() => setShowConfirm(true)}>
                <XCircle size={16} /> Sign out all sessions
              </Button>
              <Link className="text-link" to="/app/settings/sessions">
                Manage active sessions <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </section>
      </div>

      {showConfirm ? (
        <Modal
          title="End all sessions?"
          onClose={() => setShowConfirm(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setShowConfirm(false)} disabled={pwBusy}>
                Cancel
              </Button>
              <Button variant="danger" onClick={endAllSessions} loading={pwBusy}>
                End all sessions
              </Button>
            </>
          }
        >
          <Notice kind="warning">
            This signs you out on every device and clears the current browser session.
          </Notice>
        </Modal>
      ) : null}

      {avatarStudioOpen ? (
        <AvatarStudioModal
          userName={user?.name || 'Vault'}
          busy={avatarBusy}
          error={avatarError}
          onClose={() => setAvatarStudioOpen(false)}
          onSave={handleAvatarChange}
        />
      ) : null}
    </>
  );
}

export function SessionsPage() {
  const state = useLoad(() => api.auth.sessions(), []);
  const { signOut, reauthenticate } = useAuth();
  const navigate = useNavigate();
  const sessions = state.data?.sessions || [];
  const [selected, setSelected] = useState<ActiveSession | null>(null);
  const [confirmCurrentLogout, setConfirmCurrentLogout] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthError, setReauthError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { notify } = useToast();

  const currentSession = sessions.find((session) => session.current);
  const suspiciousSessions = sessions.filter((session) => session.suspicious);
  const longSessions = sessions.filter((session) => session.remember);

  async function submitReauth(event: React.FormEvent) {
    event.preventDefault();
    setReauthError('');
    setBusy(true);
    try {
      await reauthenticate(reauthPassword);
      setReauthOpen(false);
      setReauthPassword('');
      notify('Session re-authenticated and rotated', 'success');
      state.reload();
    } catch (cause) {
      setReauthError(errorMessage(cause, 'Re-authentication failed.'));
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      await api.auth.revokeSession(selected.ref);
      setSelected(null);
      notify('Session revoked', 'success');
      state.reload();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function logoutCurrent() {
    setBusy(true);
    setError('');
    try {
      await signOut();
      setConfirmCurrentLogout(false);
      navigate('/login', { replace: true });
    } catch (cause) {
      setError(
        `${errorMessage(cause, 'Vault could not confirm sign-out.')} This session is still active; retry when the backend is reachable.`,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SettingsSubNav />
      <PageHeading
        eyebrow="ACCOUNT SECURITY"
        title="Active sessions"
        description="Review the browsers signed in to your Vault account. Revoke devices you no longer recognize."
        action={
          <Button variant="secondary" onClick={state.reload} disabled={state.busy}>
            <RefreshCw size={15} /> Refresh sessions
          </Button>
        }
      />
      {error ? <Notice kind="error">{error}</Notice> : null}
      {state.error ? (
        <Notice kind="error">
          {state.error}{' '}
          <button type="button" className="inline-action" onClick={state.reload}>
            Retry
          </button>
        </Notice>
      ) : null}

      {!state.busy && !state.error ? (
        <section className="session-summary" aria-label="Session summary">
          <div>
            <strong>{sessions.length}</strong>
            <span>Active {sessions.length === 1 ? 'session' : 'sessions'}</span>
          </div>
          <div>
            <strong>{sessions.filter((session) => !session.remember).length}</strong>
            <span>Short sessions</span>
          </div>
          <div>
            <strong>{longSessions.length}</strong>
            <span>Long sessions</span>
          </div>
          <div>
            <strong>{suspiciousSessions.length}</strong>
            <span>Require re-authentication</span>
          </div>
        </section>
      ) : null}

      {!state.error && suspiciousSessions.length > 0 ? (
        <Notice kind="warning">
          {suspiciousSessions.length === 1
            ? 'One session has been flagged because its browser or operating-system fingerprint changed. Re-authentication is required before signing or key operations.'
            : `${suspiciousSessions.length} sessions have been flagged because their browser or operating-system fingerprints changed. Re-authentication is required before signing or key operations.`}
          {currentSession?.suspicious ? (
            <div style={{ marginTop: '0.6rem' }}>
              <Button size="small" onClick={() => { setReauthError(''); setReauthPassword(''); setReauthOpen(true); }}>
                Re-authenticate this session
              </Button>
            </div>
          ) : null}
        </Notice>
      ) : null}

      {state.busy ? (
        <Spinner label="Loading active sessions from Vault" />
      ) : state.error ? null : sessions.length ? (
        <div className="session-list">
          {sessions.map((session) => (
            <article
              className={`session-row ${session.current ? 'session-row-current' : ''}`}
              key={session.ref}
            >
              <div className="session-device">
                <div className="session-device-icon">
                  <Wifi size={18} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <strong>{browserLabel(session.userAgent)}</strong>
                  <span>{session.userAgent || 'Unknown browser / device'}</span>
                </div>
              </div>
              <div className="session-info">
                <span>IP address</span>
                <strong>{session.ip || 'Unknown'}</strong>
              </div>
              <div className="session-info">
                <span>Created</span>
                <strong>{formatDate(session.createdAt, true)}</strong>
              </div>
              <div className="session-info">
                <span>Expires</span>
                <strong>{formatDate(session.expiresAt, true)}</strong>
              </div>
              <div className="session-state">
                {session.current ? <Status state="ok">This device</Status> : <Status state="neutral">Active</Status>}
                <small>{session.remember ? 'Long session' : 'Short session'}</small>
                {session.suspicious ? <Status state="warning">Re-auth required</Status> : null}
                {session.current ? (
                  <Button variant="quiet" size="small" onClick={() => setConfirmCurrentLogout(true)}>
                    <LogOut size={14} /> Sign out
                  </Button>
                ) : (
                  <Button variant="quiet" size="small" onClick={() => setSelected(session)}>
                    Revoke
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState title="No active sessions" description="Vault did not return any active sessions for this account." />
      )}

      {!state.busy && !state.error && sessions.length > 0 && !currentSession ? (
        <Notice kind="warning">
          Vault returned active sessions but did not mark this browser as the current session. Refresh before revoking
          anything.
        </Notice>
      ) : null}
      {currentSession ? (
        <p className="session-footnote">
          This browser is the current session. Signing out here ends this session; revoking another session does not
          affect this browser.
        </p>
      ) : null}

      {selected ? (
        <Modal
          title="Revoke this session?"
          onClose={() => setSelected(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setSelected(null)} disabled={busy}>
                Cancel
              </Button>
              <Button variant="danger" onClick={revoke} loading={busy}>
                Revoke session
              </Button>
            </>
          }
        >
          <p>This browser session will lose access to Vault. Its owner will need to sign in again.</p>
          <div className="detail-row">
            <span>Browser</span>
            <strong>{browserLabel(selected.userAgent)}</strong>
          </div>
          <div className="detail-row">
            <span>IP address</span>
            <strong>{selected.ip}</strong>
          </div>
          <div className="detail-row">
            <span>Session type</span>
            <strong>{selected.remember ? 'Long session' : 'Short session'}</strong>
          </div>
          <div className="detail-row">
            <span>Expires</span>
            <strong>{formatDate(selected.expiresAt, true)}</strong>
          </div>
        </Modal>
      ) : null}

      {confirmCurrentLogout ? (
        <Modal
          title="Sign out this device?"
          onClose={() => setConfirmCurrentLogout(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmCurrentLogout(false)} disabled={busy}>
                Cancel
              </Button>
              <Button variant="danger" onClick={logoutCurrent} loading={busy}>
                Sign out
              </Button>
            </>
          }
        >
          <p>
            This ends the session in this browser and returns you to the sign-in screen. Your other active sessions
            remain signed in.
          </p>
        </Modal>
      ) : null}

      {reauthOpen ? (
        <Modal
          title="Re-authenticate this session"
          onClose={() => { if (!busy) setReauthOpen(false); }}
          footer={
            <>
              <Button variant="secondary" onClick={() => setReauthOpen(false)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" form="session-reauth-form" loading={busy}>
                Confirm password
              </Button>
            </>
          }
        >
          <p>Confirm your current password to clear the suspicious session flag and rotate your session cookie.</p>
          <form id="session-reauth-form" onSubmit={submitReauth} className="form-stack">
            <Field
              label="Current password"
              type="password"
              autoComplete="current-password"
              value={reauthPassword}
              onChange={(e) => setReauthPassword(e.target.value)}
              required
            />
            {reauthError ? <Notice kind="error">{reauthError}</Notice> : null}
          </form>
        </Modal>
      ) : null}
    </>
  );
}
