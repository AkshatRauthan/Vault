import { appendFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export interface TelemetrySample {
  timestamp: string;
  suite: string;
  actor: string;
  method: string;
  endpoint: string;
  status: number;
  durationMs: number;
  reqBytes: number;
  resBytes: number;
  format?: string;
}

export interface LatencyStats {
  count: number;
  errorCount: number;
  minMs: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  totalReqBytes: number;
  totalResBytes: number;
}

export function normalizeEndpoint(path: string): string {
  return path
    .split('?')[0]
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:uuid')
    .replace(/\/doc_[a-zA-Z0-9_-]+/g, '/:documentId')
    .replace(/\/ver_[a-zA-Z0-9_-]+/g, '/:versionId')
    .replace(/\/key_[a-zA-Z0-9_-]+/g, '/:keyId')
    .replace(/\/org_[a-zA-Z0-9_-]+/g, '/:orgId');
}

export function computeLatencyStats(samples: TelemetrySample[]): LatencyStats {
  if (samples.length === 0) {
    return {
      count: 0,
      errorCount: 0,
      minMs: 0,
      avgMs: 0,
      p50Ms: 0,
      p95Ms: 0,
      p99Ms: 0,
      maxMs: 0,
      totalReqBytes: 0,
      totalResBytes: 0,
    };
  }
  const sorted = [...samples].map((s) => s.durationMs).sort((a, b) => a - b);
  const pct = (p: number) => {
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return Number(sorted[idx].toFixed(2));
  };
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: samples.length,
    errorCount: samples.filter((s) => s.status >= 500 || s.status === 0).length,
    minMs: Number(sorted[0].toFixed(2)),
    avgMs: Number((sum / samples.length).toFixed(2)),
    p50Ms: pct(50),
    p95Ms: pct(95),
    p99Ms: pct(99),
    maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
    totalReqBytes: samples.reduce((acc, s) => acc + s.reqBytes, 0),
    totalResBytes: samples.reduce((acc, s) => acc + s.resBytes, 0),
  };
}

class TelemetryBus {
  private samples: TelemetrySample[] = [];
  private healthSnapshots: Array<{ phase: string; timestamp: string; payload: unknown }> = [];
  private startedAt = Date.now();
  private spoolDir = join(process.cwd(), 'reports', '.spool');

  private ensureSpool(): void {
    mkdirSync(this.spoolDir, { recursive: true });
  }

  record(sample: TelemetrySample): void {
    this.samples.push(sample);
    try {
      this.ensureSpool();
      appendFileSync(join(this.spoolDir, 'samples.jsonl'), `${JSON.stringify(sample)}\n`);
    } catch {
      // Ignore spool failures in restricted environments
    }
  }

  recordHealth(phase: string, payload: unknown): void {
    const entry = {
      phase,
      timestamp: new Date().toISOString(),
      payload,
    };
    this.healthSnapshots.push(entry);
    try {
      this.ensureSpool();
      appendFileSync(join(this.spoolDir, 'health.jsonl'), `${JSON.stringify(entry)}\n`);
    } catch {
      // Ignore spool failures in restricted environments
    }
  }

  getSamples(): TelemetrySample[] {
    return this.samples;
  }

  getHealthSnapshots() {
    return this.healthSnapshots;
  }

  getStartedAt(): number {
    return this.startedAt;
  }

  reset(): void {
    this.samples = [];
    this.healthSnapshots = [];
    this.startedAt = Date.now();
    try {
      rmSync(this.spoolDir, { recursive: true, force: true });
      this.ensureSpool();
    } catch {
      // Ignore spool cleanup errors
    }
  }
}

export const telemetryBus = new TelemetryBus();
