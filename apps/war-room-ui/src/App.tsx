import React, { useEffect, useState } from 'react';
import { FaultSummary, IncidentRecord, MetricSnapshot, TimelineEvent } from '@war-room/shared';
import {
  breakShop,
  createWarRoomSocket,
  fetchFaultCatalog,
  fetchShopMetrics,
  resetShop,
  sendApprovalDecision,
  startInvestigation,
} from './api';
import { AgentGraph } from './components/AgentGraph';
import { HealthCharts } from './components/HealthCharts';
import { ApprovalPanel } from './components/ApprovalPanel';
import { Timeline } from './components/Timeline';
import { IncidentsPage } from './pages/IncidentsPage';
import { EvalDashboardPage } from './pages/EvalDashboardPage';
import { BarChart3, Flame, History, Play, RotateCcw, ShieldCheck } from 'lucide-react';

type Tab = 'war-room' | 'incidents' | 'eval';

export function App() {
  const [tab, setTab] = useState<Tab>('war-room');
  const [faults, setFaults] = useState<FaultSummary[]>([]);
  const [selectedFaultId, setSelectedFaultId] = useState<string>('');
  const [activeFaultBanner, setActiveFaultBanner] = useState<string | null>(null);

  const [metrics, setMetrics] = useState<MetricSnapshot[]>([]);
  const [shopStatus, setShopStatus] = useState<string>('healthy');

  const [incident, setIncident] = useState<IncidentRecord | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [activeNode, setActiveNode] = useState<string | null>(null);
  const [completedNodes, setCompletedNodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetchFaultCatalog()
      .then((d) => setFaults(d.faults))
      .catch(() => undefined);

    void fetchShopMetrics()
      .then((d) => {
        setMetrics(d.metrics);
        setShopStatus(d.health.status);
      })
      .catch(() => undefined);

    const socket = createWarRoomSocket();

    socket.on('metrics:update', (payload: { health: { status: string; activeFaultCount: number }; metrics: MetricSnapshot[] }) => {
      setMetrics(payload.metrics);
      setShopStatus(payload.health.status);
      if (payload.health.activeFaultCount === 0) {
        setActiveFaultBanner(null);
      }
    });

    socket.on('graph:node_active', (payload: { node: string }) => {
      setActiveNode((prev) => {
        if (prev && prev !== payload.node && prev !== 'done') {
          setCompletedNodes((done) => (done.includes(prev) ? done : [...done, prev]));
        }
        return payload.node === 'done' ? null : payload.node;
      });
      if (payload.node === 'done') {
        setCompletedNodes((done) => (done.includes('verifier') ? done : [...done, 'verifier']));
      }
    });

    socket.on('incident:timeline', (payload: { event: TimelineEvent }) => {
      setTimeline((prev) => [...prev, payload.event]);
    });

    socket.on('incident:approval_required', (updated: IncidentRecord) => {
      setIncident(updated);
    });

    socket.on('incident:updated', (updated: IncidentRecord) => {
      setIncident(updated);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const handleBreakAndInvestigate = async () => {
    setBusy(true);
    try {
      setCompletedNodes([]);
      setTimeline([]);
      setActiveNode('triage');

      const res = await breakShop(selectedFaultId || undefined);
      setActiveFaultBanner(`${res.injected.faultId} — ${res.injected.title}`);
      const m = await fetchShopMetrics();
      setMetrics(m.metrics);
      setShopStatus(m.health.status);

      const started = await startInvestigation(res.injected.faultId);
      setIncident(started);
    } finally {
      setBusy(false);
    }
  };

  const handleInvestigateOnly = async () => {
    setBusy(true);
    try {
      setCompletedNodes([]);
      setTimeline([]);
      setActiveNode('triage');
      const started = await startInvestigation();
      setIncident(started);
    } finally {
      setBusy(false);
    }
  };

  const handleResetShop = async () => {
    await resetShop();
    setActiveFaultBanner(null);
    const m = await fetchShopMetrics();
    setMetrics(m.metrics);
    setShopStatus(m.health.status);
  };

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (!incident) return;
    setBusy(true);
    try {
      await sendApprovalDecision(incident.threadId, decision);
    } finally {
      setBusy(false);
    }
  };

  const statusBadge =
    shopStatus === 'critical'
      ? 'bg-red-500/20 text-red-300 border-red-500/50'
      : shopStatus === 'degraded'
        ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-wide uppercase text-slate-100">
                Incident War Room
              </h1>
              <p className="text-[11px] text-slate-400">
                Autonomous LangGraph SRE · MongoDB Atlas Vector RAG · Human-in-the-Loop
              </p>
            </div>
            <span className={`ml-2 text-[11px] font-mono uppercase px-2.5 py-0.5 rounded-full border ${statusBadge}`}>
              Shop: {shopStatus}
            </span>
          </div>

          <nav className="flex items-center gap-1.5 bg-slate-900 p-1 rounded-lg border border-slate-800">
            {[
              { id: 'war-room', label: 'War Room', icon: Flame },
              { id: 'incidents', label: 'Incidents', icon: History },
              { id: 'eval', label: 'Eval Dashboard', icon: BarChart3 },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id as Tab)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                    active ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-4 space-y-4">
        {tab === 'war-room' && (
          <>
            {/* Mission Control Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedFaultId}
                  onChange={(e) => setSelectedFaultId(e.target.value)}
                  className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200 max-w-xs"
                >
                  <option value="">Random Fault (30 available)</option>
                  {faults.map((f) => (
                    <option key={f.faultId} value={f.faultId}>
                      [{f.category}] {f.title}
                    </option>
                  ))}
                </select>

                <button
                  disabled={busy}
                  onClick={() => void handleBreakAndInvestigate()}
                  className="flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-red-600/20 transition cursor-pointer"
                >
                  <Flame className="w-4 h-4" />
                  Break Something
                </button>

                <button
                  disabled={busy}
                  onClick={() => void handleInvestigateOnly()}
                  className="flex items-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white transition cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Investigate Current State
                </button>

                <button
                  onClick={() => void handleResetShop()}
                  className="flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-medium text-slate-200 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Shop
                </button>
              </div>

              {activeFaultBanner && (
                <div className="text-xs font-mono text-red-300 bg-red-950/50 border border-red-500/40 px-3 py-1.5 rounded-lg">
                  Active Fault: {activeFaultBanner}
                </div>
              )}
            </div>

            {/* Live LangGraph */}
            <AgentGraph activeNode={activeNode} completedNodes={completedNodes} />

            {/* Service Health Charts */}
            <HealthCharts metrics={metrics} status={shopStatus} />

            {/* Approval Panel + Streaming Timeline */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5">
                <ApprovalPanel incident={incident} submitting={busy} onDecision={handleDecision} />
              </div>
              <div className="lg:col-span-7">
                <Timeline events={timeline} />
              </div>
            </div>
          </>
        )}

        {tab === 'incidents' && <IncidentsPage />}
        {tab === 'eval' && <EvalDashboardPage />}
      </main>
    </div>
  );
}

export default App;
