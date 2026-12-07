import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  FileCheck2,
  FileSearch,
  FileText,
  Fingerprint,
  GitBranch,
  KeyRound,
  Layers,
  Link2,
  Lock,
  Scale,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, MAX_UPLOAD_BYTES, type ProofBundle } from '../lib/api';
import { errorMessage, formatBytes, formatDate, shortId, titleCase } from '../lib/format';
import { Avatar, Button, CopyButton, Field, Notice, PageHeading, Spinner, Status } from '../components/UI';
import { PublicLayout } from '../components/Layouts';
import { useToast } from '../components/ToastContext';

export function LandingPage() {
  const { user } = useAuth();
  const [health, setHealth] = useState<'checking' | 'ok' | 'degraded' | 'down'>('checking');
  useEffect(() => {
    api
      .health()
      .then((report: any) => setHealth(report.status === 'down' ? 'down' : report.status === 'degraded' ? 'degraded' : 'ok'))
      .catch(() => setHealth('down'));
  }, []);

  return (
    <PublicLayout>
      <main>
        <section className="landing-hero page-width">
          <div className="hero-copy">
            <div className="eyebrow-pill">
              <span className="eyebrow-mark" /> DOCUMENT INTEGRITY PLATFORM
            </div>
            <h1>
              The document
              <br />
              should <em>prove itself.</em>
            </h1>
            <p className="hero-lede">
              Sign PDFs with cryptographic evidence. Verify what changed, where it changed, and whether the original
              record still holds.
            </p>
            <div className="hero-actions">
              <Link className="button button-primary" to={user ? '/app' : '/register'}>
                {user ? 'Open your workspace' : 'Create your Vault account'} <ArrowUpRight size={16} />
              </Link>
              <Link className="text-link" to="/verify">
                Verify a document <ArrowRight size={16} />
              </Link>
            </div>
            <div className="hero-footnote">
              <span className="health-dot" data-state={health} />
              {health === 'checking'
                ? 'Checking service'
                : health === 'ok'
                  ? 'Vault service healthy'
                  : health === 'degraded'
                    ? 'Vault service responding · degraded'
                    : 'Service status unavailable'}
              <span className="footnote-divider" />
              PDF-only signing, transparent verification
            </div>
          </div>
          <div className="hero-proof" aria-label="Example of signed document evidence">
            <div className="proof-sheet">
              <div className="proof-sheet-top">
                <span>SAMPLE / PROOF RECORD</span>
                <span>01</span>
              </div>
              <div className="proof-doc-title">Service agreement</div>
              <div className="proof-doc-sub">VERSION 03 · PDF</div>
              <div className="proof-rule" />
              <div className="proof-line w-92" />
              <div className="proof-line w-84" />
              <div className="proof-line w-88" />
              <div className="proof-highlight">
                <span>Paragraph 04</span>
                <span>Evidence retained</span>
              </div>
              <div className="proof-line w-80" />
              <div className="proof-line w-92" />
              <div className="proof-line w-70" />
              <div className="proof-sheet-bottom">
                <span>SHA-256 FINGERPRINT</span>
                <code>8f2b…a70c</code>
              </div>
            </div>
            <div className="proof-index">
              <div className="proof-index-icon">
                <Check size={16} />
              </div>
              <div>
                <strong>Signature verified</strong>
                <span>Ed25519 · key version 03</span>
              </div>
              <span className="index-live">VALID</span>
            </div>
            <div className="hero-caption">A visible record. A verifiable signature. A precise account of change.</div>
          </div>
        </section>

        <section className="landing-principles page-width" id="principles">
          <div className="section-intro">
            <div className="eyebrow">THE PRINCIPLE</div>
            <h2>
              Trust is not a label.
              <br />
              <span>It is evidence you can inspect.</span>
            </h2>
          </div>
          <div className="principle-list">
            <article>
              <span className="principle-number">01</span>
              <div>
                <h3>Sign the bytes</h3>
                <p>
                  Every accepted PDF receives a SHA-256 fingerprint and an Ed25519 signature over its canonical proof
                  manifest.
                </p>
              </div>
              <Fingerprint size={21} />
            </article>
            <article>
              <span className="principle-number">02</span>
              <div>
                <h3>Keep the structure</h3>
                <p>
                  Where text extraction is available, paragraph-level evidence keeps page locations and line geometry
                  for later comparison.
                </p>
              </div>
              <GitBranch size={21} />
            </article>
            <article>
              <span className="principle-number">03</span>
              <div>
                <h3>Verify independently</h3>
                <p>
                  Anyone holding a proof can inspect its manifest and submit a candidate PDF for a new integrity check.
                </p>
              </div>
              <FileCheck2 size={21} />
            </article>
          </div>
        </section>

        <section className="landing-how page-width" id="how-it-works">
          <div className="how-heading">
            <div className="eyebrow">A CLEAR PROCESS</div>
            <h2>From file to proof.</h2>
            <p>One focused workflow, with the evidence carried alongside every version.</p>
          </div>
          <div className="how-steps">
            <div className="how-step">
              <div className="how-step-top">
                <span>01</span>
                <FileText size={20} />
              </div>
              <h3>Upload</h3>
              <p>Choose a PDF and give the record a name, or append a new version to an existing record.</p>
            </div>
            <div className="how-step">
              <div className="how-step-top">
                <span>02</span>
                <KeyRound size={20} />
              </div>
              <h3>Sign</h3>
              <p>Vault fingerprints the file, builds a Merkle tree over paragraphs, and signs its proof.</p>
            </div>
            <div className="how-step">
              <div className="how-step-top">
                <span>03</span>
                <FileSearch size={20} />
              </div>
              <h3>Verify</h3>
              <p>Compare any candidate PDF against the signed version with page and paragraph localization.</p>
            </div>
          </div>
        </section>

        <section className="landing-capabilities page-width" id="capabilities">
          <div className="how-heading">
            <div className="eyebrow">WHAT VAULT CATCHES</div>
            <h2>Built for real document audits.</h2>
            <p>Go beyond a simple pass/fail hash—inspect where and how a PDF changed.</p>
          </div>
          <div className="capabilities-grid">
            <article className="capability-card">
              <div className="capability-icon"><Layers size={20} /></div>
              <h3>Pinpoint paragraph diffs</h3>
              <p>Detects added, modified, removed, and moved paragraphs across multi-page and multi-column PDFs, with inline highlights and word-level diffs.</p>
            </article>
            <article className="capability-card">
              <div className="capability-icon"><ShieldCheck size={20} /></div>
              <h3>Byte-level tamper detection</h3>
              <p>A 64 KiB Merkle tree catches even a single-byte change to embedded images, vector graphics, or PDF metadata.</p>
            </article>
            <article className="capability-card">
              <div className="capability-icon"><Lock size={20} /></div>
              <h3>Privacy-first public checks</h3>
              <p>Anyone can verify a PDF without an account. Original paragraph text stays encrypted and private to the document owner.</p>
            </article>
            <article className="capability-card">
              <div className="capability-icon"><Scale size={20} /></div>
              <h3>Retained key history</h3>
              <p>Rotate or revoke Ed25519 signing keys anytime. Historical key versions and certificates remain available so older proofs stay verifiable.</p>
            </article>
          </div>
        </section>

        <section className="landing-faq page-width" id="faq">
          <div className="section-intro">
            <div className="eyebrow">COMMON QUESTIONS</div>
            <h2>Everything you need<br/><span>to know.</span></h2>
          </div>
          <div className="faq-list">
            <details className="faq-item" open>
              <summary>
                <span>Does Vault modify my original PDF?</span>
                <ChevronDown size={17} />
              </summary>
              <p>No. Your PDF bytes stay completely untouched so its SHA-256 fingerprint remains exact. Cryptographic proofs and paragraph indexes are stored separately by Vault.</p>
            </details>
            <details className="faq-item">
              <summary>
                <span>Can someone verify a PDF without a Vault account?</span>
                <ChevronDown size={17} />
              </summary>
              <p>Yes. Anyone holding the Document ID and Version ID (or a verification link) can upload a PDF on the Verify page. Public checks confirm signature validity and highlight changed regions while keeping original text private to the owner.</p>
            </details>
            <details className="faq-item">
              <summary>
                <span>What if a PDF contains images, charts, or scanned pages?</span>
                <ChevronDown size={17} />
              </summary>
              <p>Every PDF is protected at the byte level—swapping an image or altering a chart immediately flags the file as modified. Selectable text receives paragraph-level highlights.</p>
            </details>
            <details className="faq-item">
              <summary>
                <span>What happens if I rotate or revoke my signing key?</span>
                <ChevronDown size={17} />
              </summary>
              <p>Rotating retires the old key while keeping it valid for past signatures. Revoking flags the key status and immediately issues a replacement active key for future uploads.</p>
            </details>
          </div>
        </section>

        <section className="landing-cta page-width">
          <div>
            <div className="eyebrow">START WITH A SINGLE PDF</div>
            <h2>
              Make the record
              <br />
              easy to trust.
            </h2>
          </div>
          <div className="landing-cta-action">
            <p>
              Keep the signature, proof and version history together. Inspect changes instead of guessing what
              happened.
            </p>
            <Link className="button button-secondary" to={user ? '/app/documents/new' : '/register'}>
              Get started <ArrowUpRight size={16} />
            </Link>
          </div>
        </section>
      </main>
    </PublicLayout>
  );
}

export function LoginPage() {
  const { signIn, user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const requestedNext = params.get('next');
  const destination = requestedNext?.startsWith('/') && !requestedNext.startsWith('//') ? requestedNext : '/app';
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) navigate(destination, { replace: true });
  }, [user, navigate, destination]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await signIn(identifier.trim(), password, remember);
      navigate(destination, { replace: true });
    } catch (cause) {
      setError(errorMessage(cause, 'Unable to sign in.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicLayout>
      <main className="auth-wrap page-width">
        <div className="auth-aside">
          <div className="eyebrow">YOUR DOCUMENT RECORD</div>
          <h1>
            Good to have
            <br />
            you <em>back.</em>
          </h1>
          <p>Your signed documents and their evidence are waiting in one private workspace.</p>
          <div className="auth-aside-note">
            <CheckCircle2 size={18} />
            <span>Session cookies stay in your browser. Vault never asks you to store a session token.</span>
          </div>
        </div>
        <section className="auth-panel">
          <div className="eyebrow">SIGN IN</div>
          <h2>Welcome back</h2>
          <p className="form-intro">Use your email address or Vault tag.</p>
          <form onSubmit={submit} className="form-stack">
            <Field
              label="Email or tag"
              name="identifier"
              autoComplete="username"
              autoCapitalize="none"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@example.com or your_tag"
            />
            <Field
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
            />
            <label className="checkbox-row">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              <span>Keep me signed in (28 days)</span>
            </label>
            {error ? <Notice kind="error">{error}</Notice> : null}
            <Button type="submit" block loading={busy}>
              Sign in <ArrowRight size={16} />
            </Button>
          </form>
          <div className="auth-switch">
            New to Vault? <Link to="/register">Create an account</Link>
          </div>
        </section>
      </main>
    </PublicLayout>
  );
}

export function RegisterPage() {
  const { signUp, user } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tagState, setTagState] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) navigate('/app', { replace: true });
  }, [user, navigate]);

  useEffect(() => {
    const value = tag.trim().toLowerCase();
    if (!value) {
      setTagState('idle');
      return;
    }
    if (!/^[a-z][a-z0-9_]{2,19}$/.test(value)) {
      setTagState('invalid');
      return;
    }
    setTagState('checking');
    let active = true;
    const timer = window.setTimeout(() => {
      api.users
        .tagAvailability(value)
        .then((result) => {
          if (active) setTagState(result.available ? 'available' : 'taken');
        })
        .catch(() => {
          if (active) setTagState('idle');
        });
    }, 380);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [tag]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await signUp(name.trim(), tag.trim().toLowerCase(), email.trim(), password);
      navigate('/app/settings/profile', { replace: true });
    } catch (cause) {
      setError(errorMessage(cause, 'Unable to create your account.'));
    } finally {
      setBusy(false);
    }
  }

  const tagHint =
    tagState === 'checking'
      ? 'Checking availability…'
      : tagState === 'available'
        ? '✓ Tag is available'
        : tagState === 'taken'
          ? 'This tag is already in use'
          : tagState === 'invalid'
            ? 'Use 3–20 lowercase letters, numbers or underscores; start with a letter.'
            : '3–20 characters. Lowercase letters, numbers and underscores.';

  return (
    <PublicLayout>
      <main className="auth-wrap register-wrap page-width">
        <div className="auth-aside">
          <div className="eyebrow">A BETTER RECORD STARTS HERE</div>
          <h1>
            Give your
            <br />
            documents a<br />
            <em>proof trail.</em>
          </h1>
          <p>
            Create a Vault account to sign PDFs, preserve versions and verify changes with cryptographic evidence.
          </p>
          <div className="auth-aside-note">
            <CheckCircle2 size={18} />
            <span>One account. Your own signing key. A record for every signed version.</span>
          </div>
        </div>
        <section className="auth-panel">
          <div className="eyebrow">CREATE ACCOUNT</div>
          <h2>Set up your Vault</h2>
          <p className="form-intro">Your account is ready to use as soon as you register.</p>
          <form onSubmit={submit} className="form-stack">
            <Field
              label="Full name"
              name="name"
              autoComplete="name"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
            />
            <Field
              label="Vault tag"
              name="tag"
              autoComplete="username"
              autoCapitalize="none"
              required
              maxLength={20}
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              hint={tagHint}
              error={tagState === 'taken' || tagState === 'invalid' ? tagHint : undefined}
              placeholder="your_tag"
            />
            {tagState === 'available' ? (
              <span className="availability-ok">
                <Check size={14} /> Available
              </span>
            ) : null}
            <Field
              label="Email address"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
            <Field
              label="Password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              hint="8–128 characters, with a letter, a number and a special character."
              placeholder="Create a strong password"
            />
            {error ? <Notice kind="error">{error}</Notice> : null}
            <Button
              type="submit"
              block
              loading={busy}
              disabled={tagState === 'taken' || tagState === 'invalid' || tagState === 'checking'}
            >
              Create account <ArrowRight size={16} />
            </Button>
          </form>
          <div className="auth-switch">
            Already using Vault? <Link to="/login">Sign in</Link>
          </div>
        </section>
      </main>
    </PublicLayout>
  );
}

export function VerifyLookupPage() {
  const [mode, setMode] = useState<'embedded' | 'lookup'>('embedded');
  const [documentId, setDocumentId] = useState('');
  const [versionId, setVersionId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { notify } = useToast();
  const navigate = useNavigate();

  function chooseFile(next: File | null) {
    setError('');
    if (!next) {
      setFile(null);
      return;
    }
    if (next.type !== 'application/pdf' && !next.name.toLowerCase().endsWith('.pdf')) {
      setFile(null);
      setError('Choose a PDF file.');
      return;
    }
    if (next.size > MAX_UPLOAD_BYTES) {
      setFile(null);
      setError(`This file exceeds the current ${Math.round(MAX_UPLOAD_BYTES / 1_000_000)} MB upload setting.`);
      return;
    }
    setFile(next);
  }

  function parseProofLinkOrText(raw: string) {
    const match = raw.match(/\/(?:verify|proof)\/([0-9a-fA-F-]{36})\/([0-9a-fA-F-]{36})/);
    if (match) {
      setDocumentId(match[1]);
      setVersionId(match[2]);
      setError('');
      notify('Identifiers extracted from link', 'success');
      return true;
    }
    return false;
  }

  async function submitEmbedded(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!file) {
      setError('Choose a Vault-signed PDF to verify.');
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const result = await api.documents.verifyEmbedded(form);
      navigate(`/verify/${result.documentId}/${result.versionId}/results`, {
        state: { result, file, fileName: file.name, embeddedProof: true },
      });
    } catch (cause) {
      setError(errorMessage(cause, 'Could not verify embedded proof in this PDF.'));
    } finally {
      setBusy(false);
    }
  }

  function submitLookup(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!documentId.trim() || !versionId.trim()) {
      setError('Enter both identifiers from the proof link.');
      return;
    }
    navigate(`/verify/${documentId.trim()}/${versionId.trim()}`);
  }

  return (
    <PublicLayout>
      <main className="narrow-public-page page-width">
        <PageHeading
          eyebrow="VERIFY A PDF"
          title="Check a signed PDF"
          description={
            mode === 'embedded'
              ? 'Drop a PDF downloaded from Vault to verify its embedded proof and encrypted paragraph index directly—no IDs required.'
              : 'Enter the Document ID and Version ID from a Vault verification link (or paste the full link into the first box), then upload the PDF you want to check.'
          }
        />
        <section className="form-panel form-stack">
          <div className="mode-tabs" role="group" aria-label="Verification method">
            <button
              type="button"
              aria-pressed={mode === 'embedded'}
              onClick={() => {
                setMode('embedded');
                setError('');
              }}
            >
              Embedded proof PDF
            </button>
            <button
              type="button"
              aria-pressed={mode === 'lookup'}
              onClick={() => {
                setMode('lookup');
                setError('');
              }}
            >
              Document ID / link
            </button>
          </div>
          {mode === 'embedded' ? (
            <form className="form-stack" onSubmit={submitEmbedded}>
              <div className="field">
                <label htmlFor="embedded-candidate-pdf">Vault-signed PDF</label>
                <label
                  htmlFor="embedded-candidate-pdf"
                  className={`drop-zone ${file ? 'has-file' : ''} ${dragging ? 'is-dragging' : ''}`}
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
                  <UploadCloud size={26} />
                  <strong>{file ? file.name : 'Drop your signed PDF here or click to browse'}</strong>
                  <span>
                    {file
                      ? `${formatBytes(file.size)} · ready to check`
                      : 'Reads the embedded manifest and encrypted paragraph index directly from the PDF.'}
                  </span>
                  <input
                    id="embedded-candidate-pdf"
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => chooseFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              {error ? <Notice kind="error">{error}</Notice> : null}
              <Button type="submit" block loading={busy} disabled={!file}>
                Check PDF now <ArrowRight size={16} />
              </Button>
            </form>
          ) : (
            <form className="form-stack" onSubmit={submitLookup}>
              <Field
                label="Document ID (or paste a Vault link)"
                value={documentId}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!parseProofLinkOrText(val)) setDocumentId(val);
                }}
                placeholder="Paste a Vault link or Document ID"
                required
              />
              <Field
                label="Version ID"
                value={versionId}
                onChange={(e) => setVersionId(e.target.value)}
                placeholder="Version ID (auto-filled if you pasted a link)"
                required
              />
              {error ? <Notice kind="error">{error}</Notice> : null}
              <Button type="submit" block>
                Next: Upload PDF to check <ArrowRight size={16} />
              </Button>
            </form>
          )}
        </section>
        <div className="public-help-row">
          <FileCheck2 size={17} />
          <p>
            No Vault account is needed to verify a PDF. If an external editor stripped the embedded proof, switch to{' '}
            <strong>Document ID / link</strong> above.
          </p>
        </div>
      </main>
    </PublicLayout>
  );
}

export function ProofPage() {
  const { documentId = '', versionId = '' } = useParams();
  const [proof, setProof] = useState<ProofBundle | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const { notify } = useToast();

  useEffect(() => {
    let live = true;
    setBusy(true);
    api.documents
      .proof(documentId, versionId)
      .then((result) => {
        if (live) setProof(result);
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

  const manifest = proof?.manifest || {};
  const file = manifest.file || {};
  const key = manifest.key || {};
  const merkle = manifest.merkle || {};
  const preflight = manifest.preflight || {};
  const textEvidence = manifest.textEvidence || null;
  const cert = proof?.certificate?.payload || {};

  function downloadProofJson() {
    if (!proof) return;
    const blob = new Blob([JSON.stringify(proof, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `vault-proof-${shortId(versionId, 8)}.proof.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify('Proof JSON downloaded', 'success');
  }

  async function copyVerifyLink() {
    const url = `${window.location.origin}/verify/${documentId}/${versionId}`;
    try {
      await navigator.clipboard.writeText(url);
      notify('Verification link copied', 'success');
    } catch {
      notify('Could not copy link', 'error');
    }
  }

  return (
    <PublicLayout>
      <main className="narrow-public-page page-width">
        <PageHeading
          eyebrow="PUBLIC PROOF RECORD"
          title="Proof details"
          description="The signed manifest and certificate associated with this document version."
          action={
            <Link className="text-link" to={`/verify/${documentId}/${versionId}`}>
              Verify a PDF <ArrowRight size={16} />
            </Link>
          }
        />
        {busy ? (
          <Spinner label="Loading proof record" />
        ) : error ? (
          <Notice kind="error">{error}</Notice>
        ) : proof ? (
          <>
            <div className="proof-record-panel">
              <div className="record-status-line">
                <Status state="neutral">Proof record loaded</Status>
                <span className="record-muted">VAULT SIGNATURE / V1</span>
              </div>
              {proof.organisation ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-control)', background: 'var(--sunk)' }}>
                  <Avatar name={proof.organisation.name} src={proof.organisation.logoUrl} small />
                  <div style={{ fontSize: '0.85rem' }}>
                    Signed by organisation <strong>{proof.organisation.name}</strong>{' '}
                    <span style={{ color: 'var(--mut)' }}>@{proof.organisation.slug}</span>
                  </div>
                </div>
              ) : null}
              <div className="record-main-value">
                <span>Document ID</span>
                <code>{manifest.documentId || documentId}</code>
                <CopyButton
                  value={manifest.documentId || documentId}
                  label="Copy document ID"
                  toastMessage="Document ID copied"
                />
              </div>
              <div className="proof-field-grid">
                <div>
                  <span>Version</span>
                  <strong>{shortId(manifest.versionId || versionId)}</strong>
                </div>
                <div>
                  <span>File type</span>
                  <strong>{file.mediaType || 'application/pdf'}</strong>
                </div>
                <div>
                  <span>File size</span>
                  <strong>{file.size ? `${Number(file.size).toLocaleString()} bytes` : '—'}</strong>
                </div>
                <div>
                  <span>Signing profile</span>
                  <strong>{manifest.profile || '—'}</strong>
                </div>
              </div>
              <div className="record-hash">
                <span>SHA-256 fingerprint</span>
                <code>{file.sha256 || 'Not present in manifest'}</code>
                {file.sha256 ? (
                  <CopyButton value={file.sha256} label="Copy SHA-256" toastMessage="SHA-256 hash copied" />
                ) : null}
              </div>
            </div>
            <div className="proof-section" style={{ marginBottom: '1.25rem' }}>
              <h2>Cryptographic commitments</h2>
              <div className="detail-row">
                <span>Signed at</span>
                <strong>{formatDate(manifest.signedAt, true)}</strong>
              </div>
              <div className="detail-row">
                <span>Byte Merkle spec</span>
                <code>
                  {merkle.spec || '—'} · {merkle.chunkCount ?? '—'} chunks ({merkle.chunkSize ? `${Math.round(merkle.chunkSize / 1024)} KiB` : '—'})
                </code>
              </div>
              <div className="detail-row">
                <span>Byte Merkle root</span>
                <code className="long-code">{merkle.root || '—'}</code>
              </div>
              {textEvidence ? (
                <>
                  <div className="detail-row">
                    <span>Paragraph evidence</span>
                    <code>
                      {textEvidence.segmentation || textEvidence.spec} · {textEvidence.canonicalization || '—'}
                    </code>
                  </div>
                  <div className="detail-row">
                    <span>Indexed units</span>
                    <strong>
                      {textEvidence.pageCount ?? '—'} pages · {textEvidence.segmentCount ?? '—'} paragraphs
                    </strong>
                  </div>
                  <div className="detail-row">
                    <span>Paragraph Merkle root</span>
                    <code className="long-code">{textEvidence.root || '—'}</code>
                  </div>
                </>
              ) : null}
              <div className="detail-row">
                <span>Preflight policy</span>
                <code>{preflight.policy || '—'}</code>
              </div>
              <div className="detail-row">
                <span>Parser toolchain</span>
                <code className="long-code">{preflight.parser || '—'}</code>
              </div>
            </div>
            <div className="proof-section" style={{ marginBottom: '1.25rem' }}>
              <h2>Signature</h2>
              <div className="detail-row">
                <span>Algorithm</span>
                <strong>{key.algorithm || 'Ed25519'}</strong>
              </div>
              <div className="detail-row">
                <span>Key identifier</span>
                <code>{shortId(key.keyId)}</code>
              </div>
              <div className="detail-row">
                <span>Key version</span>
                <strong>{key.keyVersion ?? '—'}</strong>
              </div>
              <div className="detail-row">
                <span>Signature</span>
                <code className="long-code">{proof.signature}</code>
              </div>
            </div>
            {proof.coSignatures && proof.coSignatures.length > 0 ? (
              <div className="proof-section" style={{ marginBottom: '1.25rem' }}>
                <h2>Co-signatures ({proof.coSignatures.length})</h2>
                <div className="document-list">
                  {proof.coSignatures.map((co) => (
                    <div className="document-row" key={co.coSignatureId}>
                      <div className="document-row-link" style={{ cursor: 'default' }}>
                        <Avatar name={co.signerName} src={co.signerAvatarUrl} small />
                        <div className="document-row-main">
                          <strong>
                            {co.signerName}{' '}
                            <span style={{ fontWeight: 400, color: 'var(--mut)' }}>@{co.signerTag}</span>
                          </strong>
                          <span>
                            Key {shortId(co.keyId, 8)} v{co.keyVersion} · Co-signed {formatDate(co.signedAt, true)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="proof-section">
              <h2>Certificate issuer</h2>
              <div className="detail-row">
                <span>Certificate schema</span>
                <code>{cert.schema || '—'}</code>
              </div>
              <div className="detail-row">
                <span>Issuer</span>
                <code>
                  {cert.issuer?.keyId || '—'} / v{cert.issuer?.keyVersion ?? '—'}
                </code>
              </div>
              <div className="detail-row">
                <span>Purpose</span>
                <strong>{titleCase(cert.purpose)}</strong>
              </div>
              <div className="detail-row">
                <span>Certificate subject</span>
                <code>{cert.userId || '—'}</code>
              </div>
              <div className="detail-row">
                <span>Public-key algorithm</span>
                <strong>{cert.algorithm || 'Ed25519'}</strong>
              </div>
              <div className="detail-row">
                <span>Certificate public key</span>
                <code className="long-code">{cert.publicKey || 'Not present in certificate'}</code>
              </div>
              <div className="detail-row">
                <span>Certificate signature</span>
                <code className="long-code">{proof.certificate?.signature || '—'}</code>
              </div>
              <div className="detail-row">
                <span>Certificate created</span>
                <strong>{formatDate(cert.createdAt)}</strong>
              </div>
            </div>
            <div className="proof-actions">
              <Notice kind="info">
                Loading a proof record does not itself validate its signature. Submit a candidate PDF to run the
                cryptographic and integrity checks.
              </Notice>
              <div className="proof-action-buttons">
                <Link className="button button-primary" to={`/verify/${documentId}/${versionId}`}>
                  Verify candidate PDF <ArrowRight size={16} />
                </Link>
                <Button variant="secondary" onClick={downloadProofJson}>
                  <ArrowDownToLine size={16} /> Download proof JSON
                </Button>
                <Button variant="secondary" onClick={() => void copyVerifyLink()}>
                  <Link2 size={16} /> Copy verify link
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </main>
    </PublicLayout>
  );
}
