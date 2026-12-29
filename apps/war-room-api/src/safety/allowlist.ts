import { AllowlistAction, AllowlistActionSchema, ProposedFix } from '@war-room/shared';

const RISK_BY_ACTION: Record<AllowlistAction['actionType'], 'low' | 'medium' | 'high'> = {
  restore_config: 'medium',
  ensure_db_index: 'low',
  reset_dependency_latency: 'low',
  clear_memory_leak: 'low',
  rotate_service_token: 'medium',
  rollback_feature_flag: 'medium',
  restore_connection_pool: 'medium',
  flush_and_reset_cache: 'low',
  reset_circuit_breaker: 'medium',
  restore_validation_policy: 'medium',
};

const ROLLBACK_BY_ACTION: Record<AllowlistAction['actionType'], string> = {
  restore_config: 'Re-apply previous configuration value if needed.',
  ensure_db_index: 'Drop the newly created index if write throughput regresses.',
  reset_dependency_latency: 'Re-enable latency override in admin fault controls.',
  clear_memory_leak: 'No rollback needed; frees leaked buffers.',
  rotate_service_token: 'Revoke rotated token and restore prior secret version.',
  rollback_feature_flag: 'Re-enable v2 feature flag once code fix is deployed.',
  restore_connection_pool: 'Adjust pool limits back down in runtime config.',
  flush_and_reset_cache: 'Cache repopulates automatically from MongoDB.',
  reset_circuit_breaker: 'Trip circuit breaker open again if downstream errors return.',
  restore_validation_policy: 'Re-enable strict validation policy after client migration.',
};

export function validateAndBuildProposedFix(rawAction: unknown, expectedImpact: string): ProposedFix {
  const parsed = AllowlistActionSchema.parse(rawAction);
  return {
    action: parsed,
    riskLevel: RISK_BY_ACTION[parsed.actionType],
    expectedImpact,
    rollbackNote: ROLLBACK_BY_ACTION[parsed.actionType],
  };
}
