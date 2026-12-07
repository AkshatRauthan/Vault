import { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import { ChevronLeft, ChevronRight, Presentation, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { ParagraphChange } from '../lib/api';
import { titleCase } from '../lib/format';
import { PdfDiffLegend } from './PdfEvidenceViewer';
import { Button } from './UI';

const EMPTY_CHANGES: ParagraphChange[] = [];

interface SlideShape {
  kind: 'text' | 'image' | 'table';
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  bgColor?: string;
  paragraphs?: string[];
  imgSrc?: string;
  rows?: string[][];
}

interface ParsedSlide {
  slideNumber: number;
  widthPx: number;
  heightPx: number;
  bgColor: string;
  shapes: SlideShape[];
}

function normalizeText(value: string | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function mimeFromFilename(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'application/octet-stream';
}

function readXfrmPct(
  el: Element,
  slideWidthEmu: number,
  slideHeightEmu: number,
): { xPct: number; yPct: number; wPct: number; hPct: number } {
  const xfrm = el.getElementsByTagName('a:xfrm')[0];
  const off = xfrm?.getElementsByTagName('a:off')[0];
  const ext = xfrm?.getElementsByTagName('a:ext')[0];
  const x = Number.parseFloat(off?.getAttribute('x') || '0');
  const y = Number.parseFloat(off?.getAttribute('y') || '0');
  const cx = Number.parseFloat(ext?.getAttribute('cx') || String(slideWidthEmu * 0.6));
  const cy = Number.parseFloat(ext?.getAttribute('cy') || String(slideHeightEmu * 0.2));
  return {
    xPct: Math.max(0, Math.min(98, (x / slideWidthEmu) * 100)),
    yPct: Math.max(0, Math.min(98, (y / slideHeightEmu) * 100)),
    wPct: Math.max(6, Math.min(100, (cx / slideWidthEmu) * 100)),
    hPct: Math.max(5, Math.min(100, (cy / slideHeightEmu) * 100)),
  };
}

function readFillHex(el: Element): string | undefined {
  const solid = el.getElementsByTagName('a:solidFill')[0];
  const srgb = solid?.getElementsByTagName('a:srgbClr')[0];
  const val = srgb?.getAttribute('val');
  return val ? `#${val}` : undefined;
}

async function parsePptxFile(file: File | Blob): Promise<ParsedSlide[]> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const domParser = new DOMParser();

  const readXml = async (path: string): Promise<Document | null> => {
    const entry = zip.file(path);
    if (!entry) return null;
    const text = await entry.async('string');
    return domParser.parseFromString(text, 'application/xml');
  };

  const presDoc = await readXml('ppt/presentation.xml');
  if (!presDoc) throw new Error('Invalid PPTX: missing ppt/presentation.xml');

  const sldSz = presDoc.getElementsByTagName('p:sldSz')[0];
  const slideWidthEmu = Number.parseFloat(sldSz?.getAttribute('cx') || '9144000'); // 10 in
  const slideHeightEmu = Number.parseFloat(sldSz?.getAttribute('cy') || '5143500'); // 5.625 in (16:9)
  const widthPx = 960;
  const heightPx = Math.round((slideHeightEmu / slideWidthEmu) * widthPx);

  const presRelsDoc = await readXml('ppt/_rels/presentation.xml.rels');
  const presRelMap = new Map<string, string>();
  if (presRelsDoc) {
    for (const rel of Array.from(presRelsDoc.getElementsByTagName('Relationship'))) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) {
        presRelMap.set(id, target.startsWith('/') ? target.slice(1) : `ppt/${target.replace(/^\.\//, '')}`);
      }
    }
  }

  const orderedPaths: string[] = [];
  for (const sldId of Array.from(presDoc.getElementsByTagName('p:sldId'))) {
    const rid = sldId.getAttribute('r:id') || sldId.getAttribute('id') || '';
    const path = rid ? presRelMap.get(rid) : undefined;
    if (path) orderedPaths.push(path);
  }

  const slidePaths =
    orderedPaths.length > 0
      ? orderedPaths
      : Object.keys(zip.files)
          .filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
          .sort((a, b) => {
            const na = Number.parseInt(a.match(/slide(\d+)\.xml/i)?.[1] ?? '0', 10);
            const nb = Number.parseInt(b.match(/slide(\d+)\.xml/i)?.[1] ?? '0', 10);
            return na - nb;
          });

  const slides: ParsedSlide[] = [];

  for (let idx = 0; idx < slidePaths.length; idx += 1) {
    const slidePath = slidePaths[idx];
    const slideDoc = await readXml(slidePath);
    const shapes: SlideShape[] = [];
    let bgColor = '#ffffff';

    if (slideDoc) {
      const bgEl = slideDoc.getElementsByTagName('p:bg')[0];
      const bgHex = bgEl ? readFillHex(bgEl) : undefined;
      if (bgHex) bgColor = bgHex;

      // Resolve slide media rels for embedded images
      const slideFile = slidePath.split('/').pop() || '';
      const slideRelsDoc = await readXml(`ppt/slides/_rels/${slideFile}.rels`);
      const mediaDataUrlMap = new Map<string, string>();
      if (slideRelsDoc) {
        for (const rel of Array.from(slideRelsDoc.getElementsByTagName('Relationship'))) {
          const id = rel.getAttribute('Id');
          const target = rel.getAttribute('Target') || '';
          if (!id || !target.includes('media/')) continue;
          const mediaPath = target.startsWith('/')
            ? target.slice(1)
            : `ppt/${target.replace(/^(\.\.\/)+/, '')}`;
          const entry = zip.file(mediaPath);
          if (!entry) continue;
          const b64 = await entry.async('base64');
          mediaDataUrlMap.set(id, `data:${mimeFromFilename(mediaPath)};base64,${b64}`);
        }
      }

      // Embedded pictures (<p:pic>)
      for (const pic of Array.from(slideDoc.getElementsByTagName('p:pic'))) {
        const blip = pic.getElementsByTagName('a:blip')[0];
        const embedId = blip?.getAttribute('r:embed') || blip?.getAttribute('r:link') || '';
        const imgSrc = embedId ? mediaDataUrlMap.get(embedId) : undefined;
        if (!imgSrc) continue;
        const box = readXfrmPct(pic, slideWidthEmu, slideHeightEmu);
        shapes.push({ kind: 'image', ...box, imgSrc });
      }

      // Text shapes (<p:sp>)
      for (const sp of Array.from(slideDoc.getElementsByTagName('p:sp'))) {
        const paragraphs = Array.from(sp.getElementsByTagName('a:p'))
          .map((p) => normalizeText(p.textContent ?? ''))
          .filter(Boolean);
        if (paragraphs.length === 0) continue;
        const box = readXfrmPct(sp, slideWidthEmu, slideHeightEmu);
        const spPr = sp.getElementsByTagName('p:spPr')[0];
        const shapeBg = spPr ? readFillHex(spPr) : undefined;
        shapes.push({ kind: 'text', ...box, bgColor: shapeBg, paragraphs });
      }

      // Tables (<p:graphicFrame> containing <a:tbl>)
      for (const gf of Array.from(slideDoc.getElementsByTagName('p:graphicFrame'))) {
        const tbl = gf.getElementsByTagName('a:tbl')[0];
        if (!tbl) continue;
        const rows: string[][] = [];
        for (const tr of Array.from(tbl.getElementsByTagName('a:tr'))) {
          const rowCells = Array.from(tr.getElementsByTagName('a:tc')).map((tc) =>
            normalizeText(tc.textContent ?? ''),
          );
          rows.push(rowCells);
        }
        if (rows.length > 0) {
          const box = readXfrmPct(gf, slideWidthEmu, slideHeightEmu);
          shapes.push({ kind: 'table', ...box, rows });
        }
      }
    }

    slides.push({
      slideNumber: idx + 1,
      widthPx,
      heightPx,
      bgColor,
      shapes,
    });
  }

  return slides;
}

export function PptxEvidenceViewer({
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
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const isSyncingScrollRef = useRef(false);
  const [slides, setSlides] = useState<ParsedSlide[]>([]);
  const [internalPage, setInternalPage] = useState(1);
  const [internalZoom, setInternalZoom] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [selectedChange, setSelectedChange] = useState<ParagraphChange | null>(null);

  const pageNumber = controlledPage ?? internalPage;
  const zoomMultiplier = controlledZoom ?? internalZoom;

  const setPage = (nextPage: number) => {
    const max = Math.max(1, slides.length);
    const clamped = Math.min(max, Math.max(1, nextPage));
    if (onPageChange) onPageChange(clamped);
    else setInternalPage(clamped);
  };

  const setZoom = (nextZoom: number) => {
    const clamped = Math.min(1.8, Math.max(0.5, Number(nextZoom.toFixed(2))));
    if (onZoomChange) onZoomChange(clamped);
    else setInternalZoom(clamped);
  };

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError('');
    setSelectedChange(null);

    parsePptxFile(file)
      .then((parsed) => {
        if (!cancelled) {
          setSlides(parsed);
          setBusy(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to parse PPTX presentation.');
          setBusy(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [file]);

  const activeSlide = slides[Math.min(Math.max(0, pageNumber - 1), Math.max(0, slides.length - 1))];

  const findChangeForParagraph = (text: string): ParagraphChange | undefined => {
    if (!activeSlide || !text) return undefined;
    const norm = normalizeText(text);
    return changes.find((ch) => {
      if (snapshotSide === 'original' && ch.status === 'added') return false;
      if (snapshotSide === 'current' && ch.status === 'removed') return false;
      const snap = snapshotSide === 'original' ? ch.original : ch.current ?? ch.original;
      const chPage = snap?.page ?? ch.page;
      if (chPage && chPage !== activeSlide.slideNumber) return false;
      const target = normalizeText(snap?.text);
      return Boolean(target && (norm === target || (target.length >= 20 && norm.includes(target))));
    });
  };

  useEffect(() => {
    if (!highlightedSegmentId || !stageRef.current) return;
    const match = highlightedSegmentId.match(/^p(\d+)-/);
    if (match) {
      const targetSlide = Number.parseInt(match[1], 10);
      if (targetSlide !== pageNumber && targetSlide >= 1 && targetSlide <= slides.length) {
        setPage(targetSlide);
      }
    }
    const target = stageRef.current.querySelector<HTMLElement>(
      `[data-segment-id="${CSS.escape(highlightedSegmentId)}"]`,
    );
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedSegmentId, pageNumber, slides.length]);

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
    <div className="pdf-viewer pptx-viewer">
      <div className="pdf-toolbar">
        <div className="pdf-toolbar-title">
          <Presentation size={16} />
          <span>{title || 'PPTX Presentation'}</span>
        </div>
        <div className="pdf-toolbar-actions">
          <div className="pdf-page-controls">
            <Button
              type="button"
              variant="quiet"
              size="small"
              onClick={() => setPage(pageNumber - 1)}
              disabled={pageNumber <= 1}
              aria-label="Previous slide"
            >
              <ChevronLeft size={15} />
            </Button>
            <span>
              Slide {pageNumber} / {Math.max(1, slides.length)}
            </span>
            <Button
              type="button"
              variant="quiet"
              size="small"
              onClick={() => setPage(pageNumber + 1)}
              disabled={pageNumber >= slides.length}
              aria-label="Next slide"
            >
              <ChevronRight size={15} />
            </Button>
          </div>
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
              disabled={zoomMultiplier >= 1.8}
              aria-label="Zoom in"
            >
              <ZoomIn size={15} />
            </Button>
          </div>
        </div>
      </div>

      {showLegend ? <PdfDiffLegend changes={changes} /> : null}

      <div
        className="pdf-canvas-wrap pptx-canvas-wrap"
        ref={wrapRef}
        onScroll={() => {
          if (isSyncingScrollRef.current || !onScrollChange || !wrapRef.current) return;
          onScrollChange({ top: wrapRef.current.scrollTop, left: wrapRef.current.scrollLeft });
        }}
      >
        {busy ? <div className="pdf-status-note">Rendering PPTX slides & embedded graphics…</div> : null}
        {error ? <div className="pdf-status-note error">{error}</div> : null}
        {!busy && !error && activeSlide ? (
          <div
            ref={stageRef}
            className="pptx-slide-stage"
            style={{
              width: `${Math.round(activeSlide.widthPx * zoomMultiplier)}px`,
              height: `${Math.round(activeSlide.heightPx * zoomMultiplier)}px`,
              backgroundColor: activeSlide.bgColor,
            }}
          >
            {activeSlide.shapes.map((shape, sIdx) => {
              const boxStyle = {
                left: `${shape.xPct}%`,
                top: `${shape.yPct}%`,
                width: `${shape.wPct}%`,
                height: `${shape.hPct}%`,
                backgroundColor: shape.bgColor,
              };

              if (shape.kind === 'image' && shape.imgSrc) {
                return (
                  <img
                    key={sIdx}
                    src={shape.imgSrc}
                    alt={`Slide ${activeSlide.slideNumber} graphic`}
                    className="pptx-shape-img"
                    style={boxStyle}
                  />
                );
              }

              if (shape.kind === 'table' && shape.rows) {
                return (
                  <div key={sIdx} className="pptx-shape-table" style={boxStyle}>
                    <table>
                      <tbody>
                        {shape.rows.map((r, rIdx) => (
                          <tr key={rIdx}>
                            {r.map((cell, cIdx) => {
                              const ch = findChangeForParagraph(cell);
                              return (
                                <td
                                  key={cIdx}
                                  data-segment-id={ch?.segmentId}
                                  className={[
                                    ch ? `docx-diff-block status-${ch.status}` : '',
                                    ch?.segmentId && ch.segmentId === highlightedSegmentId ? 'is-selected' : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' ')}
                                  onClick={ch ? () => setSelectedChange((p) => (p === ch ? null : ch)) : undefined}
                                >
                                  {cell}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              }

              return (
                <div key={sIdx} className="pptx-shape-text" style={boxStyle}>
                  {shape.paragraphs?.map((para, pIdx) => {
                    const ch = findChangeForParagraph(para);
                    const isSelected = Boolean(ch?.segmentId && ch.segmentId === highlightedSegmentId);
                    return (
                      <p
                        key={pIdx}
                        data-segment-id={ch?.segmentId}
                        className={[
                          ch ? `docx-diff-block status-${ch.status}` : '',
                          isSelected ? 'is-selected' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={
                          ch
                            ? (e) => {
                                e.stopPropagation();
                                setSelectedChange((prev) => (prev === ch ? null : ch));
                              }
                            : undefined
                        }
                        title={ch ? `${titleCase(ch.status)} text — click to inspect` : undefined}
                      >
                        {para}
                      </p>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {selectedChange ? (
        <div className="docx-diff-popover" role="dialog" aria-label="Slide diff details">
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
