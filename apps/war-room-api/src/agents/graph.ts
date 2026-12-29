import { END, START, StateGraph } from '@langchain/langgraph';
import { MongoDBSaver } from '@langchain/langgraph-checkpoint-mongodb';
import { getWarRoomClient } from '../db.js';
import {
  executorNode,
  fixProposerNode,
  humanApprovalNode,
  logInvestigatorNode,
  metricsInvestigatorNode,
  rootCauseJudgeNode,
  runbookRetrieverNode,
  triageNode,
  verifierNode,
} from './nodes.js';
import { WarRoomGraphState, WarRoomState } from './state.js';

function routeAfterJudge(state: WarRoomGraphState): 'log_investigator' | 'fix_proposer' {
  if ((state.confidence ?? 0) < 0.72 && (state.investigationLoops ?? 0) < 2) {
    return 'log_investigator';
  }
  return 'fix_proposer';
}

function routeAfterApproval(state: WarRoomGraphState): 'executor' | typeof END {
  return state.approvalDecision === 'approved' ? 'executor' : END;
}

let compiledGraph: ReturnType<typeof buildGraph> | null = null;

function buildGraph() {
  const client = getWarRoomClient();
  const checkpointer = new MongoDBSaver({ client });

  const workflow = new StateGraph(WarRoomState)
    .addNode('triage', triageNode)
    .addNode('log_investigator', logInvestigatorNode)
    .addNode('metrics_investigator', metricsInvestigatorNode)
    .addNode('runbook_retriever', runbookRetrieverNode)
    .addNode('root_cause_judge', rootCauseJudgeNode)
    .addNode('fix_proposer', fixProposerNode)
    .addNode('human_approval', humanApprovalNode)
    .addNode('executor', executorNode)
    .addNode('verifier', verifierNode)
    .addEdge(START, 'triage')
    .addEdge('triage', 'log_investigator')
    .addEdge('log_investigator', 'metrics_investigator')
    .addEdge('metrics_investigator', 'runbook_retriever')
    .addEdge('runbook_retriever', 'root_cause_judge')
    .addConditionalEdges('root_cause_judge', routeAfterJudge, {
      log_investigator: 'log_investigator',
      fix_proposer: 'fix_proposer',
    })
    .addEdge('fix_proposer', 'human_approval')
    .addConditionalEdges('human_approval', routeAfterApproval, {
      executor: 'executor',
      [END]: END,
    })
    .addEdge('executor', 'verifier')
    .addEdge('verifier', END);

  return workflow.compile({ checkpointer: checkpointer as never });
}

export function getWarRoomGraph() {
  if (!compiledGraph) {
    compiledGraph = buildGraph();
  }
  return compiledGraph;
}
