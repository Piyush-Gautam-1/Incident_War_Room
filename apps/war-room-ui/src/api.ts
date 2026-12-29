import { FaultSummary, IncidentRecord, MetricSnapshot, EvalRunSummary } from '@war-room/shared';
import { io, Socket } from 'socket.io-client';

const API_BASE = import.meta.env.VITE_WAR_ROOM_API_URL || '';

export function createWarRoomSocket(): Socket {
  return io(API_BASE || undefined, {
    transports: ['websocket', 'polling'],
  });
}

export async function fetchFaultCatalog(): Promise<{
  totalFaults: number;
  activeFaults: string[];
  faults: FaultSummary[];
}> {
  const res = await fetch(`${API_BASE}/api/shop/faults`);
  if (!res.ok) throw new Error('Failed to load fault catalog');
  return res.json();
}

export async function breakShop(faultId?: string): Promise<{
  ok: boolean;
  injected: FaultSummary;
  activeFaults: string[];
}> {
  const res = await fetch(`${API_BASE}/api/shop/break`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(faultId ? { faultId } : {}),
  });
  if (!res.ok) throw new Error('Failed to inject fault');
  return res.json();
}

export async function resetShop(): Promise<void> {
  await fetch(`${API_BASE}/api/shop/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
}

export async function fetchShopMetrics(): Promise<{
  health: { status: string; activeFaultCount: number; snapshot: MetricSnapshot };
  metrics: MetricSnapshot[];
}> {
  const res = await fetch(`${API_BASE}/api/shop/metrics`);
  if (!res.ok) throw new Error('Failed to fetch shop metrics');
  return res.json();
}

export async function startInvestigation(activeFaultHint?: string): Promise<IncidentRecord> {
  const res = await fetch(`${API_BASE}/api/incidents/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ activeFaultHint }),
  });
  if (!res.ok) throw new Error('Failed to start investigation');
  return res.json();
}

export async function sendApprovalDecision(
  threadId: string,
  decision: 'approved' | 'rejected'
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/incidents/${threadId}/decision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision }),
  });
  if (!res.ok) throw new Error('Failed to submit approval decision');
}

export async function fetchIncidents(): Promise<IncidentRecord[]> {
  const res = await fetch(`${API_BASE}/api/incidents`);
  if (!res.ok) throw new Error('Failed to fetch incidents');
  const data = (await res.json()) as { incidents: IncidentRecord[] };
  return data.incidents;
}

export async function fetchLatestEval(): Promise<EvalRunSummary | null> {
  const res = await fetch(`${API_BASE}/api/eval/latest`);
  if (!res.ok) throw new Error('Failed to fetch eval results');
  const data = (await res.json()) as { evalRun: EvalRunSummary | null };
  return data.evalRun;
}
