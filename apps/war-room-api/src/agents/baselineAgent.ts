import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import {
  AllowlistActionSchema,
  FAULT_CATEGORIES,
  FaultCategory,
  LogEntry,
  MetricSnapshot,
} from '@war-room/shared';
import { getWarRoomDb } from '../db.js';
import { invokeGeminiRateLimited } from '../llm/geminiClient.js';
import { formatUntrustedLogs } from '../safety/logSanitizer.js';
import { extractJsonObject } from './jsonHelper.js';

export interface SingleAgentResult {
  predictedCategory: FaultCategory;
  fixSucceeded: boolean;
  diagnosisTimeMs: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

/**
 * Single-agent baseline for evaluation comparison against the multi-agent LangGraph.
 * Does a single LLM pass over raw logs + latest metric snapshot without RAG or iterative verification.
 */
export async function runSingleAgentBaseline(shopBaseUrl: string): Promise<SingleAgentResult> {
  const start = Date.now();
  const db = getWarRoomDb();

  const logs = await db
    .collection<LogEntry>('telemetry_logs')
    .find({})
    .sort({ timestamp: -1 })
    .limit(15)
    .toArray();

  const metric = await db
    .collection<MetricSnapshot>('telemetry_metrics')
    .findOne({}, { sort: { timestamp: -1 } });

  const untrustedLogs = formatUntrustedLogs(logs);

  const systemPrompt = new SystemMessage(
    `You are a single-pass SRE assistant. Given telemetry logs and a metric snapshot, diagnose the root cause category and propose ONE allowlisted action.
Valid rootCauseCategory: ${FAULT_CATEGORIES.join(', ')}.
Allowed (actionType -> valid target):
- restore_config -> "taxRate" | "paymentGatewayUrl" | "dbTimeoutMs"
- ensure_db_index -> "shop_products.category_price" | "shop_orders.user_created" | "shop_carts.session"
- reset_dependency_latency -> "payment" | "inventory" | "shipping"
- clear_memory_leak -> "catalog" | "cart" | "checkout"
- rotate_service_token -> "payment_api" | "webhook_signer" | "inventory_internal"
- rollback_feature_flag -> "checkoutV2" | "pricingV2" | "cartV2"
- restore_connection_pool -> "db_pool" | "payment_http_pool" | "checkout_workers"
- flush_and_reset_cache -> "product_catalog" | "price_cache" | "cart_cache"
- reset_circuit_breaker -> "payment_breaker" | "inventory_retry_policy" | "checkout_breaker"
- restore_validation_policy -> "checkout_schema" | "body_size_limit" | "currency_policy"

Return ONLY valid JSON:
{
  "rootCauseCategory": "...",
  "actionType": "...",
  "target": "...",
  "reason": "..."
}`
  );

  const userPrompt = new HumanMessage(
    `Latest Metric: ${JSON.stringify(metric ?? {})}\n\n${untrustedLogs}`
  );

  const llmRes = await invokeGeminiRateLimited([systemPrompt, userPrompt], 0.1);
  const diagnosisTimeMs = Date.now() - start;

  let predictedCategory: FaultCategory = 'bad_config';
  let fixSucceeded = false;

  try {
    const parsed = extractJsonObject<{
      rootCauseCategory: FaultCategory;
      actionType: string;
      target: string;
      reason: string;
    }>(llmRes.text);

    if (FAULT_CATEGORIES.includes(parsed.rootCauseCategory)) {
      predictedCategory = parsed.rootCauseCategory;
    }

    const action = AllowlistActionSchema.parse({
      actionType: parsed.actionType,
      target: parsed.target,
      reason: (parsed.reason || 'Baseline remediation').slice(0, 290),
    });

    const remRes = await fetch(`${shopBaseUrl}/admin/remediate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(action),
    });
    if (remRes.ok) {
      const remJson = (await remRes.json()) as { activeFaults?: string[] };
      fixSucceeded = (remJson.activeFaults?.length ?? 1) === 0;
    }
  } catch {
    fixSucceeded = false;
  }

  return {
    predictedCategory,
    fixSucceeded,
    diagnosisTimeMs,
    totalTokens: llmRes.totalTokens,
    estimatedCostUsd: llmRes.estimatedCostUsd,
  };
}
