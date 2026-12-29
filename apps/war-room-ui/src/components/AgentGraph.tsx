import React, { useMemo } from 'react';
import { Background, Edge, Node, Position, ReactFlow } from '@xyflow/react';

interface AgentGraphProps {
  activeNode: string | null;
  completedNodes: string[];
}

const NODE_META: Array<{ id: string; label: string; sub: string; x: number; y: number }> = [
  { id: 'triage', label: '1. Triage', sub: 'Severity & scope', x: 20, y: 110 },
  { id: 'log_investigator', label: '2. Log Agent', sub: 'Sanitized logs', x: 200, y: 40 },
  { id: 'metrics_investigator', label: '3. Metrics Agent', sub: 'Latency & errors', x: 200, y: 185 },
  { id: 'runbook_retriever', label: '4. Runbook RAG', sub: 'Atlas Vector Search', x: 390, y: 110 },
  { id: 'root_cause_judge', label: '5. Root-Cause Judge', sub: 'Confidence check', x: 580, y: 110 },
  { id: 'fix_proposer', label: '6. Fix Proposer', sub: 'Allowlist schema', x: 775, y: 110 },
  { id: 'human_approval', label: '7. Human Gate', sub: 'LangGraph interrupt', x: 965, y: 110 },
  { id: 'executor', label: '8. Executor', sub: 'Allowlist only', x: 1155, y: 45 },
  { id: 'verifier', label: '9. Verifier', sub: 'Health + postmortem', x: 1155, y: 180 },
];

export const AgentGraph: React.FC<AgentGraphProps> = ({ activeNode, completedNodes }) => {
  const nodes: Node[] = useMemo(
    () =>
      NODE_META.map((m) => {
        const isActive = activeNode === m.id;
        const isDone = completedNodes.includes(m.id) && !isActive;

        let border = '1px solid #334155';
        let bg = '#0f172a';
        let color = '#e2e8f0';

        if (isActive) {
          border = m.id === 'human_approval' ? '2px solid #f59e0b' : '2px solid #22d3ee';
          bg = m.id === 'human_approval' ? '#451a03' : '#083344';
          color = '#ffffff';
        } else if (isDone) {
          border = '1px solid #10b981';
          bg = '#022c22';
          color = '#a7f3d0';
        }

        return {
          id: m.id,
          position: { x: m.x, y: m.y },
          sourcePosition: Position.Right,
          targetPosition: Position.Left,
          className: isActive ? 'node-glow-active rounded-xl' : 'rounded-xl',
          style: {
            background: bg,
            border,
            color,
            width: 155,
            padding: '8px 10px',
            borderRadius: '12px',
            fontSize: '12px',
          },
          data: {
            label: (
              <div className="text-left">
                <div className="font-semibold tracking-tight">{m.label}</div>
                <div className="text-[10px] opacity-75">{m.sub}</div>
              </div>
            ),
          },
        };
      }),
    [activeNode, completedNodes]
  );

  const edges: Edge[] = useMemo(
    () => [
      { id: 'e1', source: 'triage', target: 'log_investigator', animated: activeNode === 'log_investigator' },
      { id: 'e2', source: 'log_investigator', target: 'metrics_investigator', animated: activeNode === 'metrics_investigator' },
      { id: 'e3', source: 'metrics_investigator', target: 'runbook_retriever', animated: activeNode === 'runbook_retriever' },
      { id: 'e4', source: 'runbook_retriever', target: 'root_cause_judge', animated: activeNode === 'root_cause_judge' },
      {
        id: 'e-loop',
        source: 'root_cause_judge',
        target: 'log_investigator',
        label: 'weak evidence',
        style: { stroke: '#f59e0b', strokeDasharray: '4 4' },
        labelStyle: { fill: '#fbbf24', fontSize: 10 },
      },
      { id: 'e5', source: 'root_cause_judge', target: 'fix_proposer', animated: activeNode === 'fix_proposer' },
      { id: 'e6', source: 'fix_proposer', target: 'human_approval', animated: activeNode === 'human_approval' },
      { id: 'e7', source: 'human_approval', target: 'executor', animated: activeNode === 'executor' },
      { id: 'e8', source: 'executor', target: 'verifier', animated: activeNode === 'verifier' },
    ],
    [activeNode]
  );

  return (
    <div className="h-[290px] w-full rounded-xl border border-slate-800 bg-slate-950/90 overflow-hidden">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnDrag
        zoomOnScroll={false}
      >
        <Background color="#1e293b" gap={20} />
      </ReactFlow>
    </div>
  );
};
