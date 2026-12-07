import { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import { ChevronLeft, ChevronRight, FileSpreadsheet, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { ParagraphChange } from '../lib/api';
import { titleCase } from '../lib/format';
import { PdfDiffLegend } from './PdfEvidenceViewer';
import { Button } from './UI';

const EMPTY_CHANGES: ParagraphChange[] = [];

interface ParsedCell {
  col: number;
  ref: string;
  value: string;
  formula?: string;
}

interface ParsedRow {
  rowNum: number;
  cells: Map<number, ParsedCell>;
}

interface ParsedSheet {
  name: string;
  sheetNumber: number;
  rows: ParsedRow[];
  maxCol: number;
  images: Array<{ name: string; src: string }>;
}

function colLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function indexToColLetters(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function parseCellRef(ref: string): { col: number; row: number } {
  const m = ref.match(/^([A-Z]+)(\d+)$/i);
  if (!m) return { col: 0, row: 1 };
  return {
    col: colLettersToIndex(m[1].toUpperCase()),
    row: Number.parseInt(m[2], 10),
  };
}

function extractRowNumberFromChangeText(text?: string): number | null {
  if (!text) return null;
  const m = text.match(/·\s*Row\s+(\d+)\]/i);
  return m ? Number.parseInt(m[1], 10) : null;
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

async function parseXlsxFile(file: File | Blob): Promise<ParsedSheet[]> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const domParser = new DOMParser();

  const readXml = async (path: string): Promise<Document | null> => {
    const entry = zip.file(path);
    if (!entry) return null;
    const text = await entry.async('string');
    return domParser.parseFromString(text, 'application/xml');
  };

  // Shared strings
  const sharedStrings: string[] = [];
  const ssDoc = await readXml('xl/sharedStrings.xml');
  if (ssDoc) {
    const sis = Array.from(ssDoc.getElementsByTagName('si'));
    for (const si of sis) {
      sharedStrings.push((si.textContent ?? '').replace(/\s+/g, ' ').trim());
    }
  }

  // Workbook relationships
  const relMap = new Map<string, string>();
  const relsDoc = await readXml('xl/_rels/workbook.xml.rels');
  if (relsDoc) {
    const rels = Array.from(relsDoc.getElementsByTagName('Relationship'));
    for (const rel of rels) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) {
        relMap.set(id, target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`);
      }
    }
  }

  // Sheets list
  const wbDoc = await readXml('xl/workbook.xml');
  if (!wbDoc) throw new Error('Invalid XLSX: missing xl/workbook.xml');
  const sheetEls = Array.from(wbDoc.getElementsByTagName('sheet'));
  const sheets: ParsedSheet[] = [];

  for (let i = 0; i < sheetEls.length; i += 1) {
    const el = sheetEls[i];
    const name = el.getAttribute('name') || `Sheet ${i + 1}`;
    const rid = el.getAttribute('r:id') || el.getAttribute('id') || '';
    const path = (rid && relMap.get(rid)) || `xl/worksheets/sheet${i + 1}.xml`;
    const sheetDoc = await readXml(path);

    const rows: ParsedRow[] = [];
    let maxCol = 5;

    if (sheetDoc) {
      const rowEls = Array.from(sheetDoc.getElementsByTagName('row'));
      for (const rowEl of rowEls) {
        const rowNum = Number.parseInt(rowEl.getAttribute('r') || String(rows.length + 1), 10);
        const cells = new Map<number, ParsedCell>();
        const cellEls = Array.from(rowEl.getElementsByTagName('c'));
        for (const cEl of cellEls) {
          const ref = cEl.getAttribute('r') || '';
          const type = cEl.getAttribute('t') || '';
          const { col } = ref ? parseCellRef(ref) : { col: cells.size };
          if (col + 1 > maxCol) maxCol = col + 1;

          const vEl = cEl.getElementsByTagName('v')[0];
          const fEl = cEl.getElementsByTagName('f')[0];
          const isEl = cEl.getElementsByTagName('is')[0];
          const vText = vEl?.textContent ?? '';
          const fText = fEl?.textContent ?? '';

          let display = vText;
          if (type === 's') {
            const idx = Number.parseInt(vText, 10);
            display = Number.isFinite(idx) && idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : vText;
          } else if (type === 'inlineStr') {
            display = isEl?.textContent ?? '';
          } else if (type === 'b') {
            display = vText === '1' ? 'TRUE' : 'FALSE';
          }

          if (display !== '' || fText !== '') {
            cells.set(col, {
              col,
              ref: ref || `${indexToColLetters(col)}${rowNum}`,
              value: display,
              ...(fText ? { formula: fText } : {}),
            });
          }
        }
        if (cells.size > 0) {
          rows.push({ rowNum, cells });
        }
      }
    }

    // Embedded images/charts attached to this sheet via drawing rels
    const images: Array<{ name: string; src: string }> = [];
    const sheetFile = path.split('/').pop() || '';
    const sheetRelsDoc = await readXml(`xl/worksheets/_rels/${sheetFile}.rels`);
    if (sheetRelsDoc) {
      const sRels = Array.from(sheetRelsDoc.getElementsByTagName('Relationship'));
      for (const sRel of sRels) {
        const target = sRel.getAttribute('Target') || '';
        if (!target.includes('drawing')) continue;
        const drawingPath = target.startsWith('/')
          ? target.slice(1)
          : `xl/${target.replace(/^(\.\.\/)+/, '')}`;
        const drawingFile = drawingPath.split('/').pop() || '';
        const drawingRelsDoc = await readXml(`xl/drawings/_rels/${drawingFile}.rels`);
        if (!drawingRelsDoc) continue;
        const dRels = Array.from(drawingRelsDoc.getElementsByTagName('Relationship'));
        for (const dRel of dRels) {
          const mediaTarget = dRel.getAttribute('Target') || '';
          if (!mediaTarget.includes('media/')) continue;
          const mediaPath = mediaTarget.startsWith('/')
            ? mediaTarget.slice(1)
            : `xl/${mediaTarget.replace(/^(\.\.\/)+/, '')}`;
          const mediaEntry = zip.file(mediaPath);
          if (!mediaEntry) continue;
          const b64 = await mediaEntry.async('base64');
          images.push({
            name: mediaPath.split('/').pop() || 'Image',
            src: `data:${mimeFromFilename(mediaPath)};base64,${b64}`,
          });
        }
      }
    }

    sheets.push({
      name,
      sheetNumber: i + 1,
      rows,
      maxCol: Math.min(maxCol, 40),
      images,
    });
  }

  return sheets;
}

export function XlsxEvidenceViewer({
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
  const isSyncingScrollRef = useRef(false);
  const [sheets, setSheets] = useState<ParsedSheet[]>([]);
  const [internalPage, setInternalPage] = useState(1);
  const [internalZoom, setInternalZoom] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [selectedChange, setSelectedChange] = useState<ParagraphChange | null>(null);

  const pageNumber = controlledPage ?? internalPage;
  const zoomMultiplier = controlledZoom ?? internalZoom;

  const setPage = (nextPage: number) => {
    const max = Math.max(1, sheets.length);
    const clamped = Math.min(max, Math.max(1, nextPage));
    if (onPageChange) onPageChange(clamped);
    else setInternalPage(clamped);
  };

  const setZoom = (nextZoom: number) => {
    const clamped = Math.min(1.8, Math.max(0.6, Number(nextZoom.toFixed(2))));
    if (onZoomChange) onZoomChange(clamped);
    else setInternalZoom(clamped);
  };

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError('');
    setSelectedChange(null);

    parseXlsxFile(file)
      .then((parsed) => {
        if (!cancelled) {
          setSheets(parsed);
          setBusy(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to parse XLSX workbook.');
          setBusy(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [file]);

  const activeSheet = sheets[Math.min(Math.max(0, pageNumber - 1), Math.max(0, sheets.length - 1))];

  // Map rowNum -> ParagraphChange for the active sheet
  const rowChanges = useMemo(() => {
    const map = new Map<number, ParagraphChange>();
    if (!activeSheet) return map;
    for (const ch of changes) {
      if (snapshotSide === 'original' && ch.status === 'added') continue;
      if (snapshotSide === 'current' && ch.status === 'removed') continue;
      const snap = snapshotSide === 'original' ? ch.original : ch.current ?? ch.original;
      const chPage = snap?.page ?? ch.page;
      if (chPage && chPage !== activeSheet.sheetNumber) continue;
      const rNum = extractRowNumberFromChangeText(snap?.text);
      if (rNum != null) {
        map.set(rNum, ch);
      }
    }
    return map;
  }, [activeSheet, changes, snapshotSide]);

  // Switch sheet & scroll to highlighted segmentId
  useEffect(() => {
    if (!highlightedSegmentId || !wrapRef.current) return;
    const match = highlightedSegmentId.match(/^p(\d+)-/);
    if (match) {
      const targetSheet = Number.parseInt(match[1], 10);
      if (targetSheet !== pageNumber && targetSheet >= 1 && targetSheet <= sheets.length) {
        setPage(targetSheet);
      }
    }
    const targetRow = wrapRef.current.querySelector<HTMLElement>(
      `tr[data-segment-id="${CSS.escape(highlightedSegmentId)}"]`,
    );
    if (targetRow) {
      targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedSegmentId, pageNumber, sheets.length]);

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
    <div className="pdf-viewer xlsx-viewer">
      <div className="pdf-toolbar">
        <div className="pdf-toolbar-title">
          <FileSpreadsheet size={16} />
          <span>{title || 'XLSX Workbook'}</span>
        </div>
        <div className="pdf-toolbar-actions">
          {sheets.length > 1 ? (
            <div className="pdf-page-controls">
              <Button
                type="button"
                variant="quiet"
                size="small"
                onClick={() => setPage(pageNumber - 1)}
                disabled={pageNumber <= 1}
                aria-label="Previous sheet"
              >
                <ChevronLeft size={15} />
              </Button>
              <span>
                Sheet {pageNumber} / {sheets.length}
              </span>
              <Button
                type="button"
                variant="quiet"
                size="small"
                onClick={() => setPage(pageNumber + 1)}
                disabled={pageNumber >= sheets.length}
                aria-label="Next sheet"
              >
                <ChevronRight size={15} />
              </Button>
            </div>
          ) : null}
          <div className="pdf-zoom-controls">
            <Button
              type="button"
              variant="quiet"
              size="small"
              onClick={() => setZoom(zoomMultiplier - 0.15)}
              disabled={zoomMultiplier <= 0.6}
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

      {sheets.length > 0 ? (
        <div className="xlsx-sheet-tabs" role="tablist" aria-label="Workbook sheets">
          {sheets.map((s) => (
            <button
              key={s.sheetNumber}
              type="button"
              role="tab"
              aria-selected={activeSheet?.sheetNumber === s.sheetNumber}
              className={`xlsx-sheet-tab ${activeSheet?.sheetNumber === s.sheetNumber ? 'is-active' : ''}`}
              onClick={() => setPage(s.sheetNumber)}
            >
              {s.name}
            </button>
          ))}
        </div>
      ) : null}

      {showLegend ? <PdfDiffLegend changes={changes} /> : null}

      <div
        className="pdf-canvas-wrap xlsx-canvas-wrap"
        ref={wrapRef}
        onScroll={() => {
          if (isSyncingScrollRef.current || !onScrollChange || !wrapRef.current) return;
          onScrollChange({ top: wrapRef.current.scrollTop, left: wrapRef.current.scrollLeft });
        }}
      >
        {busy ? <div className="pdf-status-note">Rendering XLSX sheets & embedded media…</div> : null}
        {error ? <div className="pdf-status-note error">{error}</div> : null}
        {!busy && !error && activeSheet ? (
          <div className="xlsx-grid-wrap" style={{ fontSize: `${Math.round(zoomMultiplier * 13)}px` }}>
            <table className="xlsx-grid">
              <thead>
                <tr>
                  <th className="xlsx-corner" />
                  {Array.from({ length: activeSheet.maxCol }, (_, cIdx) => (
                    <th key={cIdx}>{indexToColLetters(cIdx)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {activeSheet.rows.length === 0 ? (
                  <tr>
                    <td colSpan={activeSheet.maxCol + 1} className="xlsx-empty-sheet">
                      This worksheet has no populated cells.
                    </td>
                  </tr>
                ) : (
                  activeSheet.rows.map((row) => {
                    const ch = rowChanges.get(row.rowNum);
                    const isSelected = Boolean(ch?.segmentId && ch.segmentId === highlightedSegmentId);
                    return (
                      <tr
                        key={row.rowNum}
                        data-segment-id={ch?.segmentId}
                        className={[
                          ch ? `xlsx-diff-row status-${ch.status}` : '',
                          isSelected ? 'is-selected' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={
                          ch
                            ? () => setSelectedChange((prev) => (prev === ch ? null : ch))
                            : undefined
                        }
                        title={ch ? `${titleCase(ch.status)} row — click to inspect` : undefined}
                      >
                        <th className="xlsx-row-num">{row.rowNum}</th>
                        {Array.from({ length: activeSheet.maxCol }, (_, cIdx) => {
                          const cell = row.cells.get(cIdx);
                          return (
                            <td key={cIdx} title={cell?.formula ? `=${cell.formula}` : undefined}>
                              {cell ? cell.value : ''}
                              {cell?.formula ? <span className="xlsx-fx-badge">fx</span> : null}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {activeSheet.images.length > 0 ? (
              <div className="xlsx-media-strip">
                <div className="xlsx-media-label">Embedded graphics & images ({activeSheet.images.length})</div>
                <div className="xlsx-media-grid">
                  {activeSheet.images.map((img, i) => (
                    <figure key={i} className="xlsx-media-card">
                      <img src={img.src} alt={img.name} />
                      <figcaption>{img.name}</figcaption>
                    </figure>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {selectedChange ? (
        <div className="docx-diff-popover" role="dialog" aria-label="Row diff details">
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
