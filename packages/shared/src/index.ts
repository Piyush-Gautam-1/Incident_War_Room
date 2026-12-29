import { z } from 'zod';

export const FAULT_CATEGORIES = [
  'bad_config',
  'missing_index',
  'slow_dependency',
  'memory_leak',
  'expired_token',
  'broken_deployment',
  'pool_exhaustion',
  'cache_issue',
  'circuit_breaker',
  'payload_validation',
] as const;

export type FaultCategory = (typeof FAULT_CATEGORIES)[number];

export interface FaultSummary {
  faultId: string;
  category: FaultCategory;
  variant: 1 | 2 | 3;
  title: string;
  affectedEndpoint: string;
}

export interface LogEntry {
  timestamp: Date;
  service: string;
  level: 'info' | 'warn' | 'error';
  endpoint: string;
  method: string;
  statusCode: number;
  latencyMs: number;
  message: string;
  errorCode?: string;
  meta?: Record<string, unknown>;
}

export interface MetricSnapshot {
  timestamp: Date;
  service: string;
  windowSeconds: number;
  requestCount: number;
  errorCount: number;
  errorRate: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  avgLatencyMs: number;
  memoryRssMb: number;
  heapUsedMb: number;
  dbQueryAvgMs: number;
  status: 'healthy' | 'degraded' | 'critical';
}

/**
 * Fixed allowlist of remediation actions.
 * The executor validates every proposed action against this strict Zod schema.
 * Arbitrary shell commands, eval, or unlisted actions are rejected.
 */
export const AllowlistActionSchema = z.discriminatedUnion('actionType', [
  z.object({
    actionType: z.literal('restore_config'),
    target: z.enum(['taxRate', 'paymentGatewayUrl', 'dbTimeoutMs']),
    reason: z.string().min(5).max(300),
  }),
  z.object({
    actionType: z.literal('ensure_db_index'),
    target: z.enum(['shop_products.category_price', 'shop_orders.user_created', 'shop_carts.session']),
    reason: z.string().min(5).max(300),
  }),
  z.object({
    actionType: z.literal('reset_dependency_latency'),
    target: z.enum(['payment', 'inventory', 'shipping']),
    reason: z.string().min(5).max(300),
  }),
  z.object({
    actionType: z.literal('clear_memory_leak'),
    target: z.enum(['catalog', 'cart', 'checkout']),
    reason: z.string().min(5).max(300),
  }),
  z.object({
    actionType: z.literal('rotate_service_token'),
    target: z.enum(['payment_api', 'webhook_signer', 'inventory_internal']),
    reason: z.string().min(5).max(300),
  }),
  z.object({
    actionType: z.literal('rollback_feature_flag'),
    target: z.enum(['checkoutV2', 'pricingV2', 'cartV2']),
    reason: z.string().min(5).max(300),
  }),
  z.object({
    actionType: z.literal('restore_connection_pool'),
    target: z.enum(['db_pool', 'payment_http_pool', 'checkout_workers']),
    reason: z.string().min(5).max(300),
  }),
  z.object({
    actionType: z.literal('flush_and_reset_cache'),
    target: z.enum(['product_catalog', 'price_cache', 'cart_cache']),
    reason: z.string().min(5).max(300),
  }),
  z.object({
    actionType: z.literal('reset_circuit_breaker'),
    target: z.enum(['payment_breaker', 'inventory_retry_policy', 'checkout_breaker']),
    reason: z.string().min(5).max(300),
  }),
  z.object({
    actionType: z.literal('restore_validation_policy'),
    target: z.enum(['checkout_schema', 'body_size_limit', 'currency_policy']),
    reason: z.string().min(5).max(300),
  }),
]);

export type AllowlistAction = z.infer<typeof AllowlistActionSchema>;

export interface ProposedFix {
  action: AllowlistAction;
  riskLevel: 'low' | 'medium' | 'high';
  expectedImpact: string;
  rollbackNote: string;
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  node: string;
  title: string;
  summary: string;
  evidence?: string[];
  status: 'info' | 'warning' | 'success' | 'error';
}

export interface IncidentRecord {
  incidentId: string;
  threadId: string;
  createdAt: string;
  resolvedAt?: string;
  status: 'investigating' | 'awaiting_approval' | 'executing' | 'verifying' | 'resolved' | 'rejected' | 'failed';
  activeFaultHint?: string; // Never exposed to agents; used only for UI/eval display after resolution
  triageSeverity?: 'low' | 'medium' | 'high' | 'critical';
  rootCauseCategory?: FaultCategory;
  rootCauseSummary?: string;
  confidence?: number;
  proposedFix?: ProposedFix;
  approvalDecision?: 'approved' | 'rejected';
  executionResult?: string;
  verificationPassed?: boolean;
  postmortemMarkdown?: string;
  timeline: TimelineEvent[];
  tokenUsage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
}

export interface FaultEvalResult {
  faultId: string;
  category: FaultCategory;
  mode: 'multi_agent' | 'single_agent';
  predictedCategory: string;
  rootCauseCorrect: boolean;
  fixSucceeded: boolean;
  diagnosisTimeMs: number;
  totalTokens: number;
  estimatedCostUsd: number;
  error?: string;
}

export interface EvalRunSummary {
  runId: string;
  startedAt: string;
  completedAt: string;
  model: string;
  multiAgent: {
    totalFaults: number;
    rootCauseAccuracy: number;
    fixSuccessRate: number;
    medianDiagnosisTimeMs: number;
    avgTokensPerIncident: number;
    avgCostPerIncidentUsd: number;
  };
  singleAgent: {
    totalFaults: number;
    rootCauseAccuracy: number;
    fixSuccessRate: number;
    medianDiagnosisTimeMs: number;
    avgTokensPerIncident: number;
    avgCostPerIncidentUsd: number;
  };
  results: FaultEvalResult[];
}
