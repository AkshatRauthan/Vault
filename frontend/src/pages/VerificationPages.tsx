import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, FileCheck2, Link2, Maximize2, Minimize2, UploadCloud, X, XCircle } from 'lucide-react';
import { api, MAX_UPLOAD_BYTES, type ParagraphChange, type VerificationResult } from '../lib/api';
import { errorMessage, formatBytes, shortId, titleCase } from '../lib/format';
import { Button, Notice, PageHeading, Status } from '../components/UI';
import { PublicLayout } from '../components/Layouts';
import { useAuth } from '../auth/AuthContext';
import { PdfDiffLegend, PdfEvidenceViewer } from '../components/PdfEvidenceViewer';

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
      setError('Choose the candidate PDF you want to verify.');
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Choose a PDF file.');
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
          eyebrow="VERIFY A PDF"
          title="Check a document for changes"
          description="Upload your PDF below. Vault will verify its digital signature and highlight any paragraphs that were added, edited, removed, or moved."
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
              <strong>{file ? file.name : 'Drop your PDF here or click to browse'}</strong>
              <span>
                {file
                  ? `${formatBytes(file.size)} · ready to check`
                  : 'Select the PDF copy you want to verify against the original.'}
              </span>
              <input
                id="candidate-pdf"
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => chooseCandidate(e.target.files?.[0] || null)}
              />
            </label>
          </div>
          <div className="verify-privacy-note">
            <FileCheck2 size={17} />
            <p>
              Anyone can verify a PDF without an account. For privacy, only the document owner can read the original
              text—public checks still highlight where changes happened.
            </p>
          </div>
          {error ? <Notice kind="error">{error}</Notice> : null}
          <Button type="submit" block loading={busy} disabled={!file}>
            Check PDF now <ArrowRight size={16} />
          </Button>
        </form>
      </main>
    </PublicLayout>
  );
}

export function VerifyResultsPage() {
  const { documentId = '', versionId = '' } = useParams();
  const location = useLocation();
  const state = location.state as { result?: VerificationResult; file?: File; fileName?: string } | null;
  const result = state?.result;
  const file = state?.file;
  const { user } = useAuth();
  const [originalFile, setOriginalFile] = useState<Blob | null>(null);
  const [originalPage, setOriginalPage] = useState(1);
  const [candidatePage, setCandidatePage] = useState(1);
  const [syncPages, setSyncPages] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [scrollPos, setScrollPos] = useState<{ top: number; left: number } | null>(null);
  const [sideBySide, setSideBySide] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);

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
            description="This report is kept in the browser navigation state and is no longer available in this tab. Submit the candidate PDF again to generate a fresh report."
          />
          <Link className="button button-primary" to={`/verify/${documentId}/${versionId}`}>
            Upload candidate PDF <ArrowRight size={15} />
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

  function focusChange(change: ParagraphChange) {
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
          <Link to={`/verify/${documentId}/${versionId}`}>← Verify another PDF</Link>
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
                  : 'Changes detected in this PDF.'}
            </h1>
            <p>
              {state?.fileName || 'Uploaded PDF'} compared against signed version <code>{shortId(versionId, 10)}</code>.
            </p>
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

        <section className="evidence-grid">
          <article className="evidence-cell">
            <div className="evidence-cell-heading">
              <span>SIGNATURE &amp; AUTHENTICITY</span>
              <Status state={proofTrusted ? 'ok' : signatureChecksPass ? 'warning' : 'danger'}>
                {proofStatusLabel}
              </Status>
            </div>
            <h2>
              {signatureChecksPass
                ? keyTrustAcceptable
                  ? 'Signed & authentic'
                  : byte.keyStatus === 'revoked'
                    ? 'Signature valid · key was revoked'
                    : 'Signature valid · key status unknown'
                : 'Signature check failed'}
            </h2>
            <p>
              Confirms this record was genuinely signed by the document owner and hasn't been forged.
            </p>
            <div className="check-list">
              <CheckRow label="Vault platform certificate" checked={byte.certificateValid} />
              <CheckRow label="Signer identity match" checked={byte.signerBinding} />
              <CheckRow label="Digital signature" checked={byte.signatureValid} />
            </div>
          </article>

          <article className="evidence-cell">
            <div className="evidence-cell-heading">
              <span>FILE COMPARISON</span>
              <Status state={exactMatch ? 'ok' : 'warning'}>{exactMatch ? 'Exact match' : 'Modified'}</Status>
            </div>
            <h2>{exactMatch ? 'Identical to original' : 'File differs from original'}</h2>
            <p>
              {exactMatch
                ? 'Every byte of your PDF matches the original signed document.'
                : 'This PDF is not identical to the signed version.'}
            </p>
            <div className="size-comparison">
              <div>
                <span>Original size</span>
                <strong>{formatBytes(byte.originalSize)}</strong>
              </div>
              <div>
                <span>Uploaded file</span>
                <strong>{formatBytes(byte.candidateSize)}</strong>
              </div>
            </div>
            {typeof byte.sizeMatches === 'boolean' ? (
              <div className="detail-row">
                <span>File size match</span>
                <strong>{byte.sizeMatches ? 'Same size' : 'Different size'}</strong>
              </div>
            ) : null}
          </article>

          <article className="evidence-cell">
            <div className="evidence-cell-heading">
              <span>TAMPER-PROOF RECORD</span>
              <Status state={byte.indexTrusted ? 'ok' : 'warning'}>
                {byte.indexTrusted ? 'Verified' : 'Unavailable'}
              </Status>
            </div>
            <h2>{byte.indexTrusted ? 'Proof record intact' : 'Record needs attention'}</h2>
            <p>
              Confirms Vault's stored file fingerprint hasn't been altered since the document was signed.
            </p>
            <div className="detail-row" style={{ marginTop: 'auto' }}>
              <span>Signing key status</span>
              <strong>{titleCase(byte.keyStatus)}</strong>
            </div>
          </article>
        </section>

        {!exactMatch && byte.differingChunks.length ? (
          <section className="byte-diff-section">
            <div className="section-title-row">
              <div>
                <div className="eyebrow">BYTE LOCALIZATION</div>
                <h2>Different file regions</h2>
                <p>
                  {byte.differingChunks.length} differing chunks returned
                  {byte.differingChunks.length === 100 ? ' (100-chunk display cap reached)' : ''}. These are positional
                  64 KiB byte ranges, not page or paragraph locations.
                </p>
              </div>
              <span className="record-muted">FIRST CHUNK {byte.firstDifferingChunk ?? '—'}</span>
            </div>
            <p className="byte-localization-note">
              {byte.localization || 'Positional chunk comparison. Ranges after a size change may be shifted.'}
            </p>
            <details className="chunk-diff-details">
              <summary>Inspect byte ranges</summary>
              <div className="chunk-diff-list">
                {byte.differingChunks.slice(0, 20).map((chunk) => (
                  <div className="chunk-diff-row" key={chunk.index}>
                    <strong>Chunk {chunk.index}</strong>
                    <span>
                      <small>Original</small>
                      <code>
                        {chunk.original
                          ? `${chunk.original.from.toLocaleString()}–${chunk.original.to.toLocaleString()}`
                          : 'No corresponding bytes'}
                      </code>
                    </span>
                    <span>
                      <small>Candidate</small>
                      <code>
                        {chunk.candidate
                          ? `${chunk.candidate.from.toLocaleString()}–${chunk.candidate.to.toLocaleString()}`
                          : 'No corresponding bytes'}
                      </code>
                    </span>
                  </div>
                ))}
              </div>
              {byte.differingChunks.length > 20 ? (
                <p className="record-muted" style={{ marginTop: '0.75rem' }}>
                  Showing the first 20 of {byte.differingChunks.length} returned chunks.
                </p>
              ) : null}
            </details>
          </section>
        ) : null}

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
                    <div className="view-mode-switch" role="group" aria-label="PDF view mode">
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
                    aria-label="Open full-screen PDF viewer"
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
            {file ? (
              <div className="pdf-workspace-block">
                <PdfDiffLegend changes={changes} />
                {sideBySide && originalFile ? (
                  <div className="pdf-comparison-grid">
                    <PdfEvidenceViewer
                      file={originalFile}
                      changes={changes}
                      snapshotSide="original"
                      title="Signed original"
                      controlledPage={originalPage}
                      onPageChange={handleOriginalPageChange}
                      controlledZoom={syncPages ? zoom : undefined}
                      onZoomChange={syncPages ? setZoom : undefined}
                      controlledScroll={syncPages ? scrollPos : undefined}
                      onScrollChange={syncPages ? setScrollPos : undefined}
                      highlightedSegmentId={selectedSegmentId}
                    />
                    <PdfEvidenceViewer
                      file={file}
                      changes={changes}
                      snapshotSide="current"
                      title="Candidate PDF"
                      controlledPage={candidatePage}
                      onPageChange={handleCandidatePageChange}
                      controlledZoom={syncPages ? zoom : undefined}
                      onZoomChange={syncPages ? setZoom : undefined}
                      controlledScroll={syncPages ? scrollPos : undefined}
                      onScrollChange={syncPages ? setScrollPos : undefined}
                      highlightedSegmentId={selectedSegmentId}
                    />
                  </div>
                ) : (
                  <PdfEvidenceViewer
                    file={file}
                    changes={changes}
                    snapshotSide="unified"
                    title="Document changes"
                    controlledPage={candidatePage}
                    onPageChange={handleCandidatePageChange}
                    controlledZoom={zoom}
                    onZoomChange={setZoom}
                    highlightedSegmentId={selectedSegmentId}
                  />
                )}
              </div>
            ) : (
              <Notice kind="info">Reload the candidate PDF to see page highlights.</Notice>
            )}

            {fullscreen && file ? (
              <div
                className="pdf-fullscreen-backdrop"
                role="dialog"
                aria-modal="true"
                aria-label="Full screen PDF diff viewer"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setFullscreen(false);
                }}
              >
                <div className="pdf-fullscreen-window">
                  <div className="pdf-fullscreen-bar">
                    <div className="pdf-fullscreen-title">
                      <strong>Document changes</strong>
                      <span>{changedCount} {changedCount === 1 ? 'change' : 'changes'}</span>
                    </div>
                    <div className="changes-view-controls">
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
                        <PdfEvidenceViewer
                          file={originalFile}
                          changes={changes}
                          snapshotSide="original"
                          title="Signed original"
                          controlledPage={originalPage}
                          onPageChange={handleOriginalPageChange}
                          controlledZoom={syncPages ? zoom : undefined}
                          onZoomChange={syncPages ? setZoom : undefined}
                          controlledScroll={syncPages ? scrollPos : undefined}
                          onScrollChange={syncPages ? setScrollPos : undefined}
                          highlightedSegmentId={selectedSegmentId}
                        />
                        <PdfEvidenceViewer
                          file={file}
                          changes={changes}
                          snapshotSide="current"
                          title="Candidate PDF"
                          controlledPage={candidatePage}
                          onPageChange={handleCandidatePageChange}
                          controlledZoom={syncPages ? zoom : undefined}
                          onZoomChange={syncPages ? setZoom : undefined}
                          controlledScroll={syncPages ? scrollPos : undefined}
                          onScrollChange={syncPages ? setScrollPos : undefined}
                          highlightedSegmentId={selectedSegmentId}
                        />
                      </div>
                    ) : (
                      <PdfEvidenceViewer
                        file={file}
                        changes={changes}
                        snapshotSide="unified"
                        title="Document changes"
                        controlledPage={candidatePage}
                        onPageChange={handleCandidatePageChange}
                        controlledZoom={zoom}
                        onZoomChange={setZoom}
                        highlightedSegmentId={selectedSegmentId}
                      />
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
