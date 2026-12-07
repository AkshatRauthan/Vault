import { useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import { FileText, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { ParagraphChange } from '../lib/api';
import { titleCase } from '../lib/format';
import { PdfDiffLegend } from './PdfEvidenceViewer';
import { Button } from './UI';

const EMPTY_CHANGES: ParagraphChange[] = [];

function normalizeText(value: string | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function getTargetText(
  change: ParagraphChange,
  snapshotSide: 'original' | 'current' | 'unified',
): string {
  if (snapshotSide === 'original') {
    return normalizeText(change.original?.text);
  }
  return normalizeText(change.current?.text ?? change.original?.text);
}

export function DocxEvidenceViewer({
  file,
  changes = EMPTY_CHANGES,
  snapshotSide = 'unified',
  title,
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
  controlledZoom?: number;
  onZoomChange?: (zoom: number) => void;
  controlledScroll?: { top: number; left: number } | null;
  onScrollChange?: (pos: { top: number; left: number }) => void;
  highlightedSegmentId?: string | null;
  showLegend?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const isSyncingScrollRef = useRef(false);
  const [internalZoom, setInternalZoom] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [selectedChange, setSelectedChange] = useState<ParagraphChange | null>(null);

  const zoomMultiplier = controlledZoom ?? internalZoom;
  const setZoom = (nextZoom: number) => {
    const clamped = Math.min(2, Math.max(0.5, Number(nextZoom.toFixed(2))));
    if (onZoomChange) {
      onZoomChange(clamped);
    } else {
      setInternalZoom(clamped);
    }
  };

  // Render DOCX into DOM using docx-preview (preserves embedded images, tables, graphics)
  useEffect(() => {
    let cancelled = false;
    const stage = stageRef.current;
    if (!stage) return;

    setBusy(true);
    setError('');
    setSelectedChange(null);

    (async () => {
      try {
        const buffer = await file.arrayBuffer();
        if (cancelled || !stageRef.current) return;
        stageRef.current.innerHTML = '';
        await renderAsync(buffer, stageRef.current, undefined, {
          className: 'docx',
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          ignoreFonts: false,
          breakPages: true,
          ignoreLastRenderedPageBreak: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true,
          useBase64URL: true,
        });
        if (!cancelled) {
          setBusy(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to render DOCX preview.');
          setBusy(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [file]);

  // Apply paragraph-level diff highlights onto rendered <p> elements
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || busy || error) return;

    const paragraphs = Array.from(stage.querySelectorAll<HTMLElement>('p'));
    for (const p of paragraphs) {
      p.classList.remove(
        'docx-diff-block',
        'status-added',
        'status-modified',
        'status-removed',
        'status-moved',
        'is-selected',
      );
      delete p.dataset.segmentId;
      delete p.dataset.changeIndex;
      p.onclick = null;
    }

    if (changes.length === 0) return;

    const usedParagraphs = new Set<HTMLElement>();
    const normalizedTexts = paragraphs.map((p) => normalizeText(p.textContent ?? ''));

    changes.forEach((change, index) => {
      if (snapshotSide === 'original' && change.status === 'added') return;
      if (snapshotSide === 'current' && change.status === 'removed') return;

      const target = getTargetText(change, snapshotSide);
      if (!target) return;

      let matchedEl: HTMLElement | null = null;
      for (let i = 0; i < paragraphs.length; i += 1) {
        const el = paragraphs[i];
        if (usedParagraphs.has(el)) continue;
        const text = normalizedTexts[i];
        if (!text) continue;
        if (text === target || (target.length >= 24 && text.includes(target))) {
          matchedEl = el;
          break;
        }
      }

      if (!matchedEl) return;
      usedParagraphs.add(matchedEl);
      matchedEl.classList.add('docx-diff-block', `status-${change.status}`);
      if (change.segmentId) {
        matchedEl.dataset.segmentId = change.segmentId;
      }
      matchedEl.dataset.changeIndex = String(index);
      matchedEl.title = `${titleCase(change.status)} paragraph — click to inspect`;
      matchedEl.onclick = (event) => {
        event.stopPropagation();
        setSelectedChange((prev) => (prev === change ? null : change));
      };
    });
  }, [busy, error, changes, snapshotSide]);

  // Highlight & scroll to externally selected segmentId
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || busy || error) return;

    const blocks = Array.from(stage.querySelectorAll<HTMLElement>('.docx-diff-block'));
    for (const block of blocks) {
      block.classList.remove('is-selected');
    }

    if (!highlightedSegmentId) return;
    const target = blocks.find((el) => el.dataset.segmentId === highlightedSegmentId);
    if (target) {
      target.classList.add('is-selected');
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedSegmentId, busy, error, changes]);

  // Sync scroll position when controlled externally
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || !controlledScroll) return;
    if (
      Math.abs(wrap.scrollTop - controlledScroll.top) < 2 &&
      Math.abs(wrap.scrollLeft - controlledScroll.left) < 2
    ) {
      return;
    }
    isSyncingScrollRef.current = true;
    wrap.scrollTop = controlledScroll.top;
    wrap.scrollLeft = controlledScroll.left;
    requestAnimationFrame(() => {
      isSyncingScrollRef.current = false;
    });
  }, [controlledScroll]);

  return (
    <div className="pdf-viewer docx-viewer">
      <div className="pdf-toolbar">
        <div className="pdf-toolbar-title">
          <FileText size={16} />
          <span>{title || 'DOCX Document'}</span>
        </div>
        <div className="pdf-toolbar-actions">
          <div className="pdf-zoom-controls">
            <Button
              type="button"
              variant="quiet"
              size="small"
              onClick={() => setZoom(zoomMultiplier - 0.15)}
              disabled={zoomMultiplier <= 0.5}
              aria-label="Zoom out"
            >
              <ZoomOut size={15} />
            </Button>
            <span>{Math.round(zoomMultiplier * 100)}%</span>
            <Button
              type="button"
              variant="quiet"
              size="small"
              onClick={() => setZoom(zoomMultiplier + 0.15)}
              disabled={zoomMultiplier >= 2}
              aria-label="Zoom in"
            >
              <ZoomIn size={15} />
            </Button>
          </div>
        </div>
      </div>

      {showLegend ? <PdfDiffLegend changes={changes} /> : null}

      <div
        className="pdf-canvas-wrap docx-canvas-wrap"
        ref={wrapRef}
        onScroll={() => {
          if (isSyncingScrollRef.current || !onScrollChange || !wrapRef.current) return;
          onScrollChange({
            top: wrapRef.current.scrollTop,
            left: wrapRef.current.scrollLeft,
          });
        }}
      >
        {busy ? <div className="pdf-status-note">Rendering DOCX pages & graphics…</div> : null}
        {error ? <div className="pdf-status-note error">{error}</div> : null}
        <div
          ref={stageRef}
          className="docx-stage"
          style={{
            transform: `scale(${zoomMultiplier})`,
            transformOrigin: 'top center',
            display: error ? 'none' : 'block',
          }}
        />
      </div>

      {selectedChange ? (
        <div className="docx-diff-popover" role="dialog" aria-label="Paragraph diff details">
          <div className="docx-diff-popover-head">
            <span className={`docx-diff-badge status-${selectedChange.status}`}>
              {titleCase(selectedChange.status)}
            </span>
            <button
              type="button"
              className="docx-diff-close"
              onClick={() => setSelectedChange(null)}
              aria-label="Close diff details"
            >
              <X size={14} />
            </button>
          </div>
          {selectedChange.words?.length ? (
            <div className="docx-diff-words">
              {selectedChange.words.map((token, idx) => (
                <span key={idx} className={`docx-word status-${token.status}`}>
                  {token.text}{' '}
                </span>
              ))}
            </div>
          ) : (
            <div className="docx-diff-words">
              {selectedChange.current?.text || selectedChange.original?.text || 'No text preview'}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
