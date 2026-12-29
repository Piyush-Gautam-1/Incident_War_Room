import React, { useEffect, useState } from 'react';
import { IncidentRecord } from '@war-room/shared';
import { fetchIncidents } from '../api';
import { FileText, RefreshCw } from 'lucide-react';

export const IncidentsPage: React.FC = () => {
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [selected, setSelected] = useState<IncidentRecord | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchIncidents();
      setIncidents(list);
      if (list.length > 0 && !selected) {
        setSelected(list[0]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">Incident History ({incidents.length})</h2>
          <button
            onClick={() => void load()}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="space-y-2 max-h-[540px] overflow-y-auto">
          {incidents.length === 0 && (
            <p className="text-xs text-slate-500 py-6 text-center">No incidents recorded yet.</p>
          )}
          {incidents.map((inc) => {
            const isSel = selected?.incidentId === inc.incidentId;
            const badgeColor =
              inc.status === 'resolved'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : inc.status === 'awaiting_approval'
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  : inc.status === 'failed' || inc.status === 'rejected'
                    ? 'bg-red-500/15 text-red-300 border-red-500/40'
                    : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40';

            return (
              <button
                key={inc.incidentId}
                onClick={() => setSelected(inc)}
                className={`w-full text-left rounded-lg border p-3 transition cursor-pointer ${
                  isSel
                    ? 'border-cyan-500/60 bg-slate-800/80'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-slate-200">{inc.incidentId}</span>
                  <span className={`text-[10px] uppercase px-2 py-0.5 rounded-full border ${badgeColor}`}>
                    {inc.status}
                  </span>
                </div>
                <div className="text-xs text-slate-400 mt-1 truncate">
                  {inc.rootCauseSummary || inc.activeFaultHint || 'Investigation in progress'}
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1.5 font-mono">
                  <span>{inc.rootCauseCategory ?? 'pending'}</span>
                  <span>
                    {inc.tokenUsage?.totalTokens ?? 0} tok · ${inc.tokenUsage?.estimatedCostUsd?.toFixed(5) ?? '0'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        {selected ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Auto-Written Postmortem — {selected.incidentId}
                </h3>
              </div>
              <span className="text-xs font-mono text-slate-400">
                {new Date(selected.createdAt).toLocaleString()}
              </span>
            </div>

            {selected.postmortemMarkdown ? (
              <pre className="whitespace-pre-wrap font-mono text-xs text-slate-200 bg-slate-950/80 border border-slate-800 rounded-lg p-4 leading-relaxed overflow-x-auto">
                {selected.postmortemMarkdown}
              </pre>
            ) : (
              <div className="text-xs text-slate-400 py-8 text-center">
                Postmortem will be generated once the incident is approved, executed, and verified.
              </div>
            )}
          </div>
        ) : (
          <div className="text-xs text-slate-500 py-12 text-center">
            Select an incident on the left to inspect its postmortem.
          </div>
        )}
      </div>
    </div>
  );
};
