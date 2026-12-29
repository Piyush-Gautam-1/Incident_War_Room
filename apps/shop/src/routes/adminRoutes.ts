import { Router, Request, Response } from 'express';
import { AllowlistActionSchema } from '@war-room/shared';
import { getShopDb } from '../db.js';
import {
  FAULT_CATALOG,
  applyAllowlistRemediation,
  injectFault,
  resetAllFaults,
  resetFault,
} from '../faults/catalog.js';
import { runtimeState } from '../runtimeState.js';
import { flushMetricSnapshot, getLatestMetricSnapshot } from '../telemetry.js';

const router = Router();

// List all 30 faults and active faults
router.get('/faults', (_req: Request, res: Response) => {
  res.json({
    totalFaults: FAULT_CATALOG.length,
    activeFaults: Array.from(runtimeState.activeFaults),
    faults: FAULT_CATALOG.map((f) => ({
      faultId: f.faultId,
      category: f.category,
      variant: f.variant,
      title: f.title,
      affectedEndpoint: f.affectedEndpoint,
    })),
  });
});

// Inject a specific fault or random fault
router.post('/faults/inject', async (req: Request, res: Response) => {
  try {
    const db = getShopDb();
    let faultId: string | undefined = req.body?.faultId;
    if (!faultId) {
      const randomIdx = Math.floor(Math.random() * FAULT_CATALOG.length);
      faultId = FAULT_CATALOG[randomIdx].faultId;
    }
    const injected = await injectFault(db, faultId);
    res.json({
      ok: true,
      injected: {
        faultId: injected.faultId,
        category: injected.category,
        variant: injected.variant,
        title: injected.title,
        affectedEndpoint: injected.affectedEndpoint,
      },
      activeFaults: Array.from(runtimeState.activeFaults),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to inject fault' });
  }
});

// Reset one or all faults
router.post('/faults/reset', async (req: Request, res: Response) => {
  try {
    const db = getShopDb();
    const faultId: string | undefined = req.body?.faultId;
    if (faultId) {
      await resetFault(db, faultId);
    } else {
      await resetAllFaults(db);
    }
    res.json({ ok: true, activeFaults: Array.from(runtimeState.activeFaults) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to reset fault' });
  }
});

// Allowlist-only remediation endpoint called by the War Room Executor
router.post('/remediate', async (req: Request, res: Response) => {
  const parsed = AllowlistActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Remediation rejected: action is not on the fixed allowlist',
      details: parsed.error.flatten(),
    });
    return;
  }

  try {
    const db = getShopDb();
    const result = await applyAllowlistRemediation(db, parsed.data);
    const snapshot = await flushMetricSnapshot();
    res.json({
      ok: true,
      result,
      activeFaults: Array.from(runtimeState.activeFaults),
      snapshot,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Remediation failed' });
  }
});

router.get('/health', (_req: Request, res: Response) => {
  const snapshot = getLatestMetricSnapshot();
  res.json({
    service: 'demo-shop',
    activeFaultCount: runtimeState.activeFaults.size,
    status: snapshot.status,
    snapshot,
  });
});

router.get('/metrics', async (_req: Request, res: Response) => {
  const db = getShopDb();
  const recent = await db
    .collection('telemetry_metrics')
    .find({})
    .sort({ timestamp: -1 })
    .limit(30)
    .toArray();
  res.json({ metrics: recent.reverse() });
});

export default router;
