import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Reporter, TestModule } from 'vitest/node';
import { computeLatencyStats, telemetryBus, type TelemetrySample } from './telemetry.ts';

function readJsonl<T>(filePath: string): T[] {
  if (!existsSync(filePath)) return [];
  const raw = readFileSync(filePath, 'utf8');
  const out: T[] = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      out.push(JSON.parse(trimmed) as T);
    } catch {
      // Ignore partial line
    }
  }
  return out;
}

function groupBy<T>(items: T[], keyFn: (item: T) => string): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const item of items) {
    const key = keyFn(item);
    (out[key] ??= []).push(item);
  }
  return out;
}

export class TelemetryReporter implements Reporter {
  private reportDir = join(process.cwd(), 'reports');
  private startMs = Date.now();

  onInit(): void {
    this.startMs = Date.now();
    telemetryBus.reset();
  }

  onTestRunEnd(testModules: ReadonlyArray<TestModule>): void {
    const spoolDir = join(this.reportDir, '.spool');
    const spooledSamples = readJsonl<TelemetrySample>(join(spoolDir, 'samples.jsonl'));
    const spooledHealth = readJsonl<{ phase: string; timestamp: string; payload: unknown }>(join(spoolDir, 'health.jsonl'));
    const samples = spooledSamples.length > 0 ? spooledSamples : telemetryBus.getSamples();
    const healthSnapshots = spooledHealth.length > 0 ? spooledHealth : telemetryBus.getHealthSnapshots();
    const totalDurationMs = Date.now() - this.startMs;

    let passed = 0;
    let failed = 0;
    let skipped = 0;

    for (const mod of testModules) {
      for (const test of mod.children.allTests()) {
        const state = test.result()?.state;
        if (state === 'passed') passed += 1;
        else if (state === 'failed') failed += 1;
        else skipped += 1;
      }
    }

    const byEndpoint: Record<string, ReturnType<typeof computeLatencyStats>> = {};
    for (const [ep, list] of Object.entries(groupBy(samples, (s: TelemetrySample) => `${s.method} ${s.endpoint}`))) {
      byEndpoint[ep] = computeLatencyStats(list);
    }

    const byFormat: Record<string, ReturnType<typeof computeLatencyStats>> = {};
    for (const [fmt, list] of Object.entries(groupBy(samples.filter((s) => Boolean(s.format)), (s) => s.format!))) {
      byFormat[fmt] = computeLatencyStats(list);
    }

    const overall = computeLatencyStats(samples);
    const report = {
      generatedAt: new Date().toISOString(),
      totalDurationMs,
      summary: {
        passed,
        failed,
        skipped,
        httpRequests: samples.length,
        throughputRps: totalDurationMs > 0 ? Number(((samples.length / totalDurationMs) * 1000).toFixed(2)) : 0,
      },
      overallHttp: overall,
      byFormat,
      byEndpoint,
      healthSnapshots,
    };

    try {
      rmSync(spoolDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }

    mkdirSync(this.reportDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    writeFileSync(join(this.reportDir, `telemetry-${stamp}.json`), JSON.stringify(report, null, 2));
    writeFileSync(join(this.reportDir, 'telemetry-latest.json'), JSON.stringify(report, null, 2));

    if (samples.length > 0) {
      console.log('\n================= VAULT SYSTEM TELEMETRY SCORECARD =================');
      console.log(
        `HTTP Requests: ${samples.length} | 5xx/Net Errors: ${overall.errorCount} | Throughput: ${report.summary.throughputRps} req/s`,
      );
      console.log(
        `Overall Latency: min=${overall.minMs}ms | p50=${overall.p50Ms}ms | p95=${overall.p95Ms}ms | p99=${overall.p99Ms}ms | max=${overall.maxMs}ms`,
      );
      if (Object.keys(byFormat).length > 0) {
        console.log('\nFormat Benchmarks:');
        for (const [fmt, st] of Object.entries(byFormat)) {
          console.log(`  - ${fmt.toUpperCase().padEnd(5)} n=${st.count} p50=${st.p50Ms}ms p95=${st.p95Ms}ms max=${st.maxMs}ms`);
        }
      }
      console.log(`Report saved -> dev/tests/reports/telemetry-latest.json`);
      console.log('====================================================================\n');
    }
  }
}
