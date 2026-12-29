import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import { Command } from '@langchain/langgraph';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { IncidentRecord, TimelineEvent } from '@war-room/shared';
import { closeWarRoomDb, connectWarRoomDb, getWarRoomDb } from './db.js';
import { getWarRoomGraph } from './agents/graph.js';
import { GraphCallbacks } from './agents/nodes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const PORT = Number(process.env.WAR_ROOM_PORT ?? 4002);
const SHOP_BASE_URL = process.env.SHOP_BASE_URL || `http://127.0.0.1:${process.env.SHOP_PORT ?? 4001}`;

async function main(): Promise<void> {
  await connectWarRoomDb();
  const db = getWarRoomDb();

  const app = express();
  app.use(cors());
  app.use(express.json());

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  // Broadcast live shop metrics every 3s
  const metricsPoller = setInterval(async () => {
    try {
      const [healthRes, metricsRes] = await Promise.all([
        fetch(`${SHOP_BASE_URL}/admin/health`),
        fetch(`${SHOP_BASE_URL}/admin/metrics`),
      ]);
      if (healthRes.ok && metricsRes.ok) {
        const health = await healthRes.json();
        const metrics = await metricsRes.json();
        io.emit('metrics:update', { health, metrics: metrics.metrics ?? [] });
      }
    } catch {
      // Shop might not be started yet
    }
  }, 3000);

  // Proxy endpoints for Demo Shop faults & metrics
  app.get('/api/shop/faults', async (_req, res) => {
    try {
      const r = await fetch(`${SHOP_BASE_URL}/admin/faults`);
      res.status(r.status).json(await r.json());
    } catch (err) {
      res.status(502).json({ error: 'Shop service unreachable', detail: String(err) });
    }
  });

  app.post('/api/shop/break', async (req, res) => {
    try {
      const r = await fetch(`${SHOP_BASE_URL}/admin/faults/inject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req.body ?? {}),
      });
      const data = await r.json();
      // Immediately generate a traffic burst so logs & metrics reflect the fault
      await fetch(`${SHOP_BASE_URL}/admin/traffic/burst`, { method: 'POST' });
      res.status(r.status).json(data);
    } catch (err) {
      res.status(502).json({ error: 'Failed to inject fault on shop', detail: String(err) });
    }
  });

  app.post('/api/shop/reset', async (req, res) => {
    try {
      const r = await fetch(`${SHOP_BASE_URL}/admin/faults/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req.body ?? {}),
      });
      res.status(r.status).json(await r.json());
    } catch (err) {
      res.status(502).json({ error: 'Failed to reset shop faults', detail: String(err) });
    }
  });

  app.get('/api/shop/metrics', async (_req, res) => {
    try {
      const [healthRes, metricsRes] = await Promise.all([
        fetch(`${SHOP_BASE_URL}/admin/health`),
        fetch(`${SHOP_BASE_URL}/admin/metrics`),
      ]);
      res.json({
        health: await healthRes.json(),
        metrics: ((await metricsRes.json()) as { metrics: unknown[] }).metrics ?? [],
      });
    } catch (err) {
      res.status(502).json({ error: 'Shop metrics unreachable', detail: String(err) });
    }
  });

  // Start a new AI investigation
  app.post('/api/incidents/start', async (req, res) => {
    const incidentId = `INC-${Date.now().toString().slice(-6)}`;
    const threadId = `thread-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const record: IncidentRecord = {
      incidentId,
      threadId,
      createdAt: new Date().toISOString(),
      status: 'investigating',
      activeFaultHint: req.body?.activeFaultHint,
      timeline: [],
      tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostUsd: 0 },
    };

    await db.collection<IncidentRecord>('incidents').insertOne(record);
    res.status(202).json(record);

    // Run LangGraph asynchronously and stream events via Socket.IO
    const callbacks: GraphCallbacks = {
      onNodeActive: (node) => {
        io.emit('graph:node_active', { incidentId, threadId, node });
      },
      onTimeline: (event: TimelineEvent) => {
        io.emit('incident:timeline', { incidentId, threadId, event });
        void db.collection<IncidentRecord>('incidents').updateOne(
          { incidentId },
          { $push: { timeline: event } }
        );
      },
    };

    try {
      const graph = getWarRoomGraph();
      const result = await graph.invoke(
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
        { configurable: { thread_id: threadId, callbacks } }
      );

      // Check if paused at human_approval interrupt
      const snapshot = await graph.getState({ configurable: { thread_id: threadId } });
      const isPaused = snapshot.next.includes('human_approval');

      const updateFields: Partial<IncidentRecord> = {
        status: isPaused ? 'awaiting_approval' : 'resolved',
        triageSeverity: result.triageSeverity,
        rootCauseCategory: result.rootCauseCategory,
        rootCauseSummary: result.rootCauseSummary,
        confidence: result.confidence,
        proposedFix: result.proposedFix,
        tokenUsage: result.tokenUsage,
      };

      await db.collection<IncidentRecord>('incidents').updateOne({ incidentId }, { $set: updateFields });
      const updated = await db.collection<IncidentRecord>('incidents').findOne({ incidentId });

      if (isPaused) {
        io.emit('graph:node_active', { incidentId, threadId, node: 'human_approval' });
        io.emit('incident:approval_required', updated);
      } else {
        io.emit('incident:updated', updated);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await db.collection<IncidentRecord>('incidents').updateOne(
        { incidentId },
        { $set: { status: 'failed' } }
      );
      io.emit('incident:error', { incidentId, threadId, error: msg });
    }
  });

  // Human-in-the-loop Approve / Reject decision
  app.post('/api/incidents/:threadId/decision', async (req, res) => {
    const { threadId } = req.params;
    const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';

    const existing = await db.collection<IncidentRecord>('incidents').findOne({ threadId });
    if (!existing) {
      res.status(404).json({ error: 'Incident thread not found' });
      return;
    }

    await db.collection<IncidentRecord>('incidents').updateOne(
      { threadId },
      { $set: { status: decision === 'approved' ? 'executing' : 'rejected', approvalDecision: decision } }
    );
    res.json({ ok: true, threadId, decision });

    const callbacks: GraphCallbacks = {
      onNodeActive: (node) => {
        io.emit('graph:node_active', { incidentId: existing.incidentId, threadId, node });
      },
      onTimeline: (event) => {
        io.emit('incident:timeline', { incidentId: existing.incidentId, threadId, event });
        void db.collection<IncidentRecord>('incidents').updateOne(
          { threadId },
          { $push: { timeline: event } }
        );
      },
    };

    try {
      const graph = getWarRoomGraph();
      const finalState = await graph.invoke(new Command({ resume: decision }), {
        configurable: { thread_id: threadId, callbacks },
      });

      const finalStatus: IncidentRecord['status'] =
        decision === 'rejected'
          ? 'rejected'
          : finalState.verificationPassed
            ? 'resolved'
            : 'failed';

      await db.collection<IncidentRecord>('incidents').updateOne(
        { threadId },
        {
          $set: {
            status: finalStatus,
            resolvedAt: new Date().toISOString(),
            executionResult: finalState.executionResult,
            verificationPassed: finalState.verificationPassed,
            postmortemMarkdown: finalState.postmortemMarkdown,
            tokenUsage: finalState.tokenUsage,
          },
        }
      );

      const updated = await db.collection<IncidentRecord>('incidents').findOne({ threadId });
      io.emit('graph:node_active', { incidentId: existing.incidentId, threadId, node: 'done' });
      io.emit('incident:updated', updated);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await db.collection<IncidentRecord>('incidents').updateOne(
        { threadId },
        { $set: { status: 'failed' } }
      );
      io.emit('incident:error', { incidentId: existing.incidentId, threadId, error: msg });
    }
  });

  app.get('/api/incidents', async (_req, res) => {
    const list = await db
      .collection<IncidentRecord>('incidents')
      .find({})
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();
    res.json({ incidents: list });
  });

  app.get('/api/incidents/:incidentId', async (req, res) => {
    const doc = await db.collection<IncidentRecord>('incidents').findOne({
      incidentId: req.params.incidentId,
    });
    if (!doc) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }
    res.json(doc);
  });

  app.get('/api/eval/latest', async (_req, res) => {
    const latest = await db
      .collection('eval_runs')
      .findOne({}, { sort: { completedAt: -1 } });
    res.json({ evalRun: latest ?? null });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'war-room-api' });
  });

  server.listen(PORT, () => {
    console.log(`[war-room-api] Listening on http://localhost:${PORT}`);
  });

  const shutdown = async () => {
    clearInterval(metricsPoller);
    server.close();
    await closeWarRoomDb();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('[war-room-api] Fatal startup error:', err);
  process.exit(1);
});
