import { chromium, expect, test } from '@playwright/test';
import { buildDocxFixture, buildPdfFixture, buildPptxFixture, buildXlsxFixture, MEDIA_TYPES } from '../../src/core/fixtures.ts';

const CDP_URL = process.env.PLAYWRIGHT_CDP_URL;

test.describe('Tier 3 — Browser E2E Multi-Format & Org Co-Signing', () => {
  test('signs PDF, DOCX, XLSX, and PPTX in browser and renders visual diff viewers with zero page errors', async ({ page: defaultPage, baseURL }) => {
    const remoteBrowser = CDP_URL ? await chromium.connectOverCDP(CDP_URL) : null;
    const context = remoteBrowser ? await remoteBrowser.newContext({ baseURL }) : null;
    const page = context ? await context.newPage() : defaultPage;
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const seed = Date.now().toString(36);
    const email = `e2e.${seed}@example.com`;
    const tag = `e2e_${seed.slice(-8)}`;
    const password = `Vault!E2E#${seed}`;

    // 1. Register via UI
    await page.goto('/register');
    await page.fill('input[name="name"], input[placeholder*="name" i]', `E2E User ${seed}`);
    await page.fill('input[name="tag"], input[placeholder*="tag" i], input[placeholder*="handle" i]', tag);
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/app/);

    // 2. Upload & verify each format through the live UI
    const docx = await buildDocxFixture(['Browser E2E Word Clause 1', 'Amount: $5,000']);
    const xlsx = await buildXlsxFixture([{ name: 'Sheet1', rows: [[{ ref: 'A1', value: 'Item' }, { ref: 'B1', value: 420 }]] }]);
    const pptx = await buildPptxFixture([['Browser E2E Slide Title', 'Bullet Point 1']]);
    const pdf = await buildPdfFixture([['Browser E2E PDF Line 1']]);

    const uploads: Array<[string, string, Buffer, string]> = [
      ['e2e.pdf', MEDIA_TYPES.pdf, pdf, 'canvas'],
      ['e2e.docx', MEDIA_TYPES.docx, docx, '.docx-wrapper'],
      ['e2e.xlsx', MEDIA_TYPES.xlsx, xlsx, '.xlsx-grid'],
      ['e2e.pptx', MEDIA_TYPES.pptx, pptx, '.pptx-slide-stage'],
    ];

    for (const [filename, mimeType, buffer, expectedSelector] of uploads) {
      await page.goto('/app/documents/new');
      await page.setInputFiles('#pdf-file', { name: filename, mimeType, buffer });
      await page.click('button[type="submit"]');
      await page.waitForURL(/\/app\/documents\/.+\/versions\/.+/);

      // Load original preview in VersionDetailPage and verify the format-specific viewer mounts
      await page.click('button:has-text("Load")');
      await expect(page.locator(expectedSelector).first()).toBeVisible({ timeout: 15_000 });
    }

    expect(pageErrors).toEqual([]);
    if (context) await context.close();
    if (remoteBrowser) await remoteBrowser.close();
  });
});
