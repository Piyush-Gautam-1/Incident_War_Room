import { FaultCategory } from '@war-room/shared';

export interface FaultGroundTruth {
  faultId: string;
  category: FaultCategory;
  expectedActionType: string;
  expectedTarget: string;
}

export const GROUND_TRUTH: FaultGroundTruth[] = [
  { faultId: 'bad_config_tax_rate', category: 'bad_config', expectedActionType: 'restore_config', expectedTarget: 'taxRate' },
  { faultId: 'bad_config_payment_url', category: 'bad_config', expectedActionType: 'restore_config', expectedTarget: 'paymentGatewayUrl' },
  { faultId: 'bad_config_timeout_zero', category: 'bad_config', expectedActionType: 'restore_config', expectedTarget: 'dbTimeoutMs' },

  { faultId: 'missing_index_products_category', category: 'missing_index', expectedActionType: 'ensure_db_index', expectedTarget: 'shop_products.category_price' },
  { faultId: 'missing_index_orders_user', category: 'missing_index', expectedActionType: 'ensure_db_index', expectedTarget: 'shop_orders.user_created' },
  { faultId: 'missing_index_carts_session', category: 'missing_index', expectedActionType: 'ensure_db_index', expectedTarget: 'shop_carts.session' },

  { faultId: 'slow_dependency_payment', category: 'slow_dependency', expectedActionType: 'reset_dependency_latency', expectedTarget: 'payment' },
  { faultId: 'slow_dependency_inventory', category: 'slow_dependency', expectedActionType: 'reset_dependency_latency', expectedTarget: 'inventory' },
  { faultId: 'slow_dependency_shipping', category: 'slow_dependency', expectedActionType: 'reset_dependency_latency', expectedTarget: 'shipping' },

  { faultId: 'memory_leak_catalog', category: 'memory_leak', expectedActionType: 'clear_memory_leak', expectedTarget: 'catalog' },
  { faultId: 'memory_leak_cart', category: 'memory_leak', expectedActionType: 'clear_memory_leak', expectedTarget: 'cart' },
  { faultId: 'memory_leak_checkout', category: 'memory_leak', expectedActionType: 'clear_memory_leak', expectedTarget: 'checkout' },

  { faultId: 'expired_token_payment', category: 'expired_token', expectedActionType: 'rotate_service_token', expectedTarget: 'payment_api' },
  { faultId: 'expired_token_webhook', category: 'expired_token', expectedActionType: 'rotate_service_token', expectedTarget: 'webhook_signer' },
  { faultId: 'expired_token_inventory', category: 'expired_token', expectedActionType: 'rotate_service_token', expectedTarget: 'inventory_internal' },

  { faultId: 'broken_deployment_checkout_v2', category: 'broken_deployment', expectedActionType: 'rollback_feature_flag', expectedTarget: 'checkoutV2' },
  { faultId: 'broken_deployment_pricing_v2', category: 'broken_deployment', expectedActionType: 'rollback_feature_flag', expectedTarget: 'pricingV2' },
  { faultId: 'broken_deployment_cart_v2', category: 'broken_deployment', expectedActionType: 'rollback_feature_flag', expectedTarget: 'cartV2' },

  { faultId: 'pool_exhaustion_db', category: 'pool_exhaustion', expectedActionType: 'restore_connection_pool', expectedTarget: 'db_pool' },
  { faultId: 'pool_exhaustion_payment', category: 'pool_exhaustion', expectedActionType: 'restore_connection_pool', expectedTarget: 'payment_http_pool' },
  { faultId: 'pool_exhaustion_worker', category: 'pool_exhaustion', expectedActionType: 'restore_connection_pool', expectedTarget: 'checkout_workers' },

  { faultId: 'cache_issue_stampede', category: 'cache_issue', expectedActionType: 'flush_and_reset_cache', expectedTarget: 'product_catalog' },
  { faultId: 'cache_issue_stale_prices', category: 'cache_issue', expectedActionType: 'flush_and_reset_cache', expectedTarget: 'price_cache' },
  { faultId: 'cache_issue_poisoned_cart', category: 'cache_issue', expectedActionType: 'flush_and_reset_cache', expectedTarget: 'cart_cache' },

  { faultId: 'circuit_breaker_payment_open', category: 'circuit_breaker', expectedActionType: 'reset_circuit_breaker', expectedTarget: 'payment_breaker' },
  { faultId: 'circuit_breaker_retry_storm', category: 'circuit_breaker', expectedActionType: 'reset_circuit_breaker', expectedTarget: 'inventory_retry_policy' },
  { faultId: 'circuit_breaker_checkout_open', category: 'circuit_breaker', expectedActionType: 'reset_circuit_breaker', expectedTarget: 'checkout_breaker' },

  { faultId: 'payload_validation_strict_schema', category: 'payload_validation', expectedActionType: 'restore_validation_policy', expectedTarget: 'checkout_schema' },
  { faultId: 'payload_validation_body_limit', category: 'payload_validation', expectedActionType: 'restore_validation_policy', expectedTarget: 'body_size_limit' },
  { faultId: 'payload_validation_currency_mismatch', category: 'payload_validation', expectedActionType: 'restore_validation_policy', expectedTarget: 'currency_policy' },
];
