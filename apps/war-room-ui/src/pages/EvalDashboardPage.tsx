import React, { useEffect, useState } from 'react';
import { EvalRunSummary } from '@war-room/shared';
import { fetchLatestEval } from '../api';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, RefreshCw } from 'lucide-react';

export const EvalDashboardPage: React.FC = () => {
  const [evalRun, setEvalRun] = useState<EvalRunSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchLatestEval();
      setEvalRun(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading) {
    return <div className="text-xs text-slate-400 py-12 text-center">Loading evaluation results from MongoDB...</div>;
  }

  if (!evalRun) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center space-y-2">
        <BarChart3 className="w-8 h-8 text-slate-600 mx-auto" />
        <h2 className="text-sm font-semibold text-slate-200">No Evaluation Runs Yet</h2>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Run <code className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">npm run eval</code> in the project root to benchmark all 30 faults across both the Multi-Agent Graph and Single-Agent Baseline. Results are stored in MongoDB and displayed here automatically.
        </p>
      </div>
    );
  }

  const comparisonData = [
    {
      metric: 'Root-Cause Accuracy (%)',
      MultiAgent: Math.round(evalRun.multiAgent.rootCauseAccuracy * 1000) / 10,
      SingleAgent: Math.round(evalRun.singleAgent.rootCauseAccuracy * 1000) / 10,
    },
    {
      metric: 'Fix Success Rate (%)',
      MultiAgent: Math.round(evalRun.multiAgent.fixSuccessRate * 1000) / 10,
      SingleAgent: Math.round(evalRun.singleAgent.fixSuccessRate * 1000) / 10,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            30-Fault Benchmark — Multi-Agent vs. Single-Agent Baseline
          </h2>
          <p className="text-xs text-slate-400 font-mono">
            Run {evalRun.runId} · Model: {evalRun.model} · Completed: {new Date(evalRun.completedAt).toLocaleString()}
          </p>
        </div>
        <button
          onClick={() => void load()}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          { title: 'Multi-Agent LangGraph', data: evalRun.multiAgent, accent: 'border-cyan-500/40' },
          { title: 'Single-Agent Baseline', data: evalRun.singleAgent, accent: 'border-slate-700' },
        ].map((card) => (
          <div key={card.title} className={`rounded-xl border ${card.accent} bg-slate-900/70 p-4 space-y-2`}>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">{card.title}</h3>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg bg-slate-950/70 p-2.5">
                <div className="text-slate-400">Root-Cause Acc</div>
                <div className="text-lg font-mono font-bold text-cyan-300">
                  {(card.data.rootCauseAccuracy * 100).toFixed(1)}%
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/70 p-2.5">
                <div className="text-slate-400">Fix Success</div>
                <div className="text-lg font-mono font-bold text-emerald-300">
                  {(card.data.fixSuccessRate * 100).toFixed(1)}%
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/70 p-2.5">
                <div className="text-slate-400">Median Diag</div>
                <div className="text-lg font-mono font-bold text-slate-100">
                  {(card.data.medianDiagnosisTimeMs / 1000).toFixed(2)}s
                </div>
              </div>
            </div>
            <div className="text-[11px] font-mono text-slate-400 pt-1">
              Avg Tokens: {Math.round(card.data.avgTokensPerIncident)} · Avg Cost: $
              {card.data.avgCostPerIncidentUsd.toFixed(6)} / incident
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={comparisonData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="metric" tick={{ fontSize: 12, fill: '#cbd5e1' }} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} />
            <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
            <Legend />
            <Bar dataKey="MultiAgent" name="Multi-Agent LangGraph" fill="#22d3ee" radius={[6, 6, 0, 0]} />
            <Bar dataKey="SingleAgent" name="Single-Agent Baseline" fill="#64748b" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 overflow-x-auto">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
          Per-Fault Results ({evalRun.results.length} runs)
        </h3>
        <table className="w-full text-left text-xs">
          <thead className="text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-2 pr-3">Fault ID</th>
              <th className="py-2 pr-3">Mode</th>
              <th className="py-2 pr-3">Predicted</th>
              <th className="py-2 pr-3">Root Cause</th>
              <th className="py-2 pr-3">Fix</th>
              <th className="py-2 pr-3">Time</th>
              <th className="py-2">Tokens</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 font-mono">
            {evalRun.results.map((r, i) => (
              <tr key={`${r.faultId}-${r.mode}-${i}`} className="hover:bg-slate-800/40">
                <td className="py-1.5 pr-3 text-slate-200">{r.faultId}</td>
                <td className="py-1.5 pr-3 text-slate-400">{r.mode}</td>
                <td className="py-1.5 pr-3 text-cyan-300">{r.predictedCategory}</td>
                <td className={`py-1.5 pr-3 ${r.rootCauseCorrect ? 'text-emerald-400' : 'text-red-400'}`}>
                  {r.rootCauseCorrect ? 'PASS' : 'FAIL'}
                </td>
                <td className={`py-1.5 pr-3 ${r.fixSucceeded ? 'text-emerald-400' : 'text-red-400'}`}>
                  {r.fixSucceeded ? 'PASS' : 'FAIL'}
                </td>
                <td className="py-1.5 pr-3 text-slate-300">{(r.diagnosisTimeMs / 1000).toFixed(2)}s</td>
                <td className="py-1.5 text-slate-300">{r.totalTokens}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
