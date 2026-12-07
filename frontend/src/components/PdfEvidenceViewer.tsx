import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, X, ZoomIn, ZoomOut } from 'lucide-react';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ParagraphChange } from '../lib/api';
import { titleCase } from '../lib/format';
import { Button } from './UI';

GlobalWorkerOptions.workerSrc = workerUrl;
const EMPTY_CHANGES: ParagraphChange[] = [];

interface OverlayBox {
  key: string;
  changeIndex: number;
  change: ParagraphChange;
  rects: Array<{ left: number; top: number; width: number; height: number }>;
  groupLeft: number;
  groupTop: number;
  groupWidth: number;
  groupHeight: number;
  fontFamily: string;
  fontWeight: number;
  fontSizePx: number;
}

export function PdfDiffLegend({ changes }: { changes: ParagraphChange[] }) {
  if (changes.length === 0) return null;
  const countStatus = (status: ParagraphChange['status']) =>
    changes.filter((c) => c.status === status).length;

  return (
    <div className="pdf-legend" aria-label="Diff color legend">
      <span className="pdf-legend-label">Legend:</span>
      <span className="pdf-legend-item status-added">
        <i /> Added ({countStatus('added')})
      </span>
      <span className="pdf-legend-item status-modified">
        <i /> Modified ({countStatus('modified')})
      </span>
      <span className="pdf-legend-item status-removed">
        <i /> Removed ({countStatus('removed')})
      </span>
      <span className="pdf-legend-item status-moved">
        <i /> Moved ({countStatus('moved')})
      </span>
    </div>
  );
}

export function PdfEvidenceViewer({
  file,
  changes = EMPTY_CHANGES,
  snapshotSide = 'unified',
  title,
  controlledPage,
  onPageChange,
  controlledZoom,
  onZoomChange,
  controlledScroll,
  onScrollChange,
  highlightedSegmentId,
  showLegend = false,
}: {
  file: File | Blob;
  changes?: ParagraphChange[];
  snapshotSide?: 'original' | 'current' | 'unified';
  title?: string;
  controlledPage?: number;
  onPageChange?: (page: number) => void;
  controlledZoom?: number;
  onZoomChange?: (zoom: number) => void;
  controlledScroll?: { top: number; left: number } | null;
  onScrollChange?: (pos: { top: number; left: number }) => void;
  highlightedSegmentId?: string | null;
  showLegend?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const isSyncingScrollRef = useRef(false);
  const [pageCount, setPageCount] = useState(0);
  const [internalPage, setInternalPage] = useState(1);
  const [internalZoom, setInternalZoom] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [overlays, setOverlays] = useState<OverlayBox[]>([]);
  const [activeOverlayKey, setActiveOverlayKey] = useState<string | null>(null);

  const pageNumber = controlledPage ?? internalPage;
  const zoomMultiplier = controlledZoom ?? internalZoom;
  const zoomRef = useRef(zoomMultiplier);
  zoomRef.current = zoomMultiplier;
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;

  const setZoom = (next: number) => {
    const clamped = Math.max(0.5, Math.min(3, Number(next.toFixed(2))));
    if (onZoomChangeRef.current) onZoomChangeRef.current(clamped);
    else setInternalZoom(clamped);
  };

  // Automatically scroll the PDF viewport (X and Y) to center the highlighted change whenever overlays finish rendering.
  useEffect(() => {
    if (busy || !highlightedSegmentId || overlays.length === 0) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const target = overlays.find((o) => o.change.segmentId === highlightedSegmentId);
    if (!target) return;

    const stage = wrap.querySelector('.pdf-page-stage') as HTMLElement | null;
    const stageTop = stage ? stage.offsetTop : 0;
    const stageLeft = stage ? stage.offsetLeft : 0;

    const targetTop = Math.max(0, stageTop + target.groupTop - (wrap.clientHeight - target.groupHeight) / 2);
    const targetLeft = Math.max(0, stageLeft + target.groupLeft - (wrap.clientWidth - target.groupWidth) / 2);
    wrap.scrollTo({ top: targetTop, left: targetLeft, behavior: 'smooth' });
  }, [highlightedSegmentId, overlays, busy]);

  // Non-passive wheel & pinch listeners so Ctrl/Cmd+scroll or trackpad pinch
  // zooms ONLY the PDF and never zooms the surrounding browser page.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const step = e.deltaY < 0 ? 0.15 : -0.15;
        setZoom(zoomRef.current + step);
      }
    };

    const handleGesture = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };

    let lastPinchDist: number | null = null;
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        e.stopPropagation();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        if (lastPinchDist !== null && Math.abs(dist - lastPinchDist) > 4) {
          setZoom(zoomRef.current + (dist > lastPinchDist ? 0.08 : -0.08));
          lastPinchDist = dist;
        } else if (lastPinchDist === null) {
          lastPinchDist = dist;
        }
      }
    };
    const handleTouchEnd = () => {
      lastPinchDist = null;
    };

    wrap.addEventListener('wheel', handleWheel, { passive: false });
    wrap.addEventListener('gesturestart', handleGesture, { passive: false });
    wrap.addEventListener('gesturechange', handleGesture, { passive: false });
    wrap.addEventListener('gestureend', handleGesture, { passive: false });
    wrap.addEventListener('touchmove', handleTouchMove, { passive: false });
    wrap.addEventListener('touchend', handleTouchEnd);

    return () => {
      wrap.removeEventListener('wheel', handleWheel);
      wrap.removeEventListener('gesturestart', handleGesture);
      wrap.removeEventListener('gesturechange', handleGesture);
      wrap.removeEventListener('gestureend', handleGesture);
      wrap.removeEventListener('touchmove', handleTouchMove);
      wrap.removeEventListener('touchend', handleTouchEnd);
    };
  }, []);

  const setPage = (next: number) => {
    const clamped = Math.max(1, pageCount ? Math.min(pageCount, next) : next);
    setActiveOverlayKey(null);
    if (onPageChange) onPageChange(clamped);
    else setInternalPage(clamped);
  };

  // Sync scroll position from sibling viewer
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || !controlledScroll) return;
    if (Math.abs(wrap.scrollTop - controlledScroll.top) < 2 && Math.abs(wrap.scrollLeft - controlledScroll.left) < 2) {
      return;
    }
    isSyncingScrollRef.current = true;
    wrap.scrollTop = controlledScroll.top;
    wrap.scrollLeft = controlledScroll.left;
    window.requestAnimationFrame(() => {
      isSyncingScrollRef.current = false;
    });
  }, [controlledScroll]);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: { promise: Promise<any>; destroy?: () => Promise<void> } | null = null;
    let pdfDoc: { numPages: number; getPage: (n: number) => Promise<any>; destroy?: () => Promise<void> } | null = null;

    setBusy(true);
    setError('');
    setOverlays([]);

    (async () => {
      try {
        const data = await file.arrayBuffer();
        if (cancelled) return;
        loadingTask = getDocument({ data });
        pdfDoc = await loadingTask.promise;
        if (cancelled || !pdfDoc) {
          if (pdfDoc && typeof pdfDoc.destroy === 'function') void pdfDoc.destroy();
          return;
        }

        setPageCount(pdfDoc.numPages);
        const safePage = Math.min(Math.max(1, pageNumber), pdfDoc.numPages);
        if (safePage !== pageNumber) {
          setPage(safePage);
          return;
        }

        const page = await pdfDoc.getPage(safePage);
        if (cancelled) return;

        const canvas = canvasRef.current;
        const wrap = wrapRef.current;
        if (!canvas || !wrap) return;

        const containerWidth = Math.max(260, (wrap.clientWidth || 720) - 32);
        const base = page.getViewport({ scale: 1 });
        const fitScale = Math.min(1.45, containerWidth / base.width);
        const scale = Math.max(0.45, Math.min(4.2, fitScale * zoomMultiplier));
        const viewport = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        setStageSize({ width: viewport.width, height: viewport.height });

        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas rendering is unavailable in this browser.');
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
        await page.render({ canvasContext: context, viewport }).promise;
        if (cancelled) return;

        let detectedFontFamily = 'Helvetica, Arial, sans-serif';
        let bodyFontSizePx = 11 * scale;
        let headingFontSizePx = 12.5 * scale;
        try {
          const textContent = await page.getTextContent();
          const styles = (textContent.styles || {}) as Record<string, { fontFamily?: string }>;
          const firstStyle = Object.values(styles)[0];
          if (firstStyle?.fontFamily) {
            if (/serif/i.test(firstStyle.fontFamily) && !/sans-serif/i.test(firstStyle.fontFamily)) {
              detectedFontFamily = 'Georgia, "Times New Roman", Times, serif';
            } else if (/monospace/i.test(firstStyle.fontFamily)) {
              detectedFontFamily = 'ui-monospace, "Courier New", monospace';
            } else {
              detectedFontFamily = `${firstStyle.fontFamily}, Helvetica, Arial, sans-serif`;
            }
          }
          const bodySizes: number[] = [];
          const boldSizes: number[] = [];
          for (const item of textContent.items as Array<{ transform?: number[]; fontName?: string; str?: string }>) {
            if (!item.transform || !item.str?.trim()) continue;
            const ptSize = Math.hypot(item.transform[0], item.transform[1]);
            if (ptSize <= 0) continue;
            const styleFamily = item.fontName ? styles[item.fontName]?.fontFamily || '' : '';
            if (/bold|black|heavy/i.test(styleFamily) || /bold/i.test(item.fontName || '')) {
              boldSizes.push(ptSize * scale);
            } else {
              bodySizes.push(ptSize * scale);
            }
          }
          if (bodySizes.length > 0) {
            bodySizes.sort((a, b) => a - b);
            bodyFontSizePx = bodySizes[Math.floor(bodySizes.length / 2)];
          }
          if (boldSizes.length > 0) {
            boldSizes.sort((a, b) => a - b);
            headingFontSizePx = boldSizes[Math.floor(boldSizes.length / 2)];
          }
        } catch {
          // Keep scale-based fallbacks
        }

        const resolveSnapshot = (change: ParagraphChange) => {
          if (snapshotSide === 'original') return change.original;
          if (snapshotSide === 'current') return change.current;
          // Unified mode: show current position for added/modified/moved,
          // and fall back to original position for removed paragraphs.
          return change.current || change.original;
        };

        const pageChanges = changes
          .map((change, index) => ({ change, index, snapshot: resolveSnapshot(change) }))
          .filter(({ snapshot }) => snapshot && snapshot.page === safePage);

        const computedOverlays: OverlayBox[] = [];
        for (const { change, index, snapshot } of pageChanges) {
          if (!snapshot) continue;
          const rawRects = snapshot.lineBounds?.length
            ? snapshot.lineBounds
            : snapshot.bounds
              ? [snapshot.bounds]
              : [];

          const rects = rawRects.map((rect) => {
            const p1 = viewport.convertToViewportPoint(rect[0], rect[1]);
            const p2 = viewport.convertToViewportPoint(rect[2], rect[3]);
            const left = Math.min(p1[0], p2[0]);
            const top = Math.min(p1[1], p2[1]);
            const width = Math.max(2, Math.abs(p2[0] - p1[0]));
            const height = Math.max(4, Math.abs(p2[1] - p1[1]));
            return { left, top, width, height };
          });

          if (rects.length > 0) {
            const minTop = Math.min(...rects.map((r) => r.top));
            const minLeft = Math.min(...rects.map((r) => r.left));
            const maxBottom = Math.max(...rects.map((r) => r.top + r.height));
            const maxRight = Math.max(...rects.map((r) => r.left + r.width));
            const textStr = change.original?.text || '';
            const looksLikeHeading = rects.length === 1 && textStr.length < 70 && textStr === textStr.toUpperCase();
            computedOverlays.push({
              key: `${change.segmentId || 'seg'}-${index}`,
              changeIndex: index,
              change,
              rects: rects.map((r) => ({
                left: r.left - minLeft,
                top: r.top - minTop,
                width: r.width,
                height: r.height,
              })),
              groupLeft: minLeft,
              groupTop: minTop,
              groupWidth: Math.max(4, maxRight - minLeft),
              groupHeight: Math.max(4, maxBottom - minTop),
              fontFamily: detectedFontFamily,
              fontWeight: looksLikeHeading ? 700 : 400,
              fontSizePx: (looksLikeHeading ? headingFontSizePx : bodyFontSizePx) * 0.94,
            });
          }
        }

        setOverlays(computedOverlays);
        setBusy(false);
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Could not render this PDF.');
          setBusy(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (pdfDoc && typeof pdfDoc.destroy === 'function') {
        void pdfDoc.destroy().catch(() => {});
      } else if (loadingTask && typeof loadingTask.destroy === 'function') {
        void loadingTask.destroy().catch(() => {});
      }
    };
  }, [file, pageNumber, zoomMultiplier, changes, snapshotSide]);

  const hasChangesOnPage = overlays.length > 0;
  const activeOverlay = overlays.find((o) => o.key === activeOverlayKey) || null;

  const statusSymbol = (status: ParagraphChange['status']) =>
    status === 'added' ? '+' : status === 'removed' ? '−' : status === 'moved' ? '↗' : '±';

  return (
    <section className="pdf-viewer" aria-label={title || 'PDF diff viewer'}>
      <div className="pdf-toolbar">
        <div className="pdf-toolbar-title">
          <FileText size={16} />
          <span>{title || (snapshotSide === 'original' ? 'Original signed PDF' : 'Document changes')}</span>
        </div>
        <div className="pdf-toolbar-actions">
          <div className="pdf-zoom-controls" aria-label="Zoom controls">
            <Button
              variant="quiet"
              size="small"
              aria-label="Zoom out"
              disabled={zoomMultiplier <= 0.5}
              onClick={() => setZoom(zoomMultiplier - 0.25)}
            >
              <ZoomOut size={15} />
            </Button>
            <button
              type="button"
              className="button button-quiet button-small"
              style={{ minWidth: '3.4rem', padding: '0 0.35rem' }}
              title="Reset zoom to 100%"
              onClick={() => setZoom(1)}
            >
              {Math.round(zoomMultiplier * 100)}%
            </button>
            <Button
              variant="quiet"
              size="small"
              aria-label="Zoom in"
              disabled={zoomMultiplier >= 3}
              onClick={() => setZoom(zoomMultiplier + 0.25)}
            >
              <ZoomIn size={15} />
            </Button>
          </div>
          <div className="pdf-page-controls" aria-label="Page controls">
            <Button
              variant="quiet"
              size="small"
              aria-label="Previous page"
              disabled={pageNumber <= 1}
              onClick={() => setPage(pageNumber - 1)}
            >
              <ChevronLeft size={16} />
            </Button>
            <span>
              {pageNumber}
              {pageCount ? ` / ${pageCount}` : ''}
            </span>
            <Button
              variant="quiet"
              size="small"
              aria-label="Next page"
              disabled={!pageCount || pageNumber >= pageCount}
              onClick={() => setPage(pageNumber + 1)}
            >
              <ChevronRight size={16} />
            </Button>
          </div>
        </div>
      </div>

      {showLegend && changes.length > 0 ? <PdfDiffLegend changes={changes} /> : null}

      <div
        className="pdf-canvas-wrap"
        ref={wrapRef}
        onScroll={(e) => {
          if (isSyncingScrollRef.current || !onScrollChange) return;
          const el = e.currentTarget;
          onScrollChange({ top: el.scrollTop, left: el.scrollLeft });
        }}
      >
        {busy ? <div className="pdf-loading">Preparing page…</div> : null}
        {error ? <div className="pdf-loading pdf-error">{error}</div> : null}
        <div
          className="pdf-page-stage"
          style={stageSize.width ? { width: stageSize.width, height: stageSize.height } : undefined}
        >
          <canvas ref={canvasRef} aria-label={`PDF page ${pageNumber}`} />
          {!error && !busy && overlays.length > 0 ? (
            <div className="pdf-overlay-layer" aria-label="Highlighted changes on page">
              {overlays.map((overlay) => {
                const isSelected =
                  activeOverlayKey === overlay.key ||
                  Boolean(highlightedSegmentId && overlay.change.segmentId === highlightedSegmentId);
                return (
                  <button
                    key={overlay.key}
                    type="button"
                    className={`pdf-overlay-group status-${overlay.change.status} ${isSelected ? 'is-selected' : ''}`}
                    style={{
                      left: `${overlay.groupLeft}px`,
                      top: `${overlay.groupTop}px`,
                      width: `${overlay.groupWidth}px`,
                      height: `${overlay.groupHeight}px`,
                    }}
                    aria-label={`${titleCase(overlay.change.status)} paragraph #${overlay.changeIndex + 1}. Click to inspect diff.`}
                    onClick={() =>
                      setActiveOverlayKey((prev) => (prev === overlay.key ? null : overlay.key))
                    }
                  >
                    <span className="pdf-overlay-block" />
                    <span className="pdf-overlay-badge">
                      {statusSymbol(overlay.change.status)} {overlay.changeIndex + 1}
                    </span>
                  </button>
                );
              })}

              {activeOverlay ? (
                <div
                  className="pdf-diff-popover"
                  role="dialog"
                  aria-label="Paragraph diff details"
                  style={{
                    top: `${Math.min(Math.max(8, activeOverlay.groupTop + activeOverlay.groupHeight + 8), Math.max(8, stageSize.height - 180))}px`,
                    left: `${Math.min(Math.max(8, activeOverlay.groupLeft), Math.max(8, stageSize.width - 300))}px`,
                  }}
                >
                  <div className="pdf-diff-popover-head">
                    <strong>
                      {statusSymbol(activeOverlay.change.status)} #{activeOverlay.changeIndex + 1} ·{' '}
                      {titleCase(activeOverlay.change.status)}
                      {activeOverlay.change.status === 'moved' &&
                      activeOverlay.change.original?.page &&
                      activeOverlay.change.current?.page
                        ? ` (Page ${activeOverlay.change.original.page} → ${activeOverlay.change.current.page})`
                        : ''}
                    </strong>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Close diff popover"
                      onClick={() => setActiveOverlayKey(null)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                  {activeOverlay.change.words?.length ? (
                    <div className="word-diff">
                      {activeOverlay.change.words.map((w, i) => (
                        <span key={i} className={`word-${w.status}`}>
                          {w.text}{' '}
                        </span>
                      ))}
                    </div>
                  ) : activeOverlay.change.status === 'removed' && activeOverlay.change.original?.text ? (
                    <div className="word-diff">
                      <span className="word-removed">{activeOverlay.change.original.text}</span>
                    </div>
                  ) : activeOverlay.change.status === 'added' && activeOverlay.change.current?.text ? (
                    <div className="word-diff">
                      <span className="word-added">{activeOverlay.change.current.text}</span>
                    </div>
                  ) : activeOverlay.change.current?.text || activeOverlay.change.original?.text ? (
                    <p className="pdf-diff-popover-text">
                      {activeOverlay.change.current?.text || activeOverlay.change.original?.text}
                    </p>
                  ) : (
                    <p className="private-content">
                      Paragraph text is hidden for public verification.
                    </p>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        {!error && hasChangesOnPage ? (
          <div className="pdf-page-note">
            Click any highlighted section on the page to see exactly what changed.
          </div>
        ) : null}
      </div>
    </section>
  );
}
