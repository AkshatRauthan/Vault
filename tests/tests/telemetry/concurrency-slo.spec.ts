import { describe, expect, it } from 'vitest';
import {
  HealthReportSchema,
  UploadAcceptedSchema,
  VerificationResultSchema,
} from '../../src/core/contracts.ts';
import {
  buildDocxFixture,
  buildPdfFixture,
  buildPptxFixture,
  buildXlsxFixture,
  MEDIA_TYPES,
} from '../../src/core/fixtures.ts';
import { computeLatencyStats, telemetryBus } from '../../src/core/telemetry.ts';
import { VaultTestClient } from '../../src/core/vault-client.ts';

const CONCURRENCY = Math.max(2, Number.parseInt(process.env.VAULT_LOAD_CONCURRENCY || '4', 10));

describe('Tier 4 — Platform Concurrency, Contention & SLI/SLO Gate', () => {
  it(`handles ${CONCURRENCY}x parallel mixed-format sign + download + verify cycles with zero 5xx errors`, async () => {
    const preHealth = await new VaultTestClient('slo-probe').health({
      suite: '08-telemetry',
      schema: HealthReportSchema,
      expectStatus: 200,
    });
    telemetryBus.recordHealth('pre-burst', preHealth.data);

    const seed = `${Date.now().toString(36)}t4`;
    const pdfBytes = await buildPdfFixture([['Concurrent PDF Contract Clause']]);
    const docxBytes = await buildDocxFixture(['Concurrent DOCX Contract Clause']);
    const xlsxBytes = await buildXlsxFixture([
      { name: 'Data', rows: [[{ ref: 'A1', value: 'Metric' }, { ref: 'B1', value: 777 }]] },
    ]);
    const pptxBytes = await buildPptxFixture([['Concurrent PPTX Slide 1']]);

    const workloads: Array<{ fmt: 'pdf' | 'docx' | 'xlsx' | 'pptx'; name: string; mime: string; bytes: Buffer }> = [
      { fmt: 'pdf', name: 'burst.pdf', mime: MEDIA_TYPES.pdf, bytes: pdfBytes },
      { fmt: 'docx', name: 'burst.docx', mime: MEDIA_TYPES.docx, bytes: docxBytes },
      { fmt: 'xlsx', name: 'burst.xlsx', mime: MEDIA_TYPES.xlsx, bytes: xlsxBytes },
      { fmt: 'pptx', name: 'burst.pptx', mime: MEDIA_TYPES.pptx, bytes: pptxBytes },
    ];

    const workers = Array.from({ length: CONCURRENCY }, async (_, idx) => {
      const workerClient = new VaultTestClient(`burst-worker-${idx}`);
      await workerClient.registerAndLogin(`${seed}w${idx}`);
      const w = workloads[idx % workloads.length];

      const up = await workerClient.uploadFile(w.name, w.bytes, w.mime, {
        displayName: `Burst ${w.fmt.toUpperCase()} #${idx}`,
        suite: '08-telemetry',
        format: w.fmt,
        schema: UploadAcceptedSchema,
        expectStatus: 201,
      });

      const docId = up.data.document?.documentId ?? up.data.version.documentId;
      const verId = up.data.version.versionId;

      const dl = await workerClient.request(`/documents/${docId}/versions/${verId}/download`, {
        binary: true,
        suite: '08-telemetry',
        format: w.fmt,
        expectStatus: 200,
      });

      const ver = await workerClient.verifyEmbedded(w.name, dl.rawBuffer!, w.mime, {
        anonymous: true,
        suite: '08-telemetry',
        format: w.fmt,
        schema: VerificationResultSchema,
        expectStatus: 200,
      });

      expect(ver.data.byteEvidence.signatureValid).toBe(true);
      expect(ver.data.byteEvidence.byteIdentical).toBe(true);
      await workerClient.cleanupDocuments();
    });

    await Promise.all(workers);

    const postHealth = await new VaultTestClient('slo-probe').health({
      suite: '08-telemetry',
      schema: HealthReportSchema,
      expectStatus: 200,
    });
    telemetryBus.recordHealth('post-burst', postHealth.data);
    expect(postHealth.data.status).toBe('ok');

    const burstSamples = telemetryBus.getSamples().filter((s) => s.suite === '08-telemetry');
    const stats = computeLatencyStats(burstSamples);
    expect(stats.errorCount).toBe(0);
    // Generous SLO ceiling (10s p95) so slow local Docker/OpenBao stays green while catching hangs
    expect(stats.p95Ms).toBeLessThan(10_000);
  });
});
