import JSZip from 'jszip';
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib';

// Minimal valid 1x1 transparent PNG
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

export const MEDIA_TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
} as const;

export async function buildPdfFixture(
  pages: string[][],
  opts: { title?: string; author?: string; twoColumn?: boolean } = {},
): Promise<Buffer> {
  const doc = await PDFDocument.create();
  if (opts.title) doc.setTitle(opts.title);
  if (opts.author) doc.setAuthor(opts.author);
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (const paragraphs of pages) {
    const page = doc.addPage([612, 792]);
    let y = 740;
    paragraphs.forEach((line, idx) => {
      const x = opts.twoColumn && idx % 2 === 1 ? 320 : 50;
      if (!opts.twoColumn || idx % 2 === 0) {
        y -= 28;
      }
      page.drawText(line, { x, y, size: 11, font, color: rgb(0.1, 0.1, 0.1) });
    });
  }

  return Buffer.from(await doc.save());
}

export async function buildBlankVectorPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  page.drawRectangle({ x: 100, y: 500, width: 200, height: 120, color: rgb(0.2, 0.4, 0.8) });
  return Buffer.from(await doc.save());
}

export async function buildAdversarialPdf(kind: 'javascript' | 'signature' | 'xfa' | 'malformed' | 'spoofed'): Promise<Buffer> {
  if (kind === 'spoofed') {
    return Buffer.from('Not a PDF file at all — plain text disguised as .pdf', 'utf8');
  }
  if (kind === 'malformed') {
    return Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Broken >>>\n%%EOF\n', 'utf8');
  }
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  if (kind === 'javascript') {
    const jsAction = doc.context.obj({
      S: PDFName.of('JavaScript'),
      JS: PDFString.of('app.alert("xss")'),
    });
    doc.catalog.set(PDFName.of('OpenAction'), jsAction);
  } else if (kind === 'signature') {
    const sigDict = doc.context.obj({
      Type: PDFName.of('Sig'),
      ByteRange: [0, 100, 200, 300],
    });
    const sigRef = doc.context.register(sigDict);
    doc.catalog.set(
      PDFName.of('AcroForm'),
      doc.context.obj({
        SigFlags: 3,
        Fields: [sigRef],
      }),
    );
  } else if (kind === 'xfa') {
    doc.catalog.set(
      PDFName.of('AcroForm'),
      doc.context.obj({
        XFA: PDFString.of('<xdp/>'),
      }),
    );
  }
  return Buffer.from(await doc.save());
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function buildDocxFixture(
  paragraphs: string[],
  opts: { creator?: string; includeMacro?: boolean; includeEncrypted?: boolean } = {},
): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:creator>${escapeXml(opts.creator || 'Vault Test')}</dc:creator>
</cp:coreProperties>`,
  );
  zip.file('word/media/logo.png', TINY_PNG);

  const pXml = paragraphs.map((t) => `<w:p><w:r><w:t>${escapeXml(t)}</w:t></w:r></w:p>`).join('');
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${pXml}</w:body>
</w:document>`,
  );

  if (opts.includeMacro) {
    zip.file('word/vbaProject.bin', Buffer.from('FAKE_VBA_MACRO_PAYLOAD'));
  }
  if (opts.includeEncrypted) {
    zip.file('EncryptionInfo', Buffer.from('ENCRYPTED_HEADER'));
    zip.file('EncryptedPackage', Buffer.from('ENCRYPTED_BODY'));
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export async function buildXlsxFixture(
  sheets: Array<{ name: string; rows: Array<Array<{ ref: string; value: string | number; formula?: string }>> }>,
  opts: { creator?: string; includeMacro?: boolean; includeEncrypted?: boolean } = {},
): Promise<Buffer> {
  const zip = new JSZip();
  const sharedStrings: string[] = [];
  const ssIndex = new Map<string, number>();

  const getSsIdx = (str: string) => {
    const existing = ssIndex.get(str);
    if (existing !== undefined) return existing;
    const idx = sharedStrings.length;
    sharedStrings.push(str);
    ssIndex.set(str, idx);
    return idx;
  };

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  );
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:creator>${escapeXml(opts.creator || 'Vault Test')}</dc:creator>
</cp:coreProperties>`,
  );
  zip.file('xl/media/chart.png', TINY_PNG);

  const sheetTags = sheets
    .map((s, idx) => `<sheet name="${escapeXml(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`)
    .join('');
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${sheetTags}</sheets>
</workbook>`,
  );

  const relTags = sheets
    .map(
      (_, idx) =>
        `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`,
    )
    .join('');
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${relTags}
  <Relationship Id="rIdSS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`,
  );

  for (let i = 0; i < sheets.length; i += 1) {
    const sheet = sheets[i];
    const rowXml = sheet.rows
      .map((cells, rIdx) => {
        const rowNum = rIdx + 1;
        const cXml = cells
          .map((cell) => {
            if (typeof cell.value === 'number') {
              const f = cell.formula ? `<f>${escapeXml(cell.formula)}</f>` : '';
              return `<c r="${cell.ref}">${f}<v>${cell.value}</v></c>`;
            }
            const idx = getSsIdx(cell.value);
            return `<c r="${cell.ref}" t="s"><v>${idx}</v></c>`;
          })
          .join('');
        return `<row r="${rowNum}">${cXml}</row>`;
      })
      .join('');
    zip.file(
      `xl/worksheets/sheet${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowXml}</sheetData>
</worksheet>`,
    );
  }

  const siXml = sharedStrings.map((s) => `<si><t>${escapeXml(s)}</t></si>`).join('');
  zip.file(
    'xl/sharedStrings.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">${siXml}</sst>`,
  );

  if (opts.includeMacro) {
    zip.file('xl/vbaProject.bin', Buffer.from('FAKE_VBA_MACRO'));
  }
  if (opts.includeEncrypted) {
    zip.file('EncryptionInfo', Buffer.from('ENCRYPTED'));
    zip.file('EncryptedPackage', Buffer.from('BODY'));
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export async function buildPptxFixture(
  slides: string[][],
  opts: { creator?: string; includeMacro?: boolean; includeEncrypted?: boolean } = {},
): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`,
  );
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:creator>${escapeXml(opts.creator || 'Vault Test')}</dc:creator>
</cp:coreProperties>`,
  );
  zip.file('ppt/media/slide.png', TINY_PNG);

  const sldIds = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('');
  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst>${sldIds}</p:sldIdLst>
  <p:sldSz cx="9144000" cy="5143500"/>
</p:presentation>`,
  );

  const rels = slides
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    )
    .join('');
  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`,
  );

  for (let i = 0; i < slides.length; i += 1) {
    const pXml = slides[i].map((t) => `<a:p><a:r><a:t>${escapeXml(t)}</a:t></a:r></a:p>`).join('');
    zip.file(
      `ppt/slides/slide${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree><p:sp><p:txBody>${pXml}</p:txBody></p:sp></p:spTree></p:cSld>
</p:sld>`,
    );
  }

  if (opts.includeMacro) {
    zip.file('ppt/vbaProject.bin', Buffer.from('FAKE_VBA_MACRO'));
  }
  if (opts.includeEncrypted) {
    zip.file('EncryptionInfo', Buffer.from('ENCRYPTED'));
    zip.file('EncryptedPackage', Buffer.from('BODY'));
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
