import React from 'react';
import { TimelineEvent } from '@war-room/shared';
import { Activity, CheckCircle, AlertCircle, Info } from 'lucide-react';

interface TimelineProps {
  events: TimelineEvent[];
}

export const Timeline: React.FC<TimelineProps> = ({ events }) => {
  if (events.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-xs text-slate-500">
        No investigation events yet. Click <span className="text-red-400 font-semibold">Break Something</span> to inject a fault and launch the AI War Room.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3 max-h-[420px] overflow-y-auto">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
        <Activity className="w-4 h-4 text-cyan-400" />
        Streaming Investigation Timeline
      </div>
      <div className="space-y-2.5">
        {events.map((ev) => {
          const Icon =
            ev.status === 'success'
              ? CheckCircle
              : ev.status === 'error' || ev.status === 'warning'
                ? AlertCircle
                : Info;
          const iconColor =
            ev.status === 'success'
              ? 'text-emerald-400'
              : ev.status === 'error'
                ? 'text-red-400'
                : ev.status === 'warning'
                  ? 'text-amber-400'
                  : 'text-cyan-400';

          return (
            <div key={ev.id} className="rounded-lg border border-slate-800/90 bg-slate-950/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
                  <span className="text-xs font-semibold text-slate-100">{ev.title}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                    {ev.node}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-slate-500">
                  {new Date(ev.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{ev.summary}</p>
              {ev.evidence && ev.evidence.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ev.evidence.map((item, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] font-mono bg-slate-900 border border-slate-800 text-cyan-200/90 px-2 py-0.5 rounded"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
