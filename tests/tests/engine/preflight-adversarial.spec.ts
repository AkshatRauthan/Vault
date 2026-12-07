import { describe, expect, it } from 'vitest';
import { runDocxPreflight, sniffDocx } from '@core/docx/docx.preflight';
import { runPptxPreflight, sniffPptx } from '@core/pptx/pptx.preflight';
import { runXlsxPreflight, sniffXlsx } from '@core/xlsx/xlsx.preflight';
import type { IPreflightLimits } from '@core/pdf/pdf.types';
import { buildDocxFixture, buildPptxFixture, buildXlsxFixture } from '../../src/core/fixtures.ts';

const LIMITS: IPreflightLimits = {
  maxFileSizeBytes: 5 * 1024 * 1024,
  maxPages: 100,
  maxWorkerMemoryMb: 512,
  workerTimeoutMs: 20_000,
  qpdfPath: 'qpdf',
};

describe('Tier 1 — Adversarial OOXML Sniffing & Security Preflight', () => {
  it('mutually distinguishes DOCX, XLSX, and PPTX ZIP archives without mis-sniffing', async () => {
    const docx = await buildDocxFixture(['Hello Word']);
    const xlsx = await buildXlsxFixture([{ name: 'S1', rows: [[{ ref: 'A1', value: 'Hello' }]] }]);
    const pptx = await buildPptxFixture([['Hello Slides']]);

    expect(sniffDocx(docx)).toBe(true);
    expect(sniffXlsx(docx)).toBe(false);
    expect(sniffPptx(docx)).toBe(false);

    expect(sniffXlsx(xlsx)).toBe(true);
    expect(sniffDocx(xlsx)).toBe(false);
    expect(sniffPptx(xlsx)).toBe(false);

    expect(sniffPptx(pptx)).toBe(true);
    expect(sniffDocx(pptx)).toBe(false);
    expect(sniffXlsx(pptx)).toBe(false);
  });

  it('rejects macro-enabled (vbaProject.bin) and encrypted OOXML archives', async () => {
    const macroDocx = await buildDocxFixture(['Macro doc'], { includeMacro: true });
    const macroXlsx = await buildXlsxFixture(
      [{ name: 'Sheet1', rows: [[{ ref: 'A1', value: 'x' }]] }],
      { includeMacro: true },
    );
    const macroPptx = await buildPptxFixture([['Macro slide']], { includeMacro: true });

    expect((await runDocxPreflight(macroDocx, LIMITS)).reason).toBe('javascript-or-launch-action');
    expect((await runXlsxPreflight(macroXlsx, LIMITS)).reason).toBe('javascript-or-launch-action');
    expect((await runPptxPreflight(macroPptx, LIMITS)).reason).toBe('javascript-or-launch-action');

    const encDocx = await buildDocxFixture(['Secret'], { includeEncrypted: true });
    const encXlsx = await buildXlsxFixture(
      [{ name: 'Sheet1', rows: [[{ ref: 'A1', value: 'x' }]] }],
      { includeEncrypted: true },
    );
    const encPptx = await buildPptxFixture([['Secret']], { includeEncrypted: true });

    expect((await runDocxPreflight(encDocx, LIMITS)).reason).toBe('encrypted');
    expect((await runXlsxPreflight(encXlsx, LIMITS)).reason).toBe('encrypted');
    expect((await runPptxPreflight(encPptx, LIMITS)).reason).toBe('encrypted');
  });

  it('rejects malformed archives and size-limit violations deterministically', async () => {
    const garbage = Buffer.from('NOT_A_ZIP_ARCHIVE', 'utf8');
    expect((await runDocxPreflight(garbage, LIMITS)).reason).toBe('malformed-or-unrecoverable');
    expect((await runXlsxPreflight(garbage, LIMITS)).reason).toBe('malformed-or-unrecoverable');
    expect((await runPptxPreflight(garbage, LIMITS)).reason).toBe('malformed-or-unrecoverable');

    const tinyLimits: IPreflightLimits = { ...LIMITS, maxFileSizeBytes: 100 };
    const validDocx = await buildDocxFixture(['Oversized relative to tiny limit']);
    expect((await runDocxPreflight(validDocx, tinyLimits)).reason).toBe('limits-exceeded');
  });
});
