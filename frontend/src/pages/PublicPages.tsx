import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Building2,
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
  PenTool,
  Scale,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, isSupportedDocumentFile, MAX_UPLOAD_BYTES, SUPPORTED_DOCUMENT_ACCEPT, type ProofBundle } from '../lib/api';
import { errorMessage, formatBytes, formatDate, shortId, titleCase } from '../lib/format';
import { Avatar, Button, CopyButton, Field, Notice, PageHeading, Spinner, Status } from '../components/UI';
import { PublicLayout } from '../components/Layouts';
import { useToast } from '../components/ToastContext';

export function LandingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [health, setHealth] = useState<'checking' | 'ok' | 'degraded' | 'down'>('checking');
  const [heroDragging, setHeroDragging] = useState(false);
  const [heroDropError, setHeroDropError] = useState('');
  const heroInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api
      .health()
      .then((report: any) => setHealth(report.status === 'down' ? 'down' : report.status === 'degraded' ? 'degraded' : 'ok'))
      .catch(() => setHealth('down'));
  }, []);

  function handleHeroFile(next: File | null) {
    setHeroDropError('');
    if (!next) return;
    if (!isSupportedDocumentFile(next)) {
      setHeroDropError('Please drop a PDF, DOCX, XLSX, or PPTX file.');
      return;
    }
    if (next.size > MAX_UPLOAD_BYTES) {
      setHeroDropError(`File exceeds the ${Math.round(MAX_UPLOAD_BYTES / 1_000_000)} MB upload limit.`);
      return;
    }
    navigate('/verify', { state: { preloadedFile: next } });
  }

  return (
    <PublicLayout footerExpanded>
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
              Sign PDFs, Word docs, spreadsheets, and slides with cryptographic evidence, co-sign across organisations, and verify every change without
              altering the original bytes.
            </p>
            <div className="hero-actions">
              <Link className="button button-primary" to={user ? '/app' : '/register'}>
                {user ? 'Open your workspace' : 'Create your Vault account'} <ArrowUpRight size={16} />
              </Link>
              <Link className="text-link" to="/verify">
                Verify by ID or link <ArrowRight size={16} />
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
              No account needed to verify
            </div>
          </div>

          <div className="hero-verify-wrap">
            <div className="hero-verify-shell">
              <div className="hero-verify-shell-head">
                <span className="hero-drop-badge">
                  <ShieldCheck size={14} /> Instant Public Check
                </span>
                <span className="hero-drop-meta">No account needed</span>
              </div>
              <label
                className={`hero-verify-dropzone ${heroDragging ? 'is-dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setHeroDragging(true);
                }}
                onDragLeave={() => setHeroDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setHeroDragging(false);
                  handleHeroFile(e.dataTransfer.files?.[0] ?? null);
                }}
              >
                <input
                  ref={heroInputRef}
                  type="file"
                  accept={SUPPORTED_DOCUMENT_ACCEPT}
                  className="sr-only"
                  onChange={(e) => {
                    handleHeroFile(e.target.files?.[0] ?? null);
                    e.target.value = '';
                  }}
                />
                <div className="hero-drop-icon">
                  <UploadCloud size={24} />
                </div>
                <strong className="hero-drop-title">Drop a signed PDF, DOCX, XLSX, or PPTX</strong>
                <span className="hero-drop-sub">
                  Detects tampering, verifies signer identity, and highlights any changed text in seconds.
                </span>
                <span className="button button-primary button-small hero-drop-btn">Choose document</span>
              </label>
              <div className="hero-verify-or" aria-hidden="true">
                <span />
                <em>OR</em>
                <span />
              </div>
              <Link to="/verify" state={{ initialMode: 'lookup' }} className="hero-verify-id-btn">
                <span className="hero-verify-id-icon">
                  <Link2 size={16} />
                </span>
                <span className="hero-verify-id-copy">
                  <strong>Verify by Document ID</strong>
                  <small>Paste a verification link or Document &amp; Version ID</small>
                </span>
                <ArrowRight size={16} className="hero-verify-id-arrow" />
              </Link>
              <div className="hero-verify-pills">
                <span><Check size={12} /> Embedded proofs</span>
                <span><Check size={12} /> Signer identity</span>
                <span><Check size={12} /> Word-level diff</span>
              </div>
            </div>
            {heroDropError ? <Notice kind="error">{heroDropError}</Notice> : null}
          </div>
        </section>

        <section className="landing-preview page-width" aria-label="Verification pipeline preview">
          <div className="preview-card">
            <div className="preview-card-head">
              <div>
                <div className="eyebrow">TRANSPARENT VERIFICATION</div>
                <h3>See exactly what was checked—and where anything changed.</h3>
                <p className="preview-card-sub">
                  Instead of a vague pass/fail badge, every verification walks through five clear stages and highlights
                  modified sections right on the document.
                </p>
              </div>
              <Link to="/verify" className="button button-secondary button-small">
                Try verification <ArrowRight size={14} />
              </Link>
            </div>
            <div className="preview-stages">
              <div className="preview-stage is-ok">
                <div className="preview-stage-top">
                  <span className="preview-stage-num">01</span>
                  <CheckCircle2 size={15} className="preview-stage-icon" />
                </div>
                <strong>File Check</strong>
                <span>Validates file &amp; proof record</span>
              </div>
              <div className="preview-stage is-ok">
                <div className="preview-stage-top">
                  <span className="preview-stage-num">02</span>
                  <CheckCircle2 size={15} className="preview-stage-icon" />
                </div>
                <strong>Authenticity</strong>
                <span>Confirms signer &amp; co-signers</span>
              </div>
              <div className="preview-stage is-ok">
                <div className="preview-stage-top">
                  <span className="preview-stage-num">03</span>
                  <CheckCircle2 size={15} className="preview-stage-icon" />
                </div>
                <strong>File Integrity</strong>
                <span>Checks every byte for edits</span>
              </div>
              <div className="preview-stage is-warn">
                <div className="preview-stage-top">
                  <span className="preview-stage-num">04</span>
                  <FileSearch size={15} className="preview-stage-icon" />
                </div>
                <strong>Change Review</strong>
                <span>Pinpoints modified paragraphs</span>
              </div>
              <div className="preview-stage is-ok">
                <div className="preview-stage-top">
                  <span className="preview-stage-num">05</span>
                  <CheckCircle2 size={15} className="preview-stage-icon" />
                </div>
                <strong>Audit Receipt</strong>
                <span>Downloadable verification report</span>
              </div>
            </div>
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
                  Every accepted document receives a SHA-256 fingerprint and an Ed25519 signature over its canonical proof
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
                  Anyone holding a proof can inspect its manifest and submit a candidate document for a new integrity check.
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
                <span className="how-step-num">01</span>
                <div className="how-step-icon"><FileText size={19} /></div>
              </div>
              <h3>Upload your document</h3>
              <p>Drop any PDF, Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) file into your personal or team workspace. Your original file stays completely untouched.</p>
            </div>
            <div className="how-step">
              <div className="how-step-top">
                <span className="how-step-num">02</span>
                <div className="how-step-icon"><KeyRound size={19} /></div>
              </div>
              <h3>Sign &amp; share link</h3>
              <p>Vault locks in a tamper-evident signature, supports team co-signing, and creates a shareable proof link.</p>
            </div>
            <div className="how-step">
              <div className="how-step-top">
                <span className="how-step-num">03</span>
                <div className="how-step-icon"><FileSearch size={19} /></div>
              </div>
              <h3>Anyone can verify</h3>
              <p>Clients or partners upload their copy to confirm authenticity and see exact word-level changes—no account needed.</p>
            </div>
          </div>
        </section>

        <section className="landing-capabilities page-width" id="capabilities">
          <div className="how-heading">
            <div className="eyebrow">WHAT VAULT CATCHES</div>
            <h2>Built for real document audits.</h2>
            <p>Go beyond a simple pass/fail hash—inspect where and how a document changed.</p>
          </div>
          <div className="capabilities-grid">
            <article className="capability-card">
              <div className="capability-icon"><FileCheck2 size={20} /></div>
              <h3>Self-verifying embedded proofs</h3>
              <p>Download PDF, DOCX, XLSX, and PPTX files carrying embedded cryptographic manifests while keeping the original file bytes completely intact.</p>
            </article>
            <article className="capability-card">
              <div className="capability-icon"><Layers size={20} /></div>
              <h3>Pinpoint paragraph &amp; word diffs</h3>
              <p>Detects added, modified, removed, and moved paragraphs, spreadsheet rows, and slide text with synced side-by-side visual highlights.</p>
            </article>
            <article className="capability-card">
              <div className="capability-icon"><Building2 size={20} /></div>
              <h3>Organisations &amp; co-signing</h3>
              <p>Create team workspaces with dedicated Ed25519 org keys, invite co-signers, and track every signature in an audit log.</p>
            </article>
            <article className="capability-card">
              <div className="capability-icon"><Lock size={20} /></div>
              <h3>Privacy-first public checks</h3>
              <p>Anyone can verify a document without an account. Original content stays encrypted and private to authorized owners.</p>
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
                <span>Does Vault modify my original file?</span>
                <ChevronDown size={17} />
              </summary>
              <p>No. Your PDF, DOCX, XLSX, or PPTX bytes stay completely untouched so its SHA-256 fingerprint remains exact. Cryptographic proofs and segment indexes are stored separately by Vault.</p>
            </details>
            <details className="faq-item">
              <summary>
                <span>Can someone verify a document without a Vault account?</span>
                <ChevronDown size={17} />
              </summary>
              <p>Yes. Anyone holding the Document ID and Version ID (or a verification link) can upload a PDF, DOCX, XLSX, or PPTX on the Verify page. Public checks confirm signature validity and highlight changed regions while keeping original text private to the owner.</p>
            </details>
            <details className="faq-item">
              <summary>
                <span>What if a file contains images, charts, or scanned pages?</span>
                <ChevronDown size={17} />
              </summary>
              <p>Every PDF, Word doc, spreadsheet, and slide deck is protected at the byte level—swapping an image or altering a chart immediately flags the file as modified. Extracted text, rows, and slides receive visual highlights.</p>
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
          <div className="landing-cta-copy">
            <div className="eyebrow">READY WHEN YOU ARE</div>
            <h2>
              Stop guessing if a PDF
              <br />
              was altered.
            </h2>
            <ul className="landing-cta-points">
              <li><Check size={15} /> Original PDF bytes stay untouched</li>
              <li><Check size={15} /> Team workspaces &amp; multi-party co-signing</li>
              <li><Check size={15} /> Free public verification for clients</li>
            </ul>
          </div>
          <div className="landing-cta-action">
            <p>
              Sign your first PDF in under a minute, or drop any signed file to verify its integrity immediately.
            </p>
            <div className="landing-cta-buttons">
              <Link className="button button-primary" to={user ? '/app/documents/new' : '/register'}>
                {user ? 'Sign a PDF' : 'Create free account'} <ArrowUpRight size={16} />
              </Link>
              <Link className="button button-secondary" to="/verify">
                Verify a PDF
              </Link>
            </div>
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
  const [totpRequired, setTotpRequired] = useState(false);
  const [totpCode, setTotpCode] = useState('');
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
      await signIn(identifier.trim(), password, remember, totpRequired ? totpCode.trim() : undefined);
      navigate(destination, { replace: true });
    } catch (cause: any) {
      if (cause?.status === 403 && /two-factor/i.test(String(cause?.message || ''))) {
        setTotpRequired(true);
        setError('Enter the 6-digit code from your authenticator app.');
      } else {
        setError(errorMessage(cause, 'Unable to sign in.'));
      }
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
            {totpRequired ? (
              <Field
                label="Authenticator code (2FA)"
                name="totpCode"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
              />
            ) : null}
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
            Create a Vault account to sign documents, preserve versions and verify changes with cryptographic evidence.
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
  const location = useLocation();
  const [mode, setMode] = useState<'embedded' | 'lookup'>('embedded');
  const [documentId, setDocumentId] = useState('');
  const [versionId, setVersionId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { notify } = useToast();
  const navigate = useNavigate();
  const handoffDoneRef = useRef(false);

  async function runEmbeddedVerify(targetFile: File) {
    setError('');
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', targetFile);
      const result = await api.documents.verifyEmbedded(form);
      navigate(`/verify/${result.documentId}/${result.versionId}/results`, {
        state: { result, file: targetFile, fileName: targetFile.name, embeddedProof: true },
      });
    } catch (cause) {
      setError(errorMessage(cause, 'Could not verify embedded proof in this PDF.'));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const state = location.state as { preloadedFile?: File; initialMode?: 'embedded' | 'lookup' } | null;
    if (state?.initialMode === 'lookup') {
      setMode('lookup');
    }
    const preloaded = state?.preloadedFile;
    if (preloaded instanceof File && !handoffDoneRef.current) {
      handoffDoneRef.current = true;
      setMode('embedded');
      setFile(preloaded);
      void runEmbeddedVerify(preloaded);
    }
  }, [location.state]);

  function chooseFile(next: File | null) {
    setError('');
    if (!next) {
      setFile(null);
      return;
    }
    if (!isSupportedDocumentFile(next)) {
      setFile(null);
      setError('Choose a PDF, DOCX, XLSX, or PPTX file.');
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
      setError('Choose a Vault-signed PDF, DOCX, XLSX, or PPTX to verify.');
      return;
    }
    await runEmbeddedVerify(file);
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
          title="Check a signed document"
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
                <label htmlFor="embedded-candidate-pdf">Vault-signed document</label>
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
                  <strong>{file ? file.name : 'Drop your signed PDF, DOCX, XLSX, or PPTX here'}</strong>
                  <span>
                    {file
                      ? `${formatBytes(file.size)} · ready to check`
                      : 'Reads the embedded manifest and encrypted segment index directly from the document.'}
                  </span>
                  <input
                    id="embedded-candidate-pdf"
                    type="file"
                    accept={SUPPORTED_DOCUMENT_ACCEPT}
                    onChange={(e) => chooseFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              {error ? <Notice kind="error">{error}</Notice> : null}
              <Button type="submit" block loading={busy} disabled={!file}>
                Check document now <ArrowRight size={16} />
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
                Loading a proof record does not itself validate its signature. Submit a candidate document to run the
                cryptographic and integrity checks.
              </Notice>
              <div className="proof-action-buttons">
                <Link className="button button-primary" to={`/verify/${documentId}/${versionId}`}>
                  Verify candidate document <ArrowRight size={16} />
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
