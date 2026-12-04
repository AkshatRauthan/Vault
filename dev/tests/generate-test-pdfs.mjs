import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { PDFDocument, PDFName, PDFString, StandardFonts, rgb } = require('../../backend/node_modules/pdf-lib');

const OUT_DIR = join(__dirname, 'pdfs');
mkdirSync(OUT_DIR, { recursive: true });

const PAGES_BASE = [
  [
    {
      heading: 'MASTER SERVICES AGREEMENT',
      lines: [
        'This Master Services Agreement (the "Agreement") is entered into as of December 4, 2026,',
        'between Acme Cloud Systems Inc. ("Provider") and Horizon Logistics Ltd. ("Client").',
      ],
    },
    {
      heading: '1. SCOPE OF SERVICES',
      lines: [
        'Provider shall deliver cryptographic document integrity, verification APIs, and managed',
        'signing infrastructure in accordance with the technical specifications agreed by both parties.',
      ],
    },
    {
      heading: '2. TERM AND RENEWAL',
      lines: [
        'This Agreement commences on the Effective Date and continues for an initial term of',
        'twenty-four (24) months unless terminated earlier in accordance with Section 6.',
      ],
    },
  ],
  [
    {
      heading: '3. FEES AND PAYMENT TERMS',
      lines: [
        'Client shall pay Provider an annual platform fee of $25,000 USD. Payment shall be made',
        'within 30 days of invoice receipt by wire transfer or ACH to the designated account.',
      ],
    },
    {
      heading: '4. CONFIDENTIALITY',
      lines: [
        'Each party agrees to maintain in strict confidence all non-public technical, financial,',
        'and cryptographic key material disclosed by the other party during the term.',
      ],
    },
    {
      heading: '5. INTELLECTUAL PROPERTY',
      lines: [
        'All pre-existing software, verification algorithms, and Merkle tree implementations remain',
        'the exclusive property of Provider. Client retains full ownership of its signed PDFs.',
      ],
    },
  ],
  [
    {
      heading: '6. TERMINATION FOR CAUSE',
      lines: [
        'Either party may terminate this Agreement upon thirty (30) days written notice if the other',
        'party materially breaches any obligation and fails to cure within the notice period.',
      ],
    },
    {
      heading: '7. LIMITATION OF LIABILITY',
      lines: [
        'Neither party shall be liable for any indirect, incidental, or consequential damages arising',
        'out of or related to this Agreement, even if advised of the possibility of such damages.',
      ],
    },
    {
      heading: '8. GOVERNING LAW',
      lines: [
        'This Agreement shall be governed by and construed in accordance with the laws of the',
        'State of Delaware, without regard to its conflict of laws principles.',
      ],
    },
  ],
];

async function buildPdfFromPages(pagesData, options = {}) {
  const doc = await PDFDocument.create();
  if (options.title) doc.setTitle(options.title);
  if (options.author) doc.setAuthor(options.author);
  doc.setCreationDate(new Date('2026-12-04T00:00:00.000Z'));
  doc.setModificationDate(new Date('2026-12-04T00:00:00.000Z'));

  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  for (let p = 0; p < pagesData.length; p++) {
    const page = doc.addPage([612, 792]);
    let y = 720;

    page.drawText(`Page ${p + 1} of ${pagesData.length}`, {
      x: 490,
      y: 752,
      size: 9,
      font: fontRegular,
      color: rgb(0.45, 0.45, 0.45),
    });

    for (const block of pagesData[p]) {
      if (block.heading) {
        page.drawText(block.heading, {
          x: 64,
          y,
          size: 12,
          font: fontBold,
          color: rgb(0.1, 0.1, 0.1),
        });
        y -= 20;
      }

      for (const line of block.lines) {
        page.drawText(line, {
          x: 64,
          y,
          size: 10.5,
          font: fontRegular,
          color: rgb(0.18, 0.18, 0.18),
        });
        y -= 15;
      }
      y -= 28;
    }
  }

  return doc;
}

async function buildColumnPdf(pagesColumns, options = {}) {
  const doc = await PDFDocument.create();
  doc.setTitle(options.title || 'Multi-Column Document');
  doc.setAuthor('Vault Test Suite');
  doc.setCreationDate(new Date('2026-12-04T00:00:00.000Z'));
  doc.setModificationDate(new Date('2026-12-04T00:00:00.000Z'));

  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  for (let p = 0; p < pagesColumns.length; p++) {
    const cols = pagesColumns[p];
    const colCount = cols.length;
    const pageWidth = colCount === 3 ? 792 : 612; // Landscape for 3-column so text fits cleanly
    const pageHeight = colCount === 3 ? 612 : 792;
    const page = doc.addPage([pageWidth, pageHeight]);

    const margin = 48;
    const gutter = 24;
    const colWidth = (pageWidth - margin * 2 - gutter * (colCount - 1)) / colCount;

    page.drawText(`${options.header || 'MULTI-COLUMN BRIEF'} — Page ${p + 1}`, {
      x: margin,
      y: pageHeight - 36,
      size: 9,
      font: fontBold,
      color: rgb(0.4, 0.4, 0.4),
    });

    for (let c = 0; c < colCount; c++) {
      const x = margin + c * (colWidth + gutter);
      let y = pageHeight - 72;

      for (const block of cols[c]) {
        if (block.heading) {
          page.drawText(block.heading, {
            x,
            y,
            size: 11,
            font: fontBold,
            color: rgb(0.1, 0.1, 0.1),
          });
          y -= 18;
        }
        for (const line of block.lines) {
          page.drawText(line, {
            x,
            y,
            size: 9.5,
            font: fontRegular,
            color: rgb(0.2, 0.2, 0.2),
          });
          y -= 14;
        }
        y -= 24;
      }
    }
  }

  return doc;
}

function save(name, bytes) {
  const target = join(OUT_DIR, name);
  writeFileSync(target, bytes);
  console.log(`Generated ${name} (${bytes.length} bytes)`);
  return target;
}

async function main() {
  // 1. Original clean contract
  const origDoc = await buildPdfFromPages(PAGES_BASE, { title: 'Master Services Agreement', author: 'Vault Test Suite' });
  const origPath = save('01-contract-original.pdf', await origDoc.save());

  // 2. Modified 1 paragraph on Page 2
  {
    const pages = structuredClone(PAGES_BASE);
    pages[1][0].lines = [
      'Client shall pay Provider an annual platform fee of $45,000 USD. Payment shall be made',
      'within 15 days of invoice receipt by wire transfer or ACH to the designated account.',
    ];
    const doc = await buildPdfFromPages(pages, { title: 'Master Services Agreement', author: 'Vault Test Suite' });
    save('02-contract-modified-1-para.pdf', await doc.save());
  }

  // 3. Removed paragraph on Page 1 + Added paragraph on Page 3
  {
    const pages = structuredClone(PAGES_BASE);
    pages[0] = pages[0].slice(0, 2);
    pages[2].push({
      heading: '9. AUDIT RIGHTS',
      lines: [
        'Client may conduct an annual cryptographic audit of proof records and key rotation logs',
        'upon fifteen (15) business days prior written notice to Provider.',
      ],
    });
    const doc = await buildPdfFromPages(pages, { title: 'Master Services Agreement', author: 'Vault Test Suite' });
    save('03-contract-added-removed.pdf', await doc.save());
  }

  // 4. Moved / reflowed paragraph (Section 2 moved from Page 1 to Page 2)
  {
    const pages = structuredClone(PAGES_BASE);
    const movedBlock = pages[0].pop();
    pages[1].unshift(movedBlock);
    const doc = await buildPdfFromPages(pages, { title: 'Master Services Agreement', author: 'Vault Test Suite' });
    save('04-contract-moved-reflow.pdf', await doc.save());
  }

  // 5. Metadata-only change
  {
    const doc = await buildPdfFromPages(PAGES_BASE, { title: 'Master Services Agreement (Re-exported)', author: 'External Editor' });
    save('05-contract-metadata-only.pdf', await doc.save());
  }

  // 6-10. Preflight rejections
  {
    const doc = await buildPdfFromPages([PAGES_BASE[0]], { title: 'JS Rejection Test' });
    const actionDict = doc.context.obj({ S: PDFName.of('JavaScript'), JS: PDFString.of('app.alert("test");') });
    doc.catalog.set(PDFName.of('OpenAction'), doc.context.register(actionDict));
    save('06-reject-javascript.pdf', await doc.save());
  }
  {
    const doc = await buildPdfFromPages([PAGES_BASE[0]], { title: 'Existing Signature Test' });
    const sigDict = doc.context.obj({ Type: PDFName.of('Sig'), Filter: PDFName.of('Adobe.PPKLite'), ByteRange: [0, 10, 20, 30] });
    doc.catalog.set(PDFName.of('DummySig'), doc.context.register(sigDict));
    save('07-reject-signature.pdf', await doc.save());
  }
  {
    const doc = await buildPdfFromPages([PAGES_BASE[0]], { title: 'XFA Form Test' });
    const acroForm = doc.context.obj({ XFA: PDFString.of('<xdp:xdp/>') });
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.register(acroForm));
    save('08-reject-xfa.pdf', await doc.save());
  }
  save('09-reject-not-a-pdf.pdf', Buffer.from('This is plain text pretending to be a PDF file.\n', 'utf8'));
  save('10-reject-malformed.pdf', Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%CORRUPT', 'utf8'));

  // 11 & 12. Multi-page (6 pages) with changes across multiple pages (Pages 1, 2, 3, 5, 6)
  const sixPages = [
    ...PAGES_BASE,
    [
      {
        heading: '9. SERVICE LEVEL AGREEMENT',
        lines: [
          'Provider guarantees 99.9% monthly uptime for verification and proof retrieval endpoints.',
          'Scheduled maintenance windows shall be announced at least 72 hours in advance.',
        ],
      },
      {
        heading: '10. DATA RETENTION',
        lines: [
          'Cryptographic proofs and public key certificates are retained for a minimum of seven years.',
          'Original PDF blobs may be archived according to the storage retention schedule.',
        ],
      },
    ],
    [
      {
        heading: '11. SECURITY INCIDENT RESPONSE',
        lines: [
          'Provider shall notify Client within 24 hours of confirming any unauthorized access to',
          'signing infrastructure or key management endpoints.',
        ],
      },
      {
        heading: '12. DISPUTE RESOLUTION',
        lines: [
          'Any dispute arising under this Agreement shall first be submitted to good-faith mediation',
          'before initiating binding arbitration in Wilmington, Delaware.',
        ],
      },
    ],
    [
      {
        heading: '13. ENTIRE AGREEMENT',
        lines: [
          'This Agreement constitutes the complete and exclusive statement of the mutual understanding',
          'of the parties and supersedes all previous written and oral agreements.',
        ],
      },
    ],
  ];

  {
    const doc = await buildPdfFromPages(sixPages, { title: 'Enterprise 6-Page Agreement' });
    save('11-multipage-6p-original.pdf', await doc.save());
  }
  {
    const modifiedSix = structuredClone(sixPages);
    // Page 1 edit
    modifiedSix[0][1].lines = [
      'Provider shall deliver cryptographic document integrity, real-time audit APIs, and',
      'dedicated HSM signing infrastructure in accordance with the agreed specifications.',
    ];
    // Page 2 removal (remove Confidentiality)
    modifiedSix[1].splice(1, 1);
    // Page 3 edit
    modifiedSix[2][0].lines = [
      'Either party may terminate this Agreement upon sixty (60) days written notice if the other',
      'party materially breaches any obligation and fails to cure within the notice period.',
    ];
    // Page 5 edit
    modifiedSix[4][0].lines = [
      'Provider shall notify Client within 4 hours of confirming any unauthorized access to',
      'signing infrastructure, OpenBao Transit keys, or storage endpoints.',
    ];
    // Page 6 addition
    modifiedSix[5].push({
      heading: '14. FORCE MAJEURE',
      lines: [
        'Neither party shall be liable for delays caused by events beyond its reasonable control,',
        'including natural disasters, war, or widespread telecommunications outages.',
      ],
    });
    const doc = await buildPdfFromPages(modifiedSix, { title: 'Enterprise 6-Page Agreement' });
    save('12-multipage-6p-multi-edits.pdf', await doc.save());
  }

  // 13 & 14. Two-column PDF (2 pages)
  const twoColBase = [
    [
      [
        {
          heading: 'QUARTERLY SECURITY BRIEF',
          lines: [
            'All production signing keys were rotated',
            'on schedule using OpenBao Transit with',
            'zero downtime across all verification nodes.',
          ],
        },
        {
          heading: 'INFRASTRUCTURE SUMMARY',
          lines: [
            'Redis session stores and MongoDB proof',
            'collections passed integrity checks with',
            'sub-10ms average read latency.',
          ],
        },
      ],
      [
        {
          heading: 'VERIFICATION VOLUME',
          lines: [
            'Public verifiers submitted 14,200 PDFs',
            'this quarter. Paragraph-level localization',
            'succeeded on 99.4% of eligible documents.',
          ],
        },
        {
          heading: 'KEY LIFECYCLE',
          lines: [
            'Three retired key versions remain active',
            'in the public verification index to support',
            'historical contract audits.',
          ],
        },
      ],
    ],
    [
      [
        {
          heading: 'NEXT QUARTER ROADMAP',
          lines: [
            'Planned enhancements include batch',
            'verification exports and automated key',
            'expiry notifications for workspace owners.',
          ],
        },
      ],
      [
        {
          heading: 'COMPLIANCE SIGN-OFF',
          lines: [
            'Approved by the Security Architecture',
            'Review Board on December 4, 2026.',
          ],
        },
      ],
    ],
  ];

  {
    const doc = await buildColumnPdf(twoColBase, { title: '2-Column Security Brief', header: 'TWO-COLUMN BRIEF' });
    save('13-two-column-original.pdf', await doc.save());
  }
  {
    const twoColMod = structuredClone(twoColBase);
    // Modify Page 1 Right Column
    twoColMod[0][1][0].lines = [
      'Public verifiers submitted 28,900 PDFs',
      'this quarter. Paragraph-level localization',
      'succeeded on 99.8% of eligible documents.',
    ];
    // Modify Page 2 Left Column
    twoColMod[1][0][0].lines = [
      'Planned enhancements include DOCX',
      'support, PAdES signatures, and automated',
      'key expiry alerts for workspace owners.',
    ];
    const doc = await buildColumnPdf(twoColMod, { title: '2-Column Security Brief', header: 'TWO-COLUMN BRIEF' });
    save('14-two-column-modified.pdf', await doc.save());
  }

  // 15 & 16. Three-column PDF (landscape)
  const threeColBase = [
    [
      [
        {
          heading: 'COL 1 · OVERVIEW',
          lines: [
            'Vault preserves paragraph',
            'hashes and bounding boxes',
            'for every signed PDF.',
          ],
        },
      ],
      [
        {
          heading: 'COL 2 · METRICS',
          lines: [
            'Chunk size: 64 KiB',
            'Hash: SHA-256',
            'Signature: Ed25519',
          ],
        },
      ],
      [
        {
          heading: 'COL 3 · STATUS',
          lines: [
            'All systems operational.',
            'Merkle root verified.',
          ],
        },
      ],
    ],
  ];

  {
    const doc = await buildColumnPdf(threeColBase, { title: '3-Column Spec Sheet', header: 'THREE-COLUMN SPEC' });
    save('15-three-column-original.pdf', await doc.save());
  }
  {
    const threeColMod = structuredClone(threeColBase);
    // Modify middle column
    threeColMod[0][1][0].lines = [
      'Chunk size: 64 KiB',
      'Hash: SHA-256 (Merkle)',
      'Signature: Ed25519-V2',
    ];
    // Add paragraph in 3rd column
    threeColMod[0][2].push({
      heading: 'COL 3 · ADDENDUM',
      lines: [
        'Added post-signing note',
        'in the third column.',
      ],
    });
    const doc = await buildColumnPdf(threeColMod, { title: '3-Column Spec Sheet', header: 'THREE-COLUMN SPEC' });
    save('16-three-column-modified.pdf', await doc.save());
  }

  // 17 & 18. Unicode / accented characters + whitespace edge case
  const unicodeBase = [
    [
      {
        heading: '1. INTERNATIONAL CLAUSE',
        lines: [
          'The café in Zürich agreed to transfer €12,500 to François Müller under',
          'the naïve assumption that all naïve clauses remain unchanged.',
        ],
      },
      {
        heading: '2. TECHNICAL NOTE',
        lines: [
          'Canonicalization collapses extra   spaces and normalizes NFC text.',
        ],
      },
    ],
  ];
  {
    const doc = await buildPdfFromPages(unicodeBase, { title: 'Unicode Edge Case' });
    save('17-unicode-original.pdf', await doc.save());
  }
  {
    const unicodeMod = structuredClone(unicodeBase);
    unicodeMod[0][0].lines = [
      'The café in Zürich agreed to transfer €19,800 to François Müller under',
      'the strict condition that all naïve clauses remain unchanged.',
    ];
    const doc = await buildPdfFromPages(unicodeMod, { title: 'Unicode Edge Case' });
    save('18-unicode-modified.pdf', await doc.save());
  }

  // 19. Blank / no-text page (vector graphics only) — tests sparse/no-text page behavior
  {
    const doc = await PDFDocument.create();
    const page = doc.addPage([612, 792]);
    page.drawRectangle({ x: 100, y: 300, width: 412, height: 200, color: rgb(0.9, 0.9, 0.92), borderColor: rgb(0.2, 0.2, 0.2), borderWidth: 2 });
    save('19-blank-vector-only.pdf', await doc.save());
  }

  // 20 & 21. Single-paragraph (1-leaf Merkle tree) edge case
  {
    const doc = await buildPdfFromPages([[{ heading: '', lines: ['Single paragraph leaf node for Merkle tree boundary verification.'] }]], { title: 'Single Leaf' });
    save('20-single-paragraph-original.pdf', await doc.save());
  }
  {
    const doc = await buildPdfFromPages([[{ heading: '', lines: ['Single paragraph leaf node modified for Merkle tree boundary verification.'] }]], { title: 'Single Leaf' });
    save('21-single-paragraph-modified.pdf', await doc.save());
  }

  // 22. Real password-encrypted PDF via qpdf (preflight rejection: encrypted)
  try {
    const encPath = join(OUT_DIR, '22-reject-encrypted.pdf');
    execFileSync('qpdf', ['--encrypt', 'secret123', 'owner456', '256', '--', origPath, encPath]);
    console.log('Generated 22-reject-encrypted.pdf (encrypted via qpdf)');
  } catch (err) {
    console.warn('Skipped 22-reject-encrypted.pdf:', err.message);
  }

  // 23. Single file with 2 surgical edits (Page 1 + Page 3) vs 01-contract-original.pdf
  {
    const pages = structuredClone(PAGES_BASE);
    pages[0][1].lines = [
      'Provider shall deliver cryptographic document integrity, verification APIs, and dedicated',
      'signing infrastructure in accordance with the technical specifications agreed by both parties.',
    ];
    pages[2][2].lines = [
      'This Agreement shall be governed by and construed in accordance with the laws of the',
      'State of New York, without regard to its conflict of laws principles.',
    ];
    const doc = await buildPdfFromPages(pages, { title: 'Master Services Agreement', author: 'Vault Test Suite' });
    save('23-single-file-2-edits.pdf', await doc.save());
  }

  // 24. Single file with 3 edits across all 3 pages vs 01-contract-original.pdf
  {
    const pages = structuredClone(PAGES_BASE);
    pages[0][0].lines = [
      'This Master Services Agreement (the "Agreement") is entered into as of December 15, 2026,',
      'between Acme Cloud Systems Inc. ("Provider") and Horizon Logistics Ltd. ("Client").',
    ];
    pages[1][0].lines = [
      'Client shall pay Provider an annual platform fee of $75,000 USD. Payment shall be made',
      'within 45 days of invoice receipt by wire transfer or ACH to the designated account.',
    ];
    pages[2][0].lines = [
      'Either party may terminate this Agreement upon ninety (90) days written notice if the other',
      'party materially breaches any obligation and fails to cure within the notice period.',
    ];
    const doc = await buildPdfFromPages(pages, { title: 'Master Services Agreement', author: 'Vault Test Suite' });
    save('24-single-file-3-edits.pdf', await doc.save());
  }

  // 25. Single file with 3 mixed change types (1 modified Page 1, 1 removed Page 2, 1 added Page 3)
  {
    const pages = structuredClone(PAGES_BASE);
    pages[0][2].lines = [
      'This Agreement commences on the Effective Date and continues for an initial term of',
      'thirty-six (36) months unless terminated earlier in accordance with Section 6.',
    ];
    pages[1].splice(1, 1); // Remove 4. CONFIDENTIALITY on Page 2
    pages[2].push({
      heading: '9. COMPLIANCE & AUDIT',
      lines: [
        'Provider shall maintain SOC 2 Type II certification and provide annual audit summaries',
        'to Client upon written request.',
      ],
    });
    const doc = await buildPdfFromPages(pages, { title: 'Master Services Agreement', author: 'Vault Test Suite' });
    save('25-single-file-mixed-3-changes.pdf', await doc.save());
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
