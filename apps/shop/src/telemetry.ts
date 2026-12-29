import { LogEntry, MetricSnapshot } from '@war-room/shared';
import { getShopDb } from './db.js';
import { runtimeState } from './runtimeState.js';

interface SamplePoint {
  ts: number;
  latencyMs: number;
  statusCode: number;
  dbQueryMs: number;
}

const WINDOW_MS = 15_000;
const samples: SamplePoint[] = [];
let metricsTimer: NodeJS.Timeout | null = null;
let latestSnapshot: MetricSnapshot | null = null;

export function recordRequestSample(latencyMs: number, statusCode: number, dbQueryMs = 0): void {
  const now = Date.now();
  samples.push({ ts: now, latencyMs, statusCode, dbQueryMs });
  pruneSamples(now);
}

function pruneSamples(now: number): void {
  const cutoff = now - WINDOW_MS;
  while (samples.length > 0 && samples[0].ts < cutoff) {
    samples.shift();
  }
}

export async function writeStructuredLog(entry: Omit<LogEntry, 'timestamp' | 'service'>): Promise<void> {
  const fullEntry: LogEntry = {
    timestamp: new Date(),
    service: 'demo-shop',
    ...entry,
  };

  try {
    const db = getShopDb();
    await db.collection('telemetry_logs').insertOne(fullEntry);
  } catch (err) {
    console.error('[telemetry] Failed to write log:', err instanceof Error ? err.message : err);
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return Math.round(sorted[idx] * 100) / 100;
}

export function computeCurrentSnapshot(): MetricSnapshot {
  const now = Date.now();
  pruneSamples(now);

  const count = samples.length;
  const errorCount = samples.filter((s) => s.statusCode >= 400).length;
  const errorRate = count > 0 ? Math.round((errorCount / count) * 1000) / 1000 : 0;

  const latencies = samples.map((s) => s.latencyMs).sort((a, b) => a - b);
  const avgLatencyMs =
    count > 0 ? Math.round((latencies.reduce((acc, v) => acc + v, 0) / count) * 100) / 100 : 0;
  const p50LatencyMs = percentile(latencies, 0.5);
  const p95LatencyMs = percentile(latencies, 0.95);

  const dbSamples = samples.filter((s) => s.dbQueryMs > 0);
  const dbQueryAvgMs =
    dbSamples.length > 0
      ? Math.round((dbSamples.reduce((a, b) => a + b.dbQueryMs, 0) / dbSamples.length) * 100) / 100
      : 0;

  const mem = process.memoryUsage();
  const memoryRssMb = Math.round((mem.rss / (1024 * 1024)) * 10) / 10;
  const heapUsedMb = Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10;
  const leakMb =
    (runtimeState.memoryLeakBuffers.catalog.length +
      runtimeState.memoryLeakBuffers.cart.length +
      runtimeState.memoryLeakBuffers.checkout.length) *
    2;

  let status: MetricSnapshot['status'] = 'healthy';
  if (errorRate >= 0.2 || p95LatencyMs >= 1000 || memoryRssMb >= 450 || leakMb >= 24) {
    status = 'critical';
  } else if (errorRate >= 0.05 || p95LatencyMs >= 250 || dbQueryAvgMs >= 200 || leakMb >= 8) {
    status = 'degraded';
  }

  const snapshot: MetricSnapshot = {
    timestamp: new Date(now),
    service: 'demo-shop',
    windowSeconds: WINDOW_MS / 1000,
    requestCount: count,
    errorCount,
    errorRate,
    p50LatencyMs,
    p95LatencyMs,
    avgLatencyMs,
    memoryRssMb,
    heapUsedMb,
    dbQueryAvgMs,
    status,
  };

  latestSnapshot = snapshot;
  return snapshot;
}

export function getLatestMetricSnapshot(): MetricSnapshot {
  return latestSnapshot ?? computeCurrentSnapshot();
}

export async function flushMetricSnapshot(): Promise<MetricSnapshot> {
  const snapshot = computeCurrentSnapshot();
  try {
    const db = getShopDb();
    await db.collection('telemetry_metrics').insertOne(snapshot);
  } catch (err) {
    console.error('[telemetry] Failed to write metric snapshot:', err instanceof Error ? err.message : err);
  }
  return snapshot;
}

export function startMetricsFlusher(intervalMs = 5000): void {
  if (metricsTimer) return;
  metricsTimer = setInterval(() => {
    void flushMetricSnapshot();
  }, intervalMs);
}

export function stopMetricsFlusher(): void {
  if (metricsTimer) {
    clearInterval(metricsTimer);
    metricsTimer = null;
  }
}
