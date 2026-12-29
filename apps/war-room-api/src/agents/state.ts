import { Annotation } from '@langchain/langgraph';
import { FaultCategory, ProposedFix, TimelineEvent } from '@war-room/shared';
import { RagHit } from '../rag/vectorSearch.js';

export const WarRoomState = Annotation.Root({
  incidentId: Annotation<string>,
  threadId: Annotation<string>,
  triageSeverity: Annotation<'low' | 'medium' | 'high' | 'critical'>,
  affectedEndpoints: Annotation<string[]>,
  logFindings: Annotation<string>,
  logEvidence: Annotation<string[]>,
  metricsFindings: Annotation<string>,
  metricsEvidence: Annotation<string[]>,
  ragHits: Annotation<RagHit[]>,
  rootCauseCategory: Annotation<FaultCategory | undefined>,
  rootCauseSummary: Annotation<string>,
  confidence: Annotation<number>,
  investigationLoops: Annotation<number>,
  proposedFix: Annotation<ProposedFix | undefined>,
  approvalDecision: Annotation<'approved' | 'rejected' | undefined>,
  executionResult: Annotation<string>,
  verificationPassed: Annotation<boolean>,
  postmortemMarkdown: Annotation<string>,
  timeline: Annotation<TimelineEvent[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
  tokenUsage: Annotation<{
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  }>({
    reducer: (prev, next) => ({
      promptTokens: prev.promptTokens + next.promptTokens,
      completionTokens: prev.completionTokens + next.completionTokens,
      totalTokens: prev.totalTokens + next.totalTokens,
      estimatedCostUsd: Math.round((prev.estimatedCostUsd + next.estimatedCostUsd) * 1_000_000) / 1_000_000,
    }),
    default: () => ({
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
    }),
  }),
});

export type WarRoomGraphState = typeof WarRoomState.State;
