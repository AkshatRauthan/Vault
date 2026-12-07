import { describe, expect, it } from 'vitest';
import { ErrorEnvelopeSchema, HealthReportSchema } from '../../src/core/contracts.ts';
import { telemetryBus } from '../../src/core/telemetry.ts';
import { VaultTestClient } from '../../src/core/vault-client.ts';

describe('Suite 01 — Infrastructure Health, Security Headers & Error Envelope', () => {
  const client = new VaultTestClient('health-probe');

  it('reports live healthy status across MongoDB, Redis, OpenBao, and Storage', async () => {
    const res = await client.health({
      suite: '01-health',
      schema: HealthReportSchema,
      expectStatus: 200,
    });

    telemetryBus.recordHealth('baseline', res.data);
    expect(res.data.status).toBe('ok');

    const checks = res.data.dependencies ?? res.data.checks ?? {};
    for (const [name, dep] of Object.entries(checks)) {
      expect(dep.status, `Dependency ${name} should be up`).toBe('up');
    }
  });

  it('attaches Helmet security headers and returns structured 404 without stack leaks', async () => {
    const res = await client.request('/nonexistent-route-probe-404', {
      anonymous: true,
      suite: '01-health',
      schema: ErrorEnvelopeSchema,
      expectStatus: 404,
    });

    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.data.stack).toBeUndefined();
  });
});
