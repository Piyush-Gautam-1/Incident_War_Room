import React from 'react';
import { IncidentRecord } from '@war-room/shared';
import { AlertTriangle, CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';

interface ApprovalPanelProps {
  incident: IncidentRecord | null;
  submitting: boolean;
  onDecision: (decision: 'approved' | 'rejected') => void;
}

export const ApprovalPanel: React.FC<ApprovalPanelProps> = ({
  incident,
  submitting,
  onDecision,
}) => {
  const awaiting = incident?.status === 'awaiting_approval' && incident.proposedFix;

  if (!incident || !incident.proposedFix) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col justify-center items-center text-center min-h-[220px]">
        <ShieldAlert className="w-8 h-8 text-slate-600 mb-2" />
        <div className="text-sm font-medium text-slate-300">Human-in-the-Loop Gate</div>
        <p className="text-xs text-slate-500 mt-1 max-w-xs">
          When an incident is investigated, the proposed allowlisted remediation and its risk profile will appear here for approval.
        </p>
      </div>
    );
  }

  const { action, riskLevel, expectedImpact, rollbackNote } = incident.proposedFix;
  const riskColors: Record<string, string> = {
    low: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    medium: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    high: 'bg-red-500/15 text-red-300 border-red-500/40',
  };

  return (
    <div
      className={`rounded-xl border p-4 space-y-3 transition-all ${
        awaiting
          ? 'border-amber-400/70 bg-amber-950/20 shadow-lg shadow-amber-500/10'
          : 'border-slate-800 bg-slate-900/70'
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertTriangle className={`w-4 h-4 ${awaiting ? 'text-amber-400 animate-pulse' : 'text-slate-400'}`} />
          <h3 className="text-sm font-semibold text-slate-100">
            {awaiting ? 'Approval Required' : `Action ${incident.approvalDecision ?? incident.status}`}
          </h3>
        </div>
        <span className={`text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full border ${riskColors[riskLevel]}`}>
          {riskLevel} risk
        </span>
      </div>

      <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-3 space-y-1.5 text-xs">
        <div className="flex justify-between">
          <span className="text-slate-400">Root Cause</span>
          <span className="font-mono text-cyan-300">
            {incident.rootCauseCategory} ({Math.round((incident.confidence ?? 0) * 100)}%)
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Allowlist Action</span>
          <span className="font-mono text-emerald-300">
            {action.actionType}({action.target})
          </span>
        </div>
        <div className="pt-1 text-slate-300">{action.reason}</div>
        <div className="text-slate-400">
          <span className="text-slate-500">Impact:</span> {expectedImpact}
        </div>
        <div className="text-slate-400">
          <span className="text-slate-500">Rollback:</span> {rollbackNote}
        </div>
      </div>

      {awaiting && (
        <div className="flex gap-2 pt-1">
          <button
            disabled={submitting}
            onClick={() => onDecision('approved')}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white transition cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            Approve & Execute
          </button>
          <button
            disabled={submitting}
            onClick={() => onDecision('rejected')}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-red-600/80 hover:bg-red-500 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white transition cursor-pointer"
          >
            <XCircle className="w-4 h-4" />
            Reject
          </button>
        </div>
      )}
    </div>
  );
};
