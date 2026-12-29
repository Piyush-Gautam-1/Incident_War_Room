import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { Command } from '@langchain/langgraph';
import { EvalRunSummary, FaultEvalResult } from '@war-room/shared';
import { connectWarRoomDb, closeWarRoomDb, getWarRoomDb } from '../apps/war-room-api/src/db.js';
import { getWarRoomGraph } from '../apps/war-room-api/src/agents/graph.js';
import { runSingleAgentBaseline } from '../apps/war-room-api/src/agents/baselineAgent.js';
import { getGeminiModelName } from '../apps/war-room-api/src/llm/geminiClient.js';
import { GROUND_TRUTH, FaultGroundTruth } from './groundTruth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOP_PORT = 4095;
const SHOP_BASE_URL = `http://127.0.0.1:${SHOP_PORT}`;
process.env.SHOP_PORT = String(SHOP_PORT);
process.env.SHOP_BASE_URL = SHOP_BASE_URL;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitForShop(): Promise<void> {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${SHOP_BASE_URL}/admin/health`);
      if (r.ok) return;
    } catch {
      // wait
    }
    await sleep(500);
  }
  throw new Error('Demo shop failed to start for eval');
}

async function prepareFaultScenario(faultId: string): Promise<void> {
  const db = getWarRoomDb();
  await fetch(`${SHOP_BASE_URL}/admin/faults/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  await Promise.all([
    db.collection('telemetry_logs').deleteMany({}),
    db.collection('telemetry_metrics').deleteMany({}),
  ]);
  await fetch(`${SHOP_BASE_URL}/admin/faults/inject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ faultId }),
  });
  await fetch(`${SHOP_BASE_URL}/admin/traffic/burst`, { method: 'POST' });
  // Trigger a metric snapshot flush via /admin/remediate? No, call /admin/health after burst
  await sleep(250);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
}

function summarizeMode(items: FaultEvalResult[]) {
  const total = items.length || 1;
  return {
    totalFaults: items.length,
    rootCauseAccuracy: items.filter((r) => r.rootCauseCorrect).length / total,
    fixSuccessRate: items.filter((r) => r.fixSucceeded).length / total,
    medianDiagnosisTimeMs: median(items.map((r) => r.diagnosisTimeMs)),
    avgTokensPerIncident: items.reduce((s, r) => s + r.totalTokens, 0) / total,
    avgCostPerIncidentUsd: items.reduce((s, r) => s + r.estimatedCostUsd, 0) / total,
  };
}

async function evaluateMultiAgent(gt: FaultGroundTruth): Promise<FaultEvalResult> {
  await prepareFaultScenario(gt.faultId);
  const graph = getWarRoomGraph();
  const threadId = `eval-ma-${gt.faultId}-${Date.now()}`;
  const incidentId = `EVAL-${gt.faultId}`;
  const start = Date.now();

  try {
    const paused = await graph.invoke(
      {
        incidentId,
        threadId,
        triageSeverity: 'medium',
        affectedEndpoints: [],
        logFindings: '',
        logEvidence: [],
        metricsFindings: '',
        metricsEvidence: [],
        ragHits: [],
        rootCauseSummary: '',
        confidence: 0,
        investigationLoops: 0,
        executionResult: '',
        verificationPassed: false,
        postmortemMarkdown: '',
      },
      { configurable: { thread_id: threadId } }
    );

    const diagnosisTimeMs = Date.now() - start;
    const finalState = await graph.invoke(new Command({ resume: 'approved' }), {
      configurable: { thread_id: threadId },
    });

    const faultsRes = await fetch(`${SHOP_BASE_URL}/admin/faults`);
    const faultsJson = (await faultsRes.json()) as { activeFaults: string[] };

    return {
      faultId: gt.faultId,
      category: gt.category,
      mode: 'multi_agent',
      predictedCategory: String(paused.rootCauseCategory ?? 'unknown'),
      rootCauseCorrect: paused.rootCauseCategory === gt.category,
      fixSucceeded: Boolean(finalState.verificationPassed && faultsJson.activeFaults.length === 0),
      diagnosisTimeMs,
      totalTokens: finalState.tokenUsage?.totalTokens ?? 0,
      estimatedCostUsd: finalState.tokenUsage?.estimatedCostUsd ?? 0,
    };
  } catch (err) {
    return {
      faultId: gt.faultId,
      category: gt.category,
      mode: 'multi_agent',
      predictedCategory: 'error',
      rootCauseCorrect: false,
      fixSucceeded: false,
      diagnosisTimeMs: Date.now() - start,
      totalTokens: 0,
      estimatedCostUsd: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function evaluateSingleAgent(gt: FaultGroundTruth): Promise<FaultEvalResult> {
  await prepareFaultScenario(gt.faultId);
  try {
    const res = await runSingleAgentBaseline(SHOP_BASE_URL);
    return {
      faultId: gt.faultId,
      category: gt.category,
      mode: 'single_agent',
      predictedCategory: res.predictedCategory,
      rootCauseCorrect: res.predictedCategory === gt.category,
      fixSucceeded: res.fixSucceeded,
      diagnosisTimeMs: res.diagnosisTimeMs,
      totalTokens: res.totalTokens,
      estimatedCostUsd: res.estimatedCostUsd,
    };
  } catch (err) {
    return {
      faultId: gt.faultId,
      category: gt.category,
      mode: 'single_agent',
      predictedCategory: 'error',
      rootCauseCorrect: false,
      fixSucceeded: false,
      diagnosisTimeMs: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function main() {
  const limitArg = process.argv.find((a) => a.startsWith('--limit='));
  const limit = limitArg ? Number(limitArg.split('=')[1]) : GROUND_TRUTH.length;
  const targets = GROUND_TRUTH.slice(0, limit);

  const shopDir = path.resolve(__dirname, '../apps/shop');
  const shopProc = spawn('node', ['dist/index.js'], {
    cwd: shopDir,
    env: { ...process.env, SHOP_PORT: String(SHOP_PORT), DISABLE_TRAFFIC_SIM: 'true' },
    stdio: 'pipe',
  });

  const startedAt = new Date().toISOString();
  const results: FaultEvalResult[] = [];

  try {
    await waitForShop();
    await connectWarRoomDb();
    const db = getWarRoomDb();

    console.log(`[eval] Running ${targets.length} fault(s) for Multi-Agent vs Single-Agent Baseline...`);

    for (let i = 0; i < targets.length; i++) {
      const gt = targets[i];
      console.log(`[eval] (${i + 1}/${targets.length}) ${gt.faultId}...`);

      const ma = await evaluateMultiAgent(gt);
      results.push(ma);
      console.log(
        `  [multi_agent]  pred=${ma.predictedCategory} rc=${ma.rootCauseCorrect} fix=${ma.fixSucceeded} time=${ma.diagnosisTimeMs}ms tok=${ma.totalTokens}`
      );

      const sa = await evaluateSingleAgent(gt);
      results.push(sa);
      console.log(
        `  [single_agent] pred=${sa.predictedCategory} rc=${sa.rootCauseCorrect} fix=${sa.fixSucceeded} time=${sa.diagnosisTimeMs}ms tok=${sa.totalTokens}`
      );
    }

    const multiResults = results.filter((r) => r.mode === 'multi_agent');
    const singleResults = results.filter((r) => r.mode === 'single_agent');

    const summary: EvalRunSummary = {
      runId: `eval-${Date.now()}`,
      startedAt,
      completedAt: new Date().toISOString(),
      model: getGeminiModelName(),
      multiAgent: summarizeMode(multiResults),
      singleAgent: summarizeMode(singleResults),
      results,
    };

    await db.collection<EvalRunSummary>('eval_runs').insertOne(summary);

    console.log('\n=== EVALUATION SUMMARY ===');
    console.table([
      {
        mode: 'Multi-Agent LangGraph',
        faults: summary.multiAgent.totalFaults,
        rootCauseAcc: `${(summary.multiAgent.rootCauseAccuracy * 100).toFixed(1)}%`,
        fixSuccessRate: `${(summary.multiAgent.fixSuccessRate * 100).toFixed(1)}%`,
        medianDiagMs: summary.multiAgent.medianDiagnosisTimeMs,
        avgTokens: Math.round(summary.multiAgent.avgTokensPerIncident),
        avgCostUsd: summary.multiAgent.avgCostPerIncidentUsd.toFixed(6),
      },
      {
        mode: 'Single-Agent Baseline',
        faults: summary.singleAgent.totalFaults,
        rootCauseAcc: `${(summary.singleAgent.rootCauseAccuracy * 100).toFixed(1)}%`,
        fixSuccessRate: `${(summary.singleAgent.fixSuccessRate * 100).toFixed(1)}%`,
        medianDiagMs: summary.singleAgent.medianDiagnosisTimeMs,
        avgTokens: Math.round(summary.singleAgent.avgTokensPerIncident),
        avgCostUsd: summary.singleAgent.avgCostPerIncidentUsd.toFixed(6),
      },
    ]);
  } finally {
    shopProc.kill();
    await closeWarRoomDb();
  }
}

main().catch((err) => {
  console.error('[eval] Fatal error:', err);
  process.exit(1);
});
