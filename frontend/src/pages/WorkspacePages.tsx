import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  FileCheck2,
  FilePlus2,
  FileText,
  KeyRound,
  Link2,
  LogOut,
  Pencil,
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
import { api, type ActiveSession, type DocumentVersion, type KeyVersion, type OrgMember, type ProofBundle, type SignatureRequest, type VaultDocument } from '../lib/api';
import { browserLabel, errorMessage, formatBytes, formatDate, shortId, titleCase } from '../lib/format';
import { Avatar, Button, CopyButton, EmptyState, Field, LabelChipInput, Modal, Notice, PageHeading, Spinner, Status } from '../components/UI';
import { ThemeSegmentedControl } from '../components/ThemeToggle';
import { PdfEvidenceViewer } from '../components/PdfEvidenceViewer';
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
  const health = useLoad<any>(() => api.health(), []);

  const documents = docs.data?.documents || [];
  const latest = useMemo(
    () => [...documents].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)).slice(0, 5),
    [documents],
  );
  const activeKeys = (keysState.data?.keys || []).filter((k) => k.status === 'active');
  const activeKey = activeKeys[0];
  const dependencies = health.data?.checks ? (Object.entries(health.data.checks) as [string, any][]) : [];
  const allUp = health.data?.status === 'ok';

  return (
    <>
      <PageHeading
        eyebrow={activeOrg ? `ORGANISATION · ${activeOrg.name.toUpperCase()}` : 'WORKSPACE'}
        title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}, ${user?.name?.split(' ')[0] || 'there'}.`}
        description={
          activeOrg
            ? `Shared documents and proof records for ${activeOrg.name}.`
            : 'Your documents, signatures and proof records in one place.'
        }
        action={
          <Link className="button button-primary" to="/app/documents/new">
            <Plus size={16} /> Sign a PDF
          </Link>
        }
      />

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
            {docs.error
              ? 'Could not load document count'
              : documents.length === 1
                ? '1 record in your library'
                : `${documents.length} records in your library`}
          </div>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span>{activeKeys.length > 1 ? 'Signing keys' : 'Signing key'}</span>
            <KeyRound size={16} />
          </div>
          <div className="stat-card-value" style={{ fontSize: activeKeys.length === 1 ? '1.35rem' : undefined }}>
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
                {activeKeys.length > 1
                  ? `${activeKeys.slice(0, 2).map(keyDisplayName).join(', ')}${activeKeys.length > 2 ? ` +${activeKeys.length - 2}` : ''}`
                  : 'Ed25519 active'}{' '}
                · <Link className="inline-action" to="/app/settings/keys">Manage keys</Link>
              </>
            ) : (
              <>
                Auto-created on first sign · <Link className="inline-action" to="/app/settings/keys">Create now</Link>
              </>
            )}
          </div>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span>Service health</span>
            <Status state={health.busy ? 'neutral' : allUp ? 'ok' : 'warning'}>
              {health.busy ? 'Checking' : allUp ? 'Healthy' : health.data?.status === 'degraded' ? 'Degraded' : 'Down'}
            </Status>
          </div>
          <div className="dependency-pills">
            {dependencies.length ? (
              dependencies.map(([name, value]) => (
                <span key={name} className={`dependency-pill ${value.status === 'up' ? 'is-up' : 'is-down'}`}>
                  {value.status === 'up' ? '●' : '○'} {titleCase(name)}
                </span>
              ))
            ) : (
              <span className="stat-card-sub">{health.busy ? 'Checking dependencies…' : 'Status unavailable'}</span>
            )}
          </div>
        </article>
      </section>

      <section className="dashboard-section">
        <div className="section-title-row">
          <div>
            <div className="eyebrow">RECENT RECORDS</div>
            <h2>Your latest documents</h2>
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
            description="The first signed PDF becomes the start of your document history."
            icon={<FileText size={22} />}
            action={
              <Link className="button button-primary" to="/app/documents/new">
                <Plus size={16} /> Sign your first PDF
              </Link>
            }
          />
        )}
      </section>

      <section className="dashboard-bottom">
        <div className="dashboard-note">
          <div className="note-icon">
            <CheckCircle2 size={19} />
          </div>
          <div>
            <h3>Evidence stays with the version</h3>
            <p>
              Each signed version has its own proof record. A later upload creates a new version rather than rewriting
              the old one.
            </p>
          </div>
        </div>
        <Link to="/verify" className="quick-action-link">
          <FileCheck2 size={20} />
          <span>
            <strong>Verify a document</strong>
            <small>Check a candidate PDF against a proof record.</small>
          </span>
          <ArrowUpRight size={17} />
        </Link>
      </section>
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
  const { activeOrgId, activeOrg } = useWorkspace();
  const { data, busy, error, reload } = useLoad(() => api.documents.list(activeOrgId || undefined), [activeOrgId]);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'updated_desc' | 'updated_asc' | 'name_asc' | 'versions_desc'>('updated_desc');
  const [deleteTarget, setDeleteTarget] = useState<VaultDocument | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const fresh = useFreshAuth();
  const { notify } = useToast();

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
          <select
            aria-label="Sort documents"
            className="sort-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          >
            <option value="updated_desc">Recently updated</option>
            <option value="updated_asc">Oldest updated</option>
            <option value="name_asc">Name (A–Z)</option>
            <option value="versions_desc">Most versions</option>
          </select>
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
        <div className="document-list">
          {filtered.map((document) => (
            <DocumentRow key={document.documentId} document={document} onDelete={setDeleteTarget} />
          ))}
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

  function chooseFile(next: File | null) {
    setError('');
    setRejection(null);
    if (!next) {
      setFile(null);
      return;
    }
    if (next.type !== 'application/pdf' && !next.name.toLowerCase().endsWith('.pdf')) {
      setFile(null);
      setError('Vault accepts PDF files only.');
      return;
    }
    if (next.size > maxUploadBytes) {
      setFile(null);
      setError(`This file exceeds the current ${sizeLimitMb} MB upload setting.`);
      return;
    }
    setFile(next);
    if (mode === 'new' && !displayName.trim()) {
      setDisplayName(next.name.replace(/\.pdf$/i, ''));
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setRejection(null);
    if (!file) {
      setError('Choose a PDF to continue.');
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Vault accepts PDF files only.');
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
    'unsupported-media-type': 'This file is not recognized as a supported PDF.',
    encrypted: 'This PDF is encrypted or password-protected.',
    'xfa-form': 'XFA forms are not supported.',
    'javascript-or-launch-action': 'The PDF contains a prohibited JavaScript or launch action.',
    'existing-signature': 'This PDF already contains a digital signature.',
    'malformed-or-unrecoverable': 'Vault could not safely parse this PDF.',
    'limits-exceeded': 'This PDF exceeded a configured processing limit.',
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
              ? `Choose a PDF to create a shared signed record in ${activeOrg.name}.`
              : 'Choose a PDF to create a signed document record.'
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

          {mode === 'new' ? (
            <Field
              label="Document name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={200}
              required
              placeholder="e.g. Service agreement"
              hint="This name identifies the document in your Vault library."
            />
          ) : (
            <div className="field">
              <label htmlFor="existing-document-select">Target document</label>
              <select
                id="existing-document-select"
                value={selectedDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                required
              >
                <option value="">Select a document…</option>
                {documents.map((doc) => (
                  <option key={doc.documentId} value={doc.documentId}>
                    {doc.displayName} (v{doc.latestVersionNumber})
                  </option>
                ))}
              </select>
              <small className="field-hint">
                Appends an immutable new version to this document's history.
              </small>
            </div>
          )}

          <div className="field">
            <label htmlFor="pdf-file">PDF file</label>
            <label
              className={`drop-zone ${file ? 'has-file' : ''} ${dragging ? 'is-dragging' : ''}`}
              htmlFor="pdf-file"
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                chooseFile(event.dataTransfer.files?.[0] || null);
              }}
            >
              <UploadCloud size={25} />
              <strong>{file ? file.name : 'Choose a PDF to sign'}</strong>
              <span>
                {file
                  ? `${formatBytes(file.size)} · ready to upload`
                  : `Drop a PDF here or browse · up to ${sizeLimitMb} MB`}
              </span>
              <input
                id="pdf-file"
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => chooseFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          <LabelChipInput labels={labels} onChange={setLabels} />

          {activeKeys.length > 0 ? (
            <div className="field">
              <label htmlFor="signing-key-select">Signing key</label>
              <select
                id="signing-key-select"
                value={selectedKeyId}
                onChange={(e) => setSelectedKeyId(e.target.value)}
              >
                {activeKeys.map((k) => (
                  <option key={k.keyId} value={k.keyId}>
                    {keyDisplayName(k)}
                    {k.tags?.length ? ` (${k.tags.join(', ')})` : ''}
                  </option>
                ))}
              </select>
              <small className="field-hint">
                Choose which active Ed25519 key signs this document proof.{' '}
                <Link className="inline-action" to="/app/settings/keys">
                  Manage keys
                </Link>
              </small>
            </div>
          ) : null}

          <div className="upload-requirements">
            <div>
              <CheckCircle2 size={16} />
              <span>PDF preflight before signing</span>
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
              <strong>PDF was not accepted: {titleCase(rejection.reason)}</strong>
              <br />
              {rejectionText[rejection.reason] || rejection.detail || 'This file did not pass preflight.'}
            </Notice>
          ) : null}

          <Button
            type="submit"
            block
            loading={busy}
            disabled={!file || (mode === 'new' ? !displayName.trim() : !selectedDocId)}
          >
            Sign PDF <ArrowRight size={16} />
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
                <p>Vault checks that your PDF is readable and free of passwords, scripts, or conflicting signatures.</p>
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
      <PageHeading
        eyebrow="DOCUMENT HISTORY"
        title={newest ? documentName : 'Document details'}
        description="Versions are kept as separate signed records. The history is append-only."
        action={
          <>
            <Button
              variant="danger"
              onClick={() => {
                setDeleteError('');
                setDeleteDocOpen(true);
              }}
            >
              <Trash2 size={16} /> Delete document
            </Button>
            <Link className="button button-primary" to={`/app/documents/new?documentId=${documentId}`}>
              <Plus size={16} /> Add version
            </Link>
          </>
        }
      />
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
            <span className="record-muted">NEWEST FIRST</span>
          </div>
          <div className="version-timeline">
            {versions.map((version, index) => (
              <article className="version-timeline-item" key={version.versionId}>
                <div className="timeline-marker">{index === 0 ? <Check size={14} /> : version.versionNumber}</div>
                <div className="version-timeline-content">
                  <div className="version-title-line">
                    <h3>Version {version.versionNumber}</h3>
                    {index === 0 ? <Status state="ok">Latest version</Status> : null}
                    {version.profileDowngraded ? <Status state="warning">Strict profile</Status> : null}
                    {version.labels?.map((lbl) => (
                      <span key={lbl} className="label-chip is-readonly">
                        {lbl}
                      </span>
                    ))}
                  </div>
                  <span className="version-date">{formatDate(version.createdAt, true)}</span>
                  <div className="version-meta">
                    <span>{formatBytes(version.sizeBytes)}</span>
                    <span>{titleCase(version.profile)}</span>
                    <span>{version.storageAvailable ? 'Original available' : 'Original unavailable'}</span>
                  </div>
                  <div className="version-hash">
                    <span>SHA-256</span>
                    <code>{version.sha256}</code>
                    <CopyButton value={version.sha256} label="Copy SHA-256" toastMessage="SHA-256 hash copied" />
                  </div>
                  <div className="version-hash">
                    <span>VERIFY LINK</span>
                    <code style={{ flex: 1, minWidth: 0, wordBreak: 'break-all' }}>
                      {`${window.location.origin}/verify/${documentId}/${version.versionId}`}
                    </code>
                    <CopyButton
                      value={`${window.location.origin}/verify/${documentId}/${version.versionId}`}
                      label="Copy verification link"
                      toastMessage="Verification link copied"
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                    <Link className="text-link" to={`/app/documents/${documentId}/versions/${version.versionId}`}>
                      Open version <ArrowRight size={15} />
                    </Link>
                    <Link className="text-link" to={`/verify/${documentId}/${version.versionId}`}>
                      Verify candidate <ArrowRight size={15} />
                    </Link>
                    <Link className="text-link" to={`/proof/${documentId}/${version.versionId}`}>
                      Public proof <ArrowUpRight size={15} />
                    </Link>
                    <button
                      type="button"
                      className="text-link"
                      style={{ color: 'var(--danger)' }}
                      onClick={() => {
                        setDeleteError('');
                        setDeleteVersionTarget(version);
                      }}
                    >
                      <Trash2 size={15} /> Delete version
                    </button>
                  </div>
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
            {versions.length === 1 ? 'version' : 'versions'}? This removes all signed proofs and wipes the stored PDFs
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
            proof and wipes the stored PDF from Vault storage.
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
  const [cosignBusy, setCosignBusy] = useState(false);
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
    Promise.all([api.documents.versions(documentId), api.documents.proof(documentId, versionId)])
      .then(async ([v, p]) => {
        if (!live) return;
        setVersions(v.versions);
        setProof(p);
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
      anchor.download = `${documentId}-v${version?.versionNumber || '1'}.pdf`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      notify('Original PDF downloaded', 'success');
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
      });
      setCosignRequests((prev) => [...prev, res.request]);
      setCosignIdentifier('');
      setCosignNote('');
      notify('Co-signature request sent', 'success');
    } catch (cause) {
      notify(errorMessage(cause, 'Could not send co-signature request.'), 'error');
    } finally {
      setCosignBusy(false);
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
      <PageHeading
        eyebrow="SIGNED VERSION"
        title={`Version ${version?.versionNumber ?? ''}`}
        description="The file fingerprint and proof are specific to this version."
        action={
          <>
            {proof ? (
              <Button variant="secondary" onClick={downloadProofJson}>
                <ArrowDownToLine size={16} /> Proof JSON
              </Button>
            ) : null}
            <Button onClick={download} loading={downloadBusy} disabled={!version?.storageAvailable}>
              <ArrowDownToLine size={16} /> Download PDF
            </Button>
            {version ? (
              <Button
                variant="danger"
                onClick={() => {
                  setDeleteError('');
                  setDeleteOpen(true);
                }}
              >
                <Trash2 size={16} /> Delete version
              </Button>
            ) : null}
          </>
        }
      />
      {error ? <Notice kind="error">{error}</Notice> : null}
      {justUploaded ? (
        <Notice kind="success">
          <strong>Document signed and proof stored.</strong> You can now download the proof JSON, copy the shareable
          verification link, or test a candidate PDF against this record.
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
              The cryptographic proof was saved, but original PDF storage is unavailable. File download and preview are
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
                <div className="eyebrow">ORIGINAL PDF</div>
                <h2>Document preview</h2>
              </div>
              {!preview ? (
                <Button
                  variant="secondary"
                  onClick={loadPreview}
                  loading={previewBusy}
                  disabled={!version.storageAvailable}
                >
                  Load PDF preview
                </Button>
              ) : null}
            </div>
            {preview ? (
              <PdfEvidenceViewer file={preview} title={`Version ${version.versionNumber} · Signed PDF`} />
            ) : (
              <p>
                The original file is stored separately from its proof. Load it here when you need to inspect the signed
                PDF.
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
                Submit a candidate PDF to compare it with this signed version. Vault will return byte evidence and
                paragraph changes when available.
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
                  <select
                    className="sort-select"
                    value={cosignIdentifier}
                    onChange={(e) => setCosignIdentifier(e.target.value)}
                    aria-label="Select organisation member"
                  >
                    <option value="">Select an org member…</option>
                    {orgMembers
                      .filter((m) => m.userId !== user?.userId)
                      .map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.name} (@{m.tag})
                        </option>
                      ))}
                  </select>
                  <input
                    style={{ flex: 1, minWidth: 180 }}
                    placeholder="Optional note (e.g. Please review & sign)"
                    value={cosignNote}
                    onChange={(e) => setCosignNote(e.target.value)}
                    maxLength={240}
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
                          </span>
                        </div>
                      </div>
                      <div className="document-row-actions">
                        <Status state={req.status === 'signed' ? 'ok' : req.status === 'pending' ? 'warning' : 'neutral'}>
                          {req.status}
                        </Status>
                        {req.status === 'pending' ? (
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => void cancelCosignRequest(req.requestId)}
                            aria-label={`Cancel request for ${req.signerName}`}
                            title="Cancel request"
                          >
                            <Trash2 size={14} />
                          </button>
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
            the stored PDF from Vault storage.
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
  const activeKeys = keys.filter((key) => key.status === 'active');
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
      <PageHeading
        eyebrow="ACCOUNT SECURITY"
        title="Signing keys"
        description="Manage multiple Ed25519 signing keys with custom names and tags. Retired and revoked versions are retained so older proofs can still be checked."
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

      <section className="dashboard-section">
        <div className="section-title-row">
          <div>
            <div className="eyebrow">ACTIVE SIGNING KEYS</div>
            <h2>Ready to sign</h2>
          </div>
          {!state.busy && !state.error ? (
            <span className="list-count">
              {activeKeys.length} {activeKeys.length === 1 ? 'active key' : 'active keys'}
            </span>
          ) : null}
        </div>
        {state.busy ? (
          <section className="key-current">
            <Spinner label="Loading key records" />
          </section>
        ) : state.error ? null : activeKeys.length > 0 ? (
          <div className="key-active-list">
            {activeKeys.map((key) => (
              <section className="key-current" key={key.keyId}>
                <div className="key-current-heading">
                  <div className="eyebrow">ACTIVE SIGNING KEY</div>
                  <Status state="ok">Active</Status>
                </div>
                <div className="key-version-large">{keyDisplayName(key)}</div>
                {key.tags?.length ? (
                  <div className="label-chip-row" style={{ marginTop: '-0.25rem' }}>
                    {key.tags.map((tag) => (
                      <span key={tag} className="label-chip is-readonly">
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="key-id-line">
                  <span>Key ID</span>
                  <code style={{ flex: 1 }}>{key.keyId}</code>
                  <CopyButton value={key.keyId} label="Copy key ID" toastMessage="Key ID copied" />
                </div>
                <div className="key-current-foot">
                  <div>
                    <span>Created</span>
                    <strong>{formatDate(key.createdAt, true)}</strong>
                  </div>
                  <div>
                    <span>Algorithm</span>
                    <strong>Ed25519</strong>
                  </div>
                  <div>
                    <span>Revision</span>
                    <strong>v{key.keyVersion.toString().padStart(2, '0')}</strong>
                  </div>
                  <div className="key-current-actions">
                    <Button variant="secondary" size="small" onClick={() => openEditModal(key)}>
                      <Pencil size={14} /> Edit
                    </Button>
                    <Button variant="secondary" size="small" onClick={() => openRotateModal(key)}>
                      <RefreshCw size={14} /> Rotate
                    </Button>
                    <Button variant="danger" size="small" onClick={() => openRevokeModal(key)}>
                      Revoke
                    </Button>
                  </div>
                </div>
              </section>
            ))}
          </div>
        ) : (
          <section className="key-current">
            <div className="key-current-heading">
              <div className="eyebrow">ACTIVE SIGNING KEYS</div>
              <Status state="warning">No active key</Status>
            </div>
            <div className="no-key-state">
              <p>
                No signing key has been created yet. Your first signed PDF can create one automatically, or use
                <strong> Create signing key</strong> above to create and name one now.
              </p>
            </div>
          </section>
        )}
      </section>

      <section className="dashboard-section">
        <div className="section-title-row">
          <div>
            <div className="eyebrow">KEY HISTORY</div>
            <h2>All key versions</h2>
          </div>
          <span className="list-count">{keys.length} versions</span>
        </div>
        {keys.length ? (
          <div className="key-list">
            {keys.map((key) => (
              <article className="key-row" key={`${key.keyId}-${key.keyVersion}`}>
                <div className="key-row-version">{keyDisplayName(key)}</div>
                <div className="key-row-main">
                  <strong>{key.keyId}</strong>
                  <span>
                    Added {formatDate(key.createdAt, true)} · Rev {key.keyVersion}
                  </span>
                  {key.publicKey ? <code className="key-preview">{key.publicKey.slice(0, 26)}…</code> : null}
                  {key.tags?.length ? (
                    <div className="label-chip-row" style={{ marginTop: '0.25rem' }}>
                      {key.tags.map((tag) => (
                        <span key={tag} className="label-chip is-readonly">
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className="key-row-status">
                  <Status
                    state={key.status === 'active' ? 'ok' : key.status === 'revoked' ? 'danger' : 'neutral'}
                  >
                    {titleCase(key.status)}
                  </Status>
                  {key.retiredAt ? (
                    <small>Retired {formatDate(key.retiredAt)}</small>
                  ) : key.revokedAt ? (
                    <small>Revoked {formatDate(key.revokedAt)}</small>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="small"
                    onClick={() => inspectPublicBundle(key)}
                    loading={bundleBusy === `${key.keyId}:${key.keyVersion}`}
                  >
                    Public bundle
                  </Button>
                </div>
              </article>
            ))}
          </div>
        ) : !state.busy && !state.error ? (
          <EmptyState
            title="No key versions"
            description="The first document signature will create a signing key."
            icon={<KeyRound size={22} />}
          />
        ) : null}
      </section>

      {bundleError ? <Notice kind="error">{bundleError}</Notice> : null}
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
                <select
                  id="revoke-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value as typeof reason)}
                >
                  <option value="other">Other / routine rotation</option>
                  <option value="suspected_compromise">Suspected compromise</option>
                </select>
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
  const { user, updateUser } = useAuth();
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
  const { notify } = useToast();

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

  return (
    <>
      <PageHeading
        eyebrow="ACCOUNT"
        title="Profile & appearance"
        description="Manage your public identity and interface preferences."
      />
      <div className="settings-two-col">
        <section className="settings-panel">
          <div className="eyebrow">IDENTITY</div>
          <h2>Public profile</h2>
          <p>Details attached to your signed document records.</p>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <Avatar name={user?.name || 'Vault'} src={user?.avatarUrl} size={56} />
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <label className="button button-secondary button-small" style={{ cursor: avatarBusy ? 'wait' : 'pointer' }}>
                {avatarBusy ? 'Uploading…' : user?.avatarUrl ? 'Change avatar' : 'Upload avatar'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: 'none' }}
                  disabled={avatarBusy}
                  onChange={(e) => {
                    const next = e.target.files?.[0] || null;
                    e.target.value = '';
                    void handleAvatarChange(next);
                  }}
                />
              </label>
              {user?.avatarUrl ? (
                <Button variant="quiet" size="small" onClick={() => void handleAvatarRemove()} loading={avatarBusy}>
                  Remove
                </Button>
              ) : null}
            </div>
          </div>
          {avatarError ? <Notice kind="error">{avatarError}</Notice> : null}
          <form className="form-stack" onSubmit={submit}>
            <Field
              label="Display name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
              hint="This is the name shown with your account."
            />
            <Field
              label="Vault tag"
              value={user?.tag || ''}
              disabled
              hint="Your tag is permanent and cannot be changed through the current API."
            />
            <Field
              label="Email address"
              value={user?.email || ''}
              disabled
              hint="Email changes are not available through the current API."
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.84rem', color: 'var(--mut)' }}>Email verification</span>
              <Status state={user?.isVerified ? 'ok' : 'warning'}>
                {user?.isVerified ? 'Verified' : 'Unverified'}
              </Status>
            </div>
            {error ? <Notice kind="error">{error}</Notice> : null}
            {success ? <Notice kind="success">{success}</Notice> : null}
            <Button type="submit" loading={busy} disabled={!name.trim() || name.trim() === user?.name}>
              Save changes
            </Button>
          </form>
          {!user?.isVerified ? (
            <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--line)' }}>
              <div className="eyebrow">EMAIL VERIFICATION</div>
              <h3 style={{ margin: '0.25rem 0 0.4rem', fontSize: '1rem' }}>Verify your email with OTP</h3>
              <p style={{ margin: '0 0 0.9rem', fontSize: '0.85rem', color: 'var(--mut)' }}>
                Enter the 6-digit code sent to <strong>{user?.email}</strong>, or request a new code below.
              </p>
              <form className="form-stack" onSubmit={verifyOtp}>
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
                {otpError ? <Notice kind="error">{otpError}</Notice> : null}
                {otpSent ? (
                  <Notice kind={expiresSecondsLeft > 0 ? 'success' : 'warning'}>
                    {expiresSecondsLeft > 0 ? (
                      <>
                        A 6-digit verification code has been sent to your email. Expires in{' '}
                        <strong>
                          {String(Math.floor(expiresSecondsLeft / 60)).padStart(2, '0')}:
                          {String(expiresSecondsLeft % 60).padStart(2, '0')}
                        </strong>
                        .
                      </>
                    ) : (
                      'Your verification code has expired. Request a new code below.'
                    )}
                  </Notice>
                ) : null}
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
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
            </div>
          ) : null}
        </section>

        <section className="settings-panel">
          <div className="eyebrow">PREFERENCES</div>
          <h2>Appearance</h2>
          <p>Choose how Vault looks in this browser. System follows your OS color scheme automatically.</p>
          <div className="field">
            <label>Color theme</label>
            <ThemeSegmentedControl />
          </div>
        </section>
      </div>
    </>
  );
}

export function SecurityPage() {
  const { signOutAll, changePassword: changeAccountPassword } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const { notify } = useToast();

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setSuccess('');
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await changeAccountPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Password updated. Other sessions have been signed out.');
      notify('Password updated', 'success');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function endAllSessions() {
    setBusy(true);
    setError('');
    try {
      await signOutAll();
      navigate('/login', { replace: true });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
      setShowConfirm(false);
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="ACCOUNT SECURITY"
        title="Security"
        description="Change your password or end every active session."
      />
      <div className="settings-two-col">
        <section className="settings-panel">
          <div className="eyebrow">PASSWORD</div>
          <h2>Change password</h2>
          <p>Use a unique password. Your current session will be refreshed and all other sessions will be signed out.</p>
          <form className="form-stack" onSubmit={changePassword}>
            <Field
              label="Current password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <Field
              label="New password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              maxLength={128}
              required
              hint="8–128 characters, with a letter, a number and a special character."
            />
            <Field
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
            {error ? <Notice kind="error">{error}</Notice> : null}
            {success ? <Notice kind="success">{success}</Notice> : null}
            <Button type="submit" loading={busy}>
              Update password
            </Button>
          </form>
        </section>

        <section className="settings-panel danger-panel">
          <div className="eyebrow">ALL DEVICES</div>
          <h2>Sign out everywhere</h2>
          <p>End every active Vault session, including this one. You will need to sign in again.</p>
          <Button variant="danger" onClick={() => setShowConfirm(true)}>
            <XCircle size={16} /> Sign out all sessions
          </Button>
          <p className="settings-footnote">
            <Link className="text-link" to="/app/settings/sessions">
              Review and revoke individual sessions <ArrowRight size={14} />
            </Link>
          </p>
        </section>
      </div>
      {showConfirm ? (
        <Modal
          title="End all sessions?"
          onClose={() => setShowConfirm(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setShowConfirm(false)} disabled={busy}>
                Cancel
              </Button>
              <Button variant="danger" onClick={endAllSessions} loading={busy}>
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
