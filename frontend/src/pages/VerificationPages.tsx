import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowDownToLine, ArrowRight, CheckCircle2, ChevronRight, ChevronsLeft, ChevronsRight, FileCheck2, Link2, Maximize2, Minimize2, UploadCloud, X, XCircle } from 'lucide-react';
import {
  api,
  DOCX_MEDIA_TYPE,
  isSupportedDocumentFile,
  MAX_UPLOAD_BYTES,
  PPTX_MEDIA_TYPE,
  SUPPORTED_DOCUMENT_ACCEPT,
  XLSX_MEDIA_TYPE,
  type ParagraphChange,
  type ProofBundle,
  type VerificationResult,
} from '../lib/api';
import { errorMessage, formatBytes, formatDate, shortId, titleCase } from '../lib/format';
import { Avatar, Button, Notice, PageHeading, Status } from '../components/UI';
import { PublicLayout } from '../components/Layouts';
import { useAuth } from '../auth/AuthContext';
import { PdfDiffLegend, PdfEvidenceViewer } from '../components/PdfEvidenceViewer';
import { DocxEvidenceViewer } from '../components/DocxEvidenceViewer';
import { XlsxEvidenceViewer } from '../components/XlsxEvidenceViewer';
import { PptxEvidenceViewer } from '../components/PptxEvidenceViewer';

export function VerifyPage() {
  const { documentId = '', versionId = '' } = useParams();
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [proofProfile, setProofProfile] = useState<string>('');
  const navigate = useNavigate();

  function chooseCandidate(next: File | null) {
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

  useEffect(() => {
    let live = true;
    api.documents
      .proof(documentId, versionId)
      .then((proof) => {
        if (!live) return;
        setProofProfile(proof.manifest.profile || '');
      })
      .catch(() => {
        if (!live) return;
        setProofProfile('');
      });
    return () => {
      live = false;
    };
  }, [documentId, versionId]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!file) {
      setError('Choose the candidate PDF, DOCX, XLSX, or PPTX you want to verify.');
      return;
    }
    if (!isSupportedDocumentFile(file)) {
      setError('Choose a PDF, DOCX, XLSX, or PPTX file.');
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const result = await api.documents.verify(documentId, versionId, form);
      navigate(`/verify/${documentId}/${versionId}/results`, {
        state: { result, file, fileName: file.name },
        replace: false,
      });
    } catch (cause) {
      setError(errorMessage(cause, 'Verification could not be completed.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicLayout>
      <main className="narrow-public-page page-width">
        <div className="back-link-row">
          <Link to="/verify">← Verification lookup</Link>
          <Link to={`/proof/${documentId}/${versionId}`}>View proof record →</Link>
        </div>
        <PageHeading
          eyebrow="VERIFY A DOCUMENT"
          title="Check a document for changes"
          description="Upload your PDF, DOCX, XLSX, or PPTX below. Vault will verify its digital signature and highlight any content that was added, edited, removed, or moved."
        />
        <div className="verification-reference">
          <div>
            <span>DOCUMENT ID</span>
            <code>{shortId(documentId, 12)}</code>
          </div>
          <div>
            <span>VERSION ID</span>
            <code>{shortId(versionId, 12)}</code>
          </div>
          {proofProfile ? (
            <div>
              <span>CHECK LEVEL</span>
              <strong>
                {proofProfile === 'vault-pdf-paragraph-v1'
                  ? 'Paragraph & file check'
                  : proofProfile === 'vault-strict-v1'
                    ? 'File-only check'
                    : proofProfile}
              </strong>
            </div>
          ) : null}
        </div>
        <form className="form-panel form-stack" onSubmit={submit}>
          <div className="field">
            <label htmlFor="candidate-pdf">PDF file to check</label>
            <label
              htmlFor="candidate-pdf"
              className={`drop-zone ${file ? 'has-file' : ''} ${dragging ? 'is-dragging' : ''}`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                chooseCandidate(event.dataTransfer.files?.[0] || null);
              }}
            >
              <UploadCloud size={26} />
              <strong>{file ? file.name : 'Drop your PDF, DOCX, XLSX, or PPTX here'}</strong>
              <span>
                {file
                  ? `${formatBytes(file.size)} · ready to check`
                  : 'Select the document copy you want to verify against the original.'}
              </span>
              <input
                id="candidate-pdf"
                type="file"
                accept={SUPPORTED_DOCUMENT_ACCEPT}
                onChange={(e) => chooseCandidate(e.target.files?.[0] || null)}
              />
            </label>
          </div>
          <div className="verify-privacy-note">
            <FileCheck2 size={17} />
            <p>
              Anyone can verify a document without an account. For privacy, only the document owner can read the original
              text—public checks still highlight where changes happened.
            </p>
          </div>
          {error ? <Notice kind="error">{error}</Notice> : null}
          <Button type="submit" block loading={busy} disabled={!file}>
            Check document now <ArrowRight size={16} />
          </Button>
        </form>
      </main>
    </PublicLayout>
  );
}

export function VerifyResultsPage() {
  const { documentId = '', versionId = '' } = useParams();
  const location = useLocation();
  const state = location.state as { result?: VerificationResult; file?: File; fileName?: string; embeddedProof?: boolean } | null;
  const result = state?.result;
  const file = state?.file;
  const lowerName = file?.name.toLowerCase() ?? '';
  const docKind: 'pdf' | 'docx' | 'xlsx' | 'pptx' =
    result?.mediaType === DOCX_MEDIA_TYPE || lowerName.endsWith('.docx')
      ? 'docx'
      : result?.mediaType === XLSX_MEDIA_TYPE || lowerName.endsWith('.xlsx')
        ? 'xlsx'
        : result?.mediaType === PPTX_MEDIA_TYPE || lowerName.endsWith('.pptx')
          ? 'pptx'
          : 'pdf';
  const embeddedProof = Boolean(state?.embeddedProof);

  const renderEvidenceViewer = (opts: {
    targetFile: File | Blob;
    viewerChanges?: ParagraphChange[];
    snapshotSide?: 'original' | 'current' | 'unified';
    title: string;
    controlledPage?: number;
    onPageChange?: (page: number) => void;
    controlledZoom?: number;
    onZoomChange?: (zoom: number) => void;
    controlledScroll?: { top: number; left: number } | null;
    onScrollChange?: (pos: { top: number; left: number }) => void;
    highlightedSegmentId?: string | null;
  }) => {
    const commonProps = {
      file: opts.targetFile,
      changes: opts.viewerChanges,
      snapshotSide: opts.snapshotSide,
      title: opts.title,
      controlledZoom: opts.controlledZoom,
      onZoomChange: opts.onZoomChange,
      controlledScroll: opts.controlledScroll,
      onScrollChange: opts.onScrollChange,
      highlightedSegmentId: opts.highlightedSegmentId,
    };
    if (docKind === 'docx') return <DocxEvidenceViewer {...commonProps} />;
    if (docKind === 'xlsx') {
      return (
        <XlsxEvidenceViewer
          {...commonProps}
          controlledPage={opts.controlledPage}
          onPageChange={opts.onPageChange}
        />
      );
    }
    if (docKind === 'pptx') {
      return (
        <PptxEvidenceViewer
          {...commonProps}
          controlledPage={opts.controlledPage}
          onPageChange={opts.onPageChange}
        />
      );
    }
    return (
      <PdfEvidenceViewer
        {...commonProps}
        controlledPage={opts.controlledPage}
        onPageChange={opts.onPageChange}
      />
    );
  };
  const { user } = useAuth();
  const [originalFile, setOriginalFile] = useState<Blob | null>(null);
  const [proofMeta, setProofMeta] = useState<ProofBundle | null>(null);
  const [originalPage, setOriginalPage] = useState(1);
  const [candidatePage, setCandidatePage] = useState(1);
  const [syncPages, setSyncPages] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [scrollPos, setScrollPos] = useState<{ top: number; left: number } | null>(null);
  const [sideBySide, setSideBySide] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [activeChangeIndex, setActiveChangeIndex] = useState<number>(0);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  useEffect(() => {
    return () => {
      // Clear the uploaded candidate File reference from browser history state on exit.
      const currentUsr = window.history.state?.usr;
      if (currentUsr && typeof currentUsr === 'object' && 'file' in currentUsr && currentUsr.file) {
        const { file: _dropped, ...restUsr } = currentUsr as Record<string, unknown>;
        window.history.replaceState({ ...window.history.state, usr: restUsr }, '');
      }
    };
  }, []);

  useEffect(() => {
    if (!result || !documentId || !versionId) return;
    let live = true;
    api.documents
      .proof(documentId, versionId)
      .then((bundle) => {
        if (live) setProofMeta(bundle);
      })
      .catch(() => {
        if (live) setProofMeta(null);
      });
    return () => {
      live = false;
    };
  }, [result, documentId, versionId]);

  useEffect(() => {
    if (!result || !user) return;
    let live = true;
    // Original downloads are owner-only. For a signed-in owner, this unlocks the
    // original-side PDF so removed/moved paragraphs can be highlighted side by side.
    api.documents
      .download(documentId, versionId)
      .then((blob) => {
        if (live) setOriginalFile(blob);
      })
      .catch(() => {
        if (live) setOriginalFile(null);
      });
    return () => {
      live = false;
    };
  }, [result, user, documentId, versionId]);

  if (!result) {
    return (
      <PublicLayout>
        <main className="narrow-public-page page-width">
          <PageHeading
            eyebrow="VERIFICATION REPORT"
            title="Candidate report unavailable"
            description="This report is kept in the browser navigation state and is no longer available in this tab. Submit the candidate document again to generate a fresh report."
          />
          <Link className="button button-primary" to={`/verify/${documentId}/${versionId}`}>
            Upload candidate document <ArrowRight size={15} />
          </Link>
        </main>
      </PublicLayout>
    );
  }

  const byte = result.byteEvidence;
  const signatureChecksPass = Boolean(byte.certificateValid && byte.signerBinding && byte.signatureValid);
  const keyTrustAcceptable = byte.keyStatus === 'active' || byte.keyStatus === 'retired';
  const proofTrusted = signatureChecksPass && keyTrustAcceptable;
  const proofStatusLabel = !signatureChecksPass
    ? 'Failed'
    : byte.keyStatus === 'revoked'
      ? 'Key revoked'
      : byte.keyStatus === 'unknown'
        ? 'Key unknown'
        : 'Verified';
  const exactMatch = Boolean(byte.byteIdentical);
  const changes = result.paragraphEvidence?.changes || [];
  const changedCount = changes.length;
  const changedPages = [
    ...new Set(
      changes.flatMap((change) =>
        [change.current?.page, change.original?.page].filter((page): page is number => typeof page === 'number'),
      ),
    ),
  ].sort((a, b) => a - b);
  const countByStatus = (status: ParagraphChange['status']) =>
    changes.filter((change) => change.status === status).length;

  function handleOriginalPageChange(next: number) {
    setOriginalPage(next);
    if (syncPages) setCandidatePage(next);
  }

  function handleCandidatePageChange(next: number) {
    setCandidatePage(next);
    if (syncPages) setOriginalPage(next);
  }

  function focusChange(change: ParagraphChange, index?: number) {
    const origPage = change.original?.page;
    const currPage = change.current?.page;
    if (typeof origPage === 'number' && typeof currPage === 'number') {
      if (origPage !== currPage) setSyncPages(false);
      setOriginalPage(origPage);
      setCandidatePage(currPage);
    } else if (typeof currPage === 'number') {
      setCandidatePage(currPage);
      if (syncPages) setOriginalPage(currPage);
    } else if (typeof origPage === 'number') {
      setOriginalPage(origPage);
      if (syncPages) setCandidatePage(origPage);
    }
    setSelectedSegmentId(change.segmentId || null);
    if (typeof index === 'number') {
      setActiveChangeIndex(index);
    }
  }

  function focusChangeAt(index: number) {
    if (!changes.length) return;
    const clamped = ((index % changes.length) + changes.length) % changes.length;
    if (zoom < 1.35) setZoom(1.4);
    focusChange(changes[clamped], clamped);
  }

  useEffect(() => {
    if (!changes.length) return;
    setZoom((prev) => (prev < 1.35 ? 1.4 : prev));
    focusChange(changes[0], 0);
  }, [result]);

  function downloadReceipt() {
    const receipt = {
      schema: 'vault-verification-receipt/v1',
      verifiedAt: new Date().toISOString(),
      source: embeddedProof ? 'embedded-pdf-proof' : 'lookup',
      fileName: state?.fileName || null,
      documentId,
      versionId,
      verdict: !signatureChecksPass ? 'FAILED' : exactMatch ? 'VERIFIED' : 'MODIFIED',
      stages: {
        preflight: { passed: (byte.candidateSize ?? 0) > 0, candidateSizeBytes: byte.candidateSize ?? 0 },
        authenticity: {
          certificateValid: byte.certificateValid,
          signerBinding: byte.signerBinding,
          signatureValid: byte.signatureValid,
          keyStatus: byte.keyStatus,
        },
        fileIntegrity: {
          byteIdentical: exactMatch,
          sizeMatches: byte.sizeMatches,
          originalSizeBytes: byte.originalSize,
          candidateSizeBytes: byte.candidateSize,
          differingSections: byte.differingChunks.length,
        },
        contentDiff: result?.paragraphEvidence
          ? {
              totalChanges: changedCount,
              modified: countByStatus('modified'),
              added: countByStatus('added'),
              removed: countByStatus('removed'),
              moved: countByStatus('moved'),
            }
          : { unavailableReason: result?.paragraphEvidenceUnavailableReason || null },
      },
      ...(proofMeta?.organisation ? { organisation: proofMeta.organisation } : {}),
      ...(proofMeta?.coSignatures?.length
        ? {
            coSignatures: proofMeta.coSignatures.map((c) => ({
              name: c.signerName,
              tag: c.signerTag,
              keyId: c.keyId,
              keyVersion: c.keyVersion,
              signedAt: c.signedAt,
            })),
          }
        : {}),
    };
    const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `vault-verification-receipt-${shortId(versionId, 8)}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function formatChangePageLabel(change: ParagraphChange): string {
    const orig = change.original?.page;
    const curr = change.current?.page;
    if (change.status === 'moved' && orig && curr && orig !== curr) {
      return `Page ${orig} → Page ${curr}`;
    }
    if (change.status === 'removed' && orig) return `Original page ${orig}`;
    if (change.status === 'added' && curr) return `Candidate page ${curr}`;
    return `Page ${curr || orig || change.page || '—'}`;
  }

  return (
    <PublicLayout>
      <main className="results-page page-width">
        <div className="back-link-row">
          <Link to={`/verify/${documentId}/${versionId}`}>← Verify another document</Link>
          <Link to={`/proof/${documentId}/${versionId}`}>Open proof record →</Link>
        </div>
        <div className="results-heading">
          <div>
            <div className="eyebrow">VERIFICATION RESULT</div>
            <h1>
              {!signatureChecksPass
                ? 'Signature could not be verified.'
                : exactMatch
                  ? 'Exact match — no changes.'
                  : 'Changes detected in this document.'}
            </h1>
            <p>
              {state?.fileName || 'Uploaded document'} compared against signed version <code>{shortId(versionId, 10)}</code>.
            </p>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.5rem', alignItems: 'center' }}>
              {embeddedProof ? <Status state="ok">Verified via embedded proof</Status> : null}
              <Button variant="secondary" size="small" onClick={downloadReceipt}>
                <ArrowDownToLine size={14} /> Download receipt
              </Button>
            </div>
          </div>
          <div
            className={`result-stamp ${!signatureChecksPass ? 'is-failed' : exactMatch ? 'is-exact' : 'is-changed'}`}
          >
            {!signatureChecksPass ? (
              <XCircle size={20} />
            ) : exactMatch ? (
              <CheckCircle2 size={20} />
            ) : (
              <AlertTriangle size={20} />
            )}
            <span>{!signatureChecksPass ? 'SIGNATURE FAILED' : exactMatch ? 'EXACT MATCH' : 'MODIFIED'}</span>
          </div>
        </div>

        <section className="proof-section" style={{ marginBottom: '1.25rem' }}>
          <div className="section-title-row">
            <div>
              <div className="eyebrow">VERIFICATION PIPELINE</div>
              <h2>Stage-by-stage findings</h2>
            </div>
          </div>
          {proofMeta?.organisation || (proofMeta?.coSignatures && proofMeta.coSignatures.length > 0) ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '1rem',
                flexWrap: 'wrap',
                padding: '0.65rem 0.85rem',
                borderRadius: 'var(--radius-control)',
                background: 'var(--sunk)',
                marginBottom: '0.5rem',
                fontSize: '0.85rem',
              }}
            >
              {proofMeta.organisation ? (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Avatar name={proofMeta.organisation.name} src={proofMeta.organisation.logoUrl} small />
                  <span>
                    Signed by <strong>{proofMeta.organisation.name}</strong>{' '}
                    <span style={{ color: 'var(--mut)' }}>@{proofMeta.organisation.slug}</span>
                  </span>
                </div>
              ) : null}
              {proofMeta.coSignatures && proofMeta.coSignatures.length > 0 ? (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span style={{ color: 'var(--mut)' }}>Co-signed by</span>
                  {proofMeta.coSignatures.map((co) => (
                    <span
                      key={co.coSignatureId}
                      title={`Key v${co.keyVersion} · ${formatDate(co.signedAt, true)}`}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                    >
                      <Avatar name={co.signerName} src={co.signerAvatarUrl} small />
                      <strong>@{co.signerTag}</strong>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="pipeline-timeline" role="list" aria-label="Verification pipeline stages">
            <article className="pipeline-step" role="listitem">
              <div className="pipeline-track">
                <div className={`pipeline-node ${(byte.candidateSize ?? 0) > 0 ? 'is-ok' : 'is-danger'}`}>0</div>
              </div>
              <div className="pipeline-card">
                <div className="pipeline-card-head">
                  <span>PRE-FLIGHT</span>
                  <Status state={(byte.candidateSize ?? 0) > 0 ? 'ok' : 'danger'}>
                    {(byte.candidateSize ?? 0) > 0 ? 'Passed' : 'Failed'}
                  </Status>
                </div>
                <h3>File check</h3>
                <p>
                  {(byte.candidateSize ?? 0) > 0
                    ? `Your document (${formatBytes(byte.candidateSize)}) was read safely and prepared for verification.`
                    : 'The uploaded file could not be read as a valid document.'}
                </p>
              </div>
            </article>

            <article className="pipeline-step" role="listitem">
              <div className="pipeline-track">
                <div className={`pipeline-node ${proofTrusted ? 'is-ok' : signatureChecksPass ? 'is-warning' : 'is-danger'}`}>
                  1
                </div>
              </div>
              <div className="pipeline-card">
                <div className="pipeline-card-head">
                  <span>STAGE 1</span>
                  <Status state={proofTrusted ? 'ok' : signatureChecksPass ? 'warning' : 'danger'}>
                    {proofStatusLabel}
                  </Status>
                </div>
                <h3>Authenticity</h3>
                <p>
                  {proofTrusted
                    ? 'Confirmed genuine. Signed by the original owner with an active signing key.'
                    : signatureChecksPass
                      ? `Signature is valid, but the signing key status is ${byte.keyStatus}.`
                      : 'Signature check failed. This record could not be verified as authentic.'}
                </p>
              </div>
            </article>

            <article className="pipeline-step" role="listitem">
              <div className="pipeline-track">
                <div className={`pipeline-node ${exactMatch ? 'is-ok' : byte.indexTrusted ? 'is-warning' : 'is-danger'}`}>
                  2
                </div>
              </div>
              <div className="pipeline-card">
                <div className="pipeline-card-head">
                  <span>STAGE 2</span>
                  <Status state={exactMatch ? 'ok' : byte.indexTrusted ? 'warning' : 'danger'}>
                    {exactMatch ? 'Exact match' : `${byte.differingChunks.length} ${byte.differingChunks.length === 1 ? 'section' : 'sections'}`}
                  </Status>
                </div>
                <h3>File integrity</h3>
                <p>
                  {exactMatch
                    ? `Every byte matches the original signed file (${formatBytes(byte.originalSize)}).`
                    : `File was altered (${byte.differingChunks.length} ${byte.differingChunks.length === 1 ? 'section differs' : 'sections differ'} from the original ${formatBytes(byte.originalSize)} file).`}
                </p>
              </div>
            </article>

            <article className="pipeline-step" role="listitem">
              <div className="pipeline-track">
                <div
                  className={`pipeline-node ${
                    result.paragraphEvidence
                      ? changedCount === 0
                        ? 'is-ok'
                        : 'is-warning'
                      : result.textEvidence
                        ? result.textEvidence.differingPages?.length
                          ? 'is-warning'
                          : 'is-ok'
                        : ''
                  }`}
                >
                  3
                </div>
              </div>
              <div className="pipeline-card">
                <div className="pipeline-card-head">
                  <span>STAGE 3</span>
                  <Status
                    state={
                      result.paragraphEvidence
                        ? changedCount === 0
                          ? 'ok'
                          : 'warning'
                        : result.textEvidence
                          ? result.textEvidence.differingPages?.length
                            ? 'warning'
                            : 'ok'
                          : 'neutral'
                    }
                  >
                    {result.paragraphEvidence
                      ? changedCount === 0
                        ? 'No changes'
                        : `${changedCount} ${changedCount === 1 ? 'change' : 'changes'}`
                      : result.textEvidence
                        ? 'Checked'
                        : 'File-only'}
                  </Status>
                </div>
                <h3>Text &amp; layout</h3>
                <p>
                  {result.paragraphEvidence
                    ? changedCount === 0
                      ? 'All paragraphs match the original signed document.'
                      : `Found ${countByStatus('modified')} edited, ${countByStatus('added')} added, ${countByStatus('removed')} removed, and ${countByStatus('moved')} moved paragraphs.`
                    : result.paragraphEvidenceUnavailableReason || 'Only file-level comparison was run for this document.'}
                </p>
              </div>
            </article>

            <article className="pipeline-step" role="listitem">
              <div className="pipeline-track">
                <div className={`pipeline-node ${!signatureChecksPass ? 'is-danger' : exactMatch ? 'is-ok' : 'is-warning'}`}>
                  ✓
                </div>
              </div>
              <div className="pipeline-card">
                <div className="pipeline-card-head">
                  <span>VERDICT</span>
                  <Status state={!signatureChecksPass ? 'danger' : exactMatch ? 'ok' : 'warning'}>
                    {!signatureChecksPass ? 'FAILED' : exactMatch ? 'VERIFIED' : 'MODIFIED'}
                  </Status>
                </div>
                <h3>Final result</h3>
                <p>
                  {!signatureChecksPass
                    ? 'Verification failed. Do not trust this copy.'
                    : exactMatch
                      ? '100% authentic and unchanged since signing.'
                      : `Genuine original signature, but this copy has ${changedCount > 0 ? `${changedCount} content ${changedCount === 1 ? 'change' : 'changes'}` : 'file modifications'}.`}
                </p>
              </div>
            </article>
          </div>
        </section>

        {result.paragraphEvidence ? (
          <section className="paragraph-results">
            <div className="changes-header">
              <div>
                <div className="eyebrow">DOCUMENT CHANGES</div>
                <h2>
                  {changedCount
                    ? `${changedCount} ${changedCount === 1 ? 'change' : 'changes'} found`
                    : result.paragraphEvidence.rootMatches
                      ? 'All document text matches'
                      : 'No text changes detected'}
                </h2>
                <div className="changes-meta-capsules">
                  <span className="meta-capsule">{result.paragraphEvidence.originalPageCount} pages</span>
                  <span className="meta-capsule">{result.paragraphEvidence.originalSegmentCount} paragraphs</span>
                  {changedPages.length ? (
                    <span className="meta-capsule is-accent">
                      Changed on {changedPages.length === 1 ? `page ${changedPages[0]}` : `pages ${changedPages.join(', ')}`}
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="changes-view-controls">
                {originalFile && file ? (
                  <>
                    <div className="view-mode-switch" role="group" aria-label="Document view mode">
                      <button
                        type="button"
                        aria-pressed={!sideBySide}
                        onClick={() => setSideBySide(false)}
                      >
                        Unified diff
                      </button>
                      <button
                        type="button"
                        aria-pressed={sideBySide}
                        onClick={() => setSideBySide(true)}
                      >
                        Side-by-side
                      </button>
                    </div>
                    {sideBySide ? (
                      <label className="checkbox-row" style={{ minHeight: 'auto' }}>
                        <input
                          type="checkbox"
                          checked={syncPages}
                          onChange={(e) => setSyncPages(e.target.checked)}
                        />
                        <Link2 size={14} />
                        <span>Sync scroll, zoom &amp; pages</span>
                      </label>
                    ) : null}
                  </>
                ) : null}
                {file ? (
                  <Button
                    variant="secondary"
                    size="small"
                    onClick={() => setFullscreen(true)}
                    aria-label="Open full-screen document viewer"
                  >
                    <Maximize2 size={14} /> Full screen
                  </Button>
                ) : null}
              </div>
            </div>

            {!exactMatch && result.paragraphEvidence.rootMatches ? (
              <div style={{ marginBottom: '1rem' }}>
                <Notice kind="info">
                  The file was re-saved or its metadata changed, but every paragraph of text still matches the original
                  signed document.
                </Notice>
              </div>
            ) : null}

            <div className="changes-summary-strip">
              <div className="summary-pill">
                <Status state={result.paragraphEvidence.indexTrusted ? 'ok' : 'danger'}>
                  {result.paragraphEvidence.indexTrusted ? 'Structure verified' : 'Structure invalid'}
                </Status>
              </div>
              <div className="summary-pill">
                <Status state={result.paragraphEvidence.rootMatches ? 'ok' : 'warning'}>
                  {result.paragraphEvidence.rootMatches ? 'Text matches' : 'Text modified'}
                </Status>
              </div>
              <div className="summary-pill">
                <Status state={result.paragraphEvidence.pageCountMatches ? 'ok' : 'warning'}>
                  {result.paragraphEvidence.originalPageCount} → {result.paragraphEvidence.candidatePageCount} pages
                </Status>
              </div>
              <div className="summary-pill">
                <Status state={result.paragraphEvidence.segmentCountMatches ? 'ok' : 'warning'}>
                  {result.paragraphEvidence.originalSegmentCount} → {result.paragraphEvidence.candidateSegmentCount} paragraphs
                </Status>
              </div>
            </div>
            {changes.length > 0 ? (
              <div
                className="version-hash"
                style={{
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '0.85rem',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                  <Status
                    state={
                      changes[activeChangeIndex]?.status === 'added'
                        ? 'ok'
                        : changes[activeChangeIndex]?.status === 'removed'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {titleCase(changes[activeChangeIndex]?.status || 'modified')}
                  </Status>
                  <strong>
                    Change {activeChangeIndex + 1} of {changes.length}
                  </strong>
                  <span style={{ color: 'var(--mut)' }}>
                    {changes[activeChangeIndex] ? formatChangePageLabel(changes[activeChangeIndex]) : ''}
                  </span>
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <Button variant="secondary" size="small" onClick={() => focusChangeAt(0)} disabled={activeChangeIndex === 0}>
                    <ChevronsLeft size={14} /> First change
                  </Button>
                  <Button variant="secondary" size="small" onClick={() => focusChangeAt(activeChangeIndex + 1)}>
                    Next change <ChevronRight size={14} />
                  </Button>
                  <Button
                    variant="secondary"
                    size="small"
                    onClick={() => focusChangeAt(changes.length - 1)}
                    disabled={activeChangeIndex === changes.length - 1}
                  >
                    Last change <ChevronsRight size={14} />
                  </Button>
                </div>
              </div>
            ) : null}
            {file ? (
              <div className="pdf-workspace-block">
                <PdfDiffLegend changes={changes} />
                {sideBySide && originalFile ? (
                  <div className="pdf-comparison-grid">
                    {renderEvidenceViewer({
                      targetFile: originalFile,
                      viewerChanges: changes,
                      snapshotSide: 'original',
                      title: 'Signed original',
                      controlledPage: originalPage,
                      onPageChange: handleOriginalPageChange,
                      controlledZoom: syncPages ? zoom : undefined,
                      onZoomChange: syncPages ? setZoom : undefined,
                      controlledScroll: syncPages ? scrollPos : undefined,
                      onScrollChange: syncPages ? setScrollPos : undefined,
                      highlightedSegmentId: selectedSegmentId,
                    })}
                    {renderEvidenceViewer({
                      targetFile: file,
                      viewerChanges: changes,
                      snapshotSide: 'current',
                      title: `Candidate ${docKind.toUpperCase()}`,
                      controlledPage: candidatePage,
                      onPageChange: handleCandidatePageChange,
                      controlledZoom: syncPages ? zoom : undefined,
                      onZoomChange: syncPages ? setZoom : undefined,
                      controlledScroll: syncPages ? scrollPos : undefined,
                      onScrollChange: syncPages ? setScrollPos : undefined,
                      highlightedSegmentId: selectedSegmentId,
                    })}
                  </div>
                ) : (
                  renderEvidenceViewer({
                    targetFile: file,
                    viewerChanges: changes,
                    snapshotSide: 'unified',
                    title: 'Document changes',
                    controlledPage: candidatePage,
                    onPageChange: handleCandidatePageChange,
                    controlledZoom: zoom,
                    onZoomChange: setZoom,
                    highlightedSegmentId: selectedSegmentId,
                  })
                )}
              </div>
            ) : (
              <Notice kind="info">Reload the candidate document to see page highlights.</Notice>
            )}

            {fullscreen && file ? (
              <div
                className="pdf-fullscreen-backdrop"
                role="dialog"
                aria-modal="true"
                aria-label="Full screen document diff viewer"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setFullscreen(false);
                }}
              >
                <div className="pdf-fullscreen-window">
                  <div className="pdf-fullscreen-bar">
                    <div className="pdf-fullscreen-title">
                      <strong>Document changes</strong>
                      <span>
                        {changes.length > 0
                          ? `Change ${activeChangeIndex + 1} of ${changes.length}`
                          : `${changedCount} ${changedCount === 1 ? 'change' : 'changes'}`}
                      </span>
                    </div>
                    <div className="changes-view-controls">
                      {changes.length > 0 ? (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <Button variant="secondary" size="small" onClick={() => focusChangeAt(0)} disabled={activeChangeIndex === 0}>
                            <ChevronsLeft size={14} /> First change
                          </Button>
                          <Button variant="secondary" size="small" onClick={() => focusChangeAt(activeChangeIndex + 1)}>
                            Next change <ChevronRight size={14} />
                          </Button>
                          <Button
                            variant="secondary"
                            size="small"
                            onClick={() => focusChangeAt(changes.length - 1)}
                            disabled={activeChangeIndex === changes.length - 1}
                          >
                            Last change <ChevronsRight size={14} />
                          </Button>
                        </div>
                      ) : null}
                      {originalFile ? (
                        <>
                          <div className="view-mode-switch" role="group" aria-label="Full screen view mode">
                            <button
                              type="button"
                              aria-pressed={!sideBySide}
                              onClick={() => setSideBySide(false)}
                            >
                              Unified diff
                            </button>
                            <button
                              type="button"
                              aria-pressed={sideBySide}
                              onClick={() => setSideBySide(true)}
                            >
                              Side-by-side
                            </button>
                          </div>
                          {sideBySide ? (
                            <label className="checkbox-row" style={{ minHeight: 'auto' }}>
                              <input
                                type="checkbox"
                                checked={syncPages}
                                onChange={(e) => setSyncPages(e.target.checked)}
                              />
                              <Link2 size={14} />
                              <span>Sync scroll, zoom &amp; pages</span>
                            </label>
                          ) : null}
                        </>
                      ) : null}
                      <Button variant="secondary" size="small" onClick={() => setFullscreen(false)}>
                        <Minimize2 size={14} /> Exit full screen
                      </Button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label="Close full screen viewer"
                        onClick={() => setFullscreen(false)}
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>
                  <PdfDiffLegend changes={changes} />
                  <div className="pdf-fullscreen-body">
                    {sideBySide && originalFile ? (
                      <div className="pdf-comparison-grid">
                        {renderEvidenceViewer({
                          targetFile: originalFile,
                          viewerChanges: changes,
                          snapshotSide: 'original',
                          title: 'Signed original',
                          controlledPage: originalPage,
                          onPageChange: handleOriginalPageChange,
                          controlledZoom: syncPages ? zoom : undefined,
                          onZoomChange: syncPages ? setZoom : undefined,
                          controlledScroll: syncPages ? scrollPos : undefined,
                          onScrollChange: syncPages ? setScrollPos : undefined,
                          highlightedSegmentId: selectedSegmentId,
                        })}
                        {renderEvidenceViewer({
                          targetFile: file,
                          viewerChanges: changes,
                          snapshotSide: 'current',
                          title: `Candidate ${docKind.toUpperCase()}`,
                          controlledPage: candidatePage,
                          onPageChange: handleCandidatePageChange,
                          controlledZoom: syncPages ? zoom : undefined,
                          onZoomChange: syncPages ? setZoom : undefined,
                          controlledScroll: syncPages ? scrollPos : undefined,
                          onScrollChange: syncPages ? setScrollPos : undefined,
                          highlightedSegmentId: selectedSegmentId,
                        })}
                      </div>
                    ) : (
                      renderEvidenceViewer({
                        targetFile: file,
                        viewerChanges: changes,
                        snapshotSide: 'unified',
                        title: 'Document changes',
                        controlledPage: candidatePage,
                        onPageChange: handleCandidatePageChange,
                        controlledZoom: zoom,
                        onZoomChange: setZoom,
                        highlightedSegmentId: selectedSegmentId,
                      })
                    )}
                  </div>
                </div>
              </div>
            ) : null}
            {changedCount ? (
              <div className="change-list">
                {changes.map((change, index) => {
                  const isSelected = Boolean(selectedSegmentId && change.segmentId === selectedSegmentId);
                  return (
                    <article
                      className={`change-item ${file ? 'is-clickable' : ''} ${isSelected ? 'is-selected' : ''}`}
                      key={`${change.segmentId || index}-${index}`}
                      onClick={() => (file ? focusChange(change) : undefined)}
                      role={file ? 'button' : undefined}
                      tabIndex={file ? 0 : undefined}
                      onKeyDown={(e) => {
                        if (file && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          focusChange(change);
                        }
                      }}
                    >
                      <div className="change-item-heading">
                        <span className={`change-symbol change-${change.status}`}>
                          {change.status === 'added'
                            ? '+'
                            : change.status === 'removed'
                              ? '−'
                              : change.status === 'moved'
                                ? '↗'
                                : '±'}
                        </span>
                        <strong>{titleCase(change.status)} paragraph</strong>
                        <span>
                          {formatChangePageLabel(change)}
                          {file ? ' · Click to jump' : ''}
                        </span>
                      </div>
                      {change.words?.length ? (
                        <div className="word-diff">
                          {change.words.map((word, wordIndex) => (
                            <span key={wordIndex} className={`word-${word.status}`}>
                              {word.text}{' '}
                            </span>
                          ))}
                        </div>
                      ) : change.current?.text || change.original?.text ? (
                        <p>{change.current?.text || change.original?.text}</p>
                      ) : (
                        <p className="private-content">
                          Paragraph text is hidden for public verification. Sign in as the document owner to view text
                          and word-level diffs.
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : null}
          </section>
        ) : result.paragraphEvidenceUnavailableReason ? (
          <Notice kind="warning">
            Paragraph comparison is unavailable: {result.paragraphEvidenceUnavailableReason}. Byte evidence is still
            available above.
          </Notice>
        ) : result.textEvidence ? (
          <section className="proof-section legacy-text-results" style={{ marginBottom: '1.5rem' }}>
            <div className="eyebrow">LEGACY PAGE-LEVEL TEXT EVIDENCE</div>
            <h2>{result.textEvidence.rootMatches ? 'Text root matches' : 'Text content differs'}</h2>
            <div className="paragraph-integrity-checks">
              <CheckRow label="Stored page index" checked={result.textEvidence.indexTrusted} />
              <CheckRow label="Text Merkle root" checked={result.textEvidence.rootMatches} />
              <CheckRow label="Page count" checked={result.textEvidence.pageCountMatches} />
            </div>
            <p>
              {result.textEvidence.originalPageCount} signed pages · {result.textEvidence.candidatePageCount} candidate
              pages
            </p>
            {result.textEvidence.differingPages.length ? (
              <p>
                <strong>Pages with different text:</strong> {result.textEvidence.differingPages.join(', ')}
              </p>
            ) : null}
            {result.textEvidence.unextractablePages.length ? (
              <p>
                <strong>Pages that could not be extracted:</strong>{' '}
                {result.textEvidence.unextractablePages.join(', ')}
              </p>
            ) : null}
            {result.textEvidence.reasons.map((reason, index) => (
              <p key={index}>{reason}</p>
            ))}
            <p className="record-muted">
              This older proof contains page-level commitments, not paragraph geometry. Precise paragraph highlights are
              only available for paragraph-profile proofs.
            </p>
          </section>
        ) : (
          <Notice kind="info">This proof profile does not include paragraph-level evidence. Byte evidence is shown above.</Notice>
        )}

        {!result.paragraphEvidence && file ? (
          <section className="proof-section" style={{ marginBottom: '1.5rem' }}>
            <div className="eyebrow">DOCUMENT PREVIEW</div>
            <h2>Verified {docKind.toUpperCase()}</h2>
            {renderEvidenceViewer({
              targetFile: file,
              title: state?.fileName || `Candidate ${docKind.toUpperCase()}`,
            })}
          </section>
        ) : null}

        {byte.reasons?.length ? (
          <section className="proof-section" style={{ marginBottom: '1.5rem' }}>
            <h2>Verification notes</h2>
            {byte.reasons.map((reason, index) => (
              <p key={index}>{reason}</p>
            ))}
          </section>
        ) : null}

        <div className="results-footer">
          <span>Verification is a point-in-time check against the proof record identified above.</span>
          <Link className="button button-secondary" to={`/proof/${documentId}/${versionId}`}>
            Inspect proof record <ArrowRight size={15} />
          </Link>
        </div>
      </main>
    </PublicLayout>
  );
}

function CheckRow({ label, checked }: { label: string; checked: boolean }) {
  return (
    <div className="check-row">
      {checked ? <CheckCircle2 size={15} className="is-pass" /> : <XCircle size={15} className="is-fail" />}
      <span>{label}</span>
      <strong>{checked ? 'Pass' : 'Fail'}</strong>
    </div>
  );
}
