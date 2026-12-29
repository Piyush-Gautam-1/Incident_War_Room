import { Db } from 'mongodb';
import { AllowlistAction, FaultCategory, FaultSummary } from '@war-room/shared';
import { createInitialRuntimeState, runtimeState } from '../runtimeState.js';
import { ensureDefaultIndexes } from '../db.js';

export interface FaultDefinition extends FaultSummary {
  inject: (db: Db) => Promise<void>;
  reset: (db: Db) => Promise<void>;
}

async function safeDropIndex(db: Db, collection: string, indexName: string): Promise<void> {
  try {
    await db.collection(collection).dropIndex(indexName);
  } catch {
    // Index may already be absent
  }
}

export const FAULT_CATALOG: FaultDefinition[] = [
  // 1. bad_config (3 variants)
  {
    faultId: 'bad_config_tax_rate',
    category: 'bad_config',
    variant: 1,
    title: 'Negative Tax Rate Configuration',
    affectedEndpoint: 'POST /api/checkout',
    inject: async () => {
      runtimeState.config.taxRate = -0.25;
    },
    reset: async () => {
      runtimeState.config.taxRate = 0.08;
    },
  },
  {
    faultId: 'bad_config_payment_url',
    category: 'bad_config',
    variant: 2,
    title: 'Unreachable Payment Gateway URL',
    affectedEndpoint: 'POST /api/payments/charge',
    inject: async () => {
      runtimeState.config.paymentGatewayUrl = 'http://127.0.0.1:59999/unreachable';
    },
    reset: async () => {
      runtimeState.config.paymentGatewayUrl = 'https://payments.mock.local/v1/charge';
    },
  },
  {
    faultId: 'bad_config_timeout_zero',
    category: 'bad_config',
    variant: 3,
    title: 'DB Timeout Misconfigured to 1ms',
    affectedEndpoint: 'POST /api/checkout',
    inject: async () => {
      runtimeState.config.dbTimeoutMs = 1;
    },
    reset: async () => {
      runtimeState.config.dbTimeoutMs = 3000;
    },
  },

  // 2. missing_index (3 variants)
  {
    faultId: 'missing_index_products_category',
    category: 'missing_index',
    variant: 1,
    title: 'Missing Index on shop_products (category, price)',
    affectedEndpoint: 'GET /api/products',
    inject: async (db) => {
      runtimeState.missingIndexes.productsCategory = true;
      await safeDropIndex(db, 'shop_products', 'idx_products_category_price');
    },
    reset: async (db) => {
      runtimeState.missingIndexes.productsCategory = false;
      await db.collection('shop_products').createIndex({ category: 1, price: 1 }, { name: 'idx_products_category_price' });
    },
  },
  {
    faultId: 'missing_index_orders_user',
    category: 'missing_index',
    variant: 2,
    title: 'Missing Index on shop_orders (userId, createdAt)',
    affectedEndpoint: 'GET /api/orders/:userId',
    inject: async (db) => {
      runtimeState.missingIndexes.ordersUser = true;
      await safeDropIndex(db, 'shop_orders', 'idx_orders_user_created');
    },
    reset: async (db) => {
      runtimeState.missingIndexes.ordersUser = false;
      await db.collection('shop_orders').createIndex({ userId: 1, createdAt: -1 }, { name: 'idx_orders_user_created' });
    },
  },
  {
    faultId: 'missing_index_carts_session',
    category: 'missing_index',
    variant: 3,
    title: 'Missing Index on shop_carts (sessionId)',
    affectedEndpoint: 'GET /api/cart/:sessionId',
    inject: async (db) => {
      runtimeState.missingIndexes.cartsSession = true;
      await safeDropIndex(db, 'shop_carts', 'idx_carts_session');
    },
    reset: async (db) => {
      runtimeState.missingIndexes.cartsSession = false;
      await db.collection('shop_carts').createIndex({ sessionId: 1 }, { name: 'idx_carts_session' });
    },
  },

  // 3. slow_dependency (3 variants)
  {
    faultId: 'slow_dependency_payment',
    category: 'slow_dependency',
    variant: 1,
    title: 'Payment Gateway High Latency (2400ms)',
    affectedEndpoint: 'POST /api/payments/charge',
    inject: async () => {
      runtimeState.dependencyLatencyMs.payment = 2400;
    },
    reset: async () => {
      runtimeState.dependencyLatencyMs.payment = 40;
    },
  },
  {
    faultId: 'slow_dependency_inventory',
    category: 'slow_dependency',
    variant: 2,
    title: 'Inventory Service High Latency (2000ms)',
    affectedEndpoint: 'POST /api/checkout',
    inject: async () => {
      runtimeState.dependencyLatencyMs.inventory = 2000;
    },
    reset: async () => {
      runtimeState.dependencyLatencyMs.inventory = 25;
    },
  },
  {
    faultId: 'slow_dependency_shipping',
    category: 'slow_dependency',
    variant: 3,
    title: 'Shipping Calculator High Latency (1800ms)',
    affectedEndpoint: 'POST /api/checkout',
    inject: async () => {
      runtimeState.dependencyLatencyMs.shipping = 1800;
    },
    reset: async () => {
      runtimeState.dependencyLatencyMs.shipping = 20;
    },
  },

  // 4. memory_leak (3 variants)
  {
    faultId: 'memory_leak_catalog',
    category: 'memory_leak',
    variant: 1,
    title: 'Unbounded Buffer Retention in Catalog Route',
    affectedEndpoint: 'GET /api/products',
    inject: async () => {
      for (let i = 0; i < 12; i++) {
        runtimeState.memoryLeakBuffers.catalog.push(Buffer.alloc(2 * 1024 * 1024, 0x61));
      }
    },
    reset: async () => {
      runtimeState.memoryLeakBuffers.catalog = [];
    },
  },
  {
    faultId: 'memory_leak_cart',
    category: 'memory_leak',
    variant: 2,
    title: 'Unbounded Session Buffer Leak in Cart',
    affectedEndpoint: 'POST /api/cart/items',
    inject: async () => {
      for (let i = 0; i < 12; i++) {
        runtimeState.memoryLeakBuffers.cart.push(Buffer.alloc(2 * 1024 * 1024, 0x62));
      }
    },
    reset: async () => {
      runtimeState.memoryLeakBuffers.cart = [];
    },
  },
  {
    faultId: 'memory_leak_checkout',
    category: 'memory_leak',
    variant: 3,
    title: 'Order Receipt Buffer Leak in Checkout',
    affectedEndpoint: 'POST /api/checkout',
    inject: async () => {
      for (let i = 0; i < 12; i++) {
        runtimeState.memoryLeakBuffers.checkout.push(Buffer.alloc(2 * 1024 * 1024, 0x63));
      }
    },
    reset: async () => {
      runtimeState.memoryLeakBuffers.checkout = [];
    },
  },

  // 5. expired_token (3 variants)
  {
    faultId: 'expired_token_payment',
    category: 'expired_token',
    variant: 1,
    title: 'Expired Payment Provider API Key',
    affectedEndpoint: 'POST /api/payments/charge',
    inject: async () => {
      runtimeState.tokens.paymentApiValid = false;
    },
    reset: async () => {
      runtimeState.tokens.paymentApiValid = true;
    },
  },
  {
    faultId: 'expired_token_webhook',
    category: 'expired_token',
    variant: 2,
    title: 'Expired Payment Webhook Signing Secret',
    affectedEndpoint: 'POST /api/payments/charge',
    inject: async () => {
      runtimeState.tokens.webhookSignerValid = false;
    },
    reset: async () => {
      runtimeState.tokens.webhookSignerValid = true;
    },
  },
  {
    faultId: 'expired_token_inventory',
    category: 'expired_token',
    variant: 3,
    title: 'Expired Internal Inventory Service Token',
    affectedEndpoint: 'POST /api/checkout',
    inject: async () => {
      runtimeState.tokens.inventoryInternalValid = false;
    },
    reset: async () => {
      runtimeState.tokens.inventoryInternalValid = true;
    },
  },

  // 6. broken_deployment (3 variants)
  {
    faultId: 'broken_deployment_checkout_v2',
    category: 'broken_deployment',
    variant: 1,
    title: 'Broken Release Flag checkoutV2 (Null Dereference)',
    affectedEndpoint: 'POST /api/checkout',
    inject: async () => {
      runtimeState.featureFlags.checkoutV2 = true;
    },
    reset: async () => {
      runtimeState.featureFlags.checkoutV2 = false;
    },
  },
  {
    faultId: 'broken_deployment_pricing_v2',
    category: 'broken_deployment',
    variant: 2,
    title: 'Broken Release Flag pricingV2 (RangeError)',
    affectedEndpoint: 'GET /api/products',
    inject: async () => {
      runtimeState.featureFlags.pricingV2 = true;
    },
    reset: async () => {
      runtimeState.featureFlags.pricingV2 = false;
    },
  },
  {
    faultId: 'broken_deployment_cart_v2',
    category: 'broken_deployment',
    variant: 3,
    title: 'Broken Release Flag cartV2 (Corrupted Totals)',
    affectedEndpoint: 'POST /api/cart/items',
    inject: async () => {
      runtimeState.featureFlags.cartV2 = true;
    },
    reset: async () => {
      runtimeState.featureFlags.cartV2 = false;
    },
  },

  // 7. pool_exhaustion (3 variants)
  {
    faultId: 'pool_exhaustion_db',
    category: 'pool_exhaustion',
    variant: 1,
    title: 'Database Connection Pool Exhausted (maxPoolSize=0)',
    affectedEndpoint: 'GET /api/products',
    inject: async () => {
      runtimeState.pools.dbMaxPoolSize = 0;
    },
    reset: async () => {
      runtimeState.pools.dbMaxPoolSize = 20;
    },
  },
  {
    faultId: 'pool_exhaustion_payment',
    category: 'pool_exhaustion',
    variant: 2,
    title: 'Payment Outbound Socket Pool Exhausted',
    affectedEndpoint: 'POST /api/payments/charge',
    inject: async () => {
      runtimeState.pools.paymentMaxSockets = 0;
    },
    reset: async () => {
      runtimeState.pools.paymentMaxSockets = 20;
    },
  },
  {
    faultId: 'pool_exhaustion_worker',
    category: 'pool_exhaustion',
    variant: 3,
    title: 'Checkout Worker Concurrency Pool Exhausted',
    affectedEndpoint: 'POST /api/checkout',
    inject: async () => {
      runtimeState.pools.checkoutMaxWorkers = 0;
    },
    reset: async () => {
      runtimeState.pools.checkoutMaxWorkers = 20;
    },
  },

  // 8. cache_issue (3 variants)
  {
    faultId: 'cache_issue_stampede',
    category: 'cache_issue',
    variant: 1,
    title: 'Product Catalog Cache Stampede (TTL=0)',
    affectedEndpoint: 'GET /api/products',
    inject: async () => {
      runtimeState.cache.productCacheTtlMs = 0;
    },
    reset: async () => {
      runtimeState.cache.productCacheTtlMs = 30000;
    },
  },
  {
    faultId: 'cache_issue_stale_prices',
    category: 'cache_issue',
    variant: 2,
    title: 'Stale Price Cache Causing Checkout Conflict (409)',
    affectedEndpoint: 'POST /api/checkout',
    inject: async () => {
      runtimeState.cache.stalePrices = true;
    },
    reset: async () => {
      runtimeState.cache.stalePrices = false;
    },
  },
  {
    faultId: 'cache_issue_poisoned_cart',
    category: 'cache_issue',
    variant: 3,
    title: 'Poisoned Cart Cache Deserialization Failure',
    affectedEndpoint: 'GET /api/cart/:sessionId',
    inject: async () => {
      runtimeState.cache.poisonedCart = true;
    },
    reset: async () => {
      runtimeState.cache.poisonedCart = false;
    },
  },

  // 9. circuit_breaker (3 variants)
  {
    faultId: 'circuit_breaker_payment_open',
    category: 'circuit_breaker',
    variant: 1,
    title: 'Payment Circuit Breaker Stuck Open',
    affectedEndpoint: 'POST /api/payments/charge',
    inject: async () => {
      runtimeState.circuitBreakers.paymentOpen = true;
    },
    reset: async () => {
      runtimeState.circuitBreakers.paymentOpen = false;
    },
  },
  {
    faultId: 'circuit_breaker_retry_storm',
    category: 'circuit_breaker',
    variant: 2,
    title: 'Inventory Retry Storm (5x Amplified Retries)',
    affectedEndpoint: 'POST /api/checkout',
    inject: async () => {
      runtimeState.circuitBreakers.inventoryRetryCount = 5;
    },
    reset: async () => {
      runtimeState.circuitBreakers.inventoryRetryCount = 1;
    },
  },
  {
    faultId: 'circuit_breaker_checkout_open',
    category: 'circuit_breaker',
    variant: 3,
    title: 'Checkout Orchestrator Circuit Breaker Open',
    affectedEndpoint: 'POST /api/checkout',
    inject: async () => {
      runtimeState.circuitBreakers.checkoutOpen = true;
    },
    reset: async () => {
      runtimeState.circuitBreakers.checkoutOpen = false;
    },
  },

  // 10. payload_validation (3 variants)
  {
    faultId: 'payload_validation_strict_schema',
    category: 'payload_validation',
    variant: 1,
    title: 'Strict Checkout Schema Rejecting Valid Requests',
    affectedEndpoint: 'POST /api/checkout',
    inject: async () => {
      runtimeState.validation.strictCheckoutSchema = true;
    },
    reset: async () => {
      runtimeState.validation.strictCheckoutSchema = false;
    },
  },
  {
    faultId: 'payload_validation_body_limit',
    category: 'payload_validation',
    variant: 2,
    title: 'Max Request Body Limit Reduced to 64 Bytes',
    affectedEndpoint: 'POST /api/cart/items',
    inject: async () => {
      runtimeState.validation.maxBodyBytes = 64;
    },
    reset: async () => {
      runtimeState.validation.maxBodyBytes = 1024 * 1024;
    },
  },
  {
    faultId: 'payload_validation_currency_mismatch',
    category: 'payload_validation',
    variant: 3,
    title: 'Payment Currency Policy Rejecting USD',
    affectedEndpoint: 'POST /api/payments/charge',
    inject: async () => {
      runtimeState.validation.rejectUsdCurrency = true;
    },
    reset: async () => {
      runtimeState.validation.rejectUsdCurrency = false;
    },
  },
];

export function findFault(faultId: string): FaultDefinition | undefined {
  return FAULT_CATALOG.find((f) => f.faultId === faultId);
}

export async function injectFault(db: Db, faultId: string): Promise<FaultDefinition> {
  const fault = findFault(faultId);
  if (!fault) {
    throw new Error(`Unknown faultId: ${faultId}`);
  }
  await fault.inject(db);
  runtimeState.activeFaults.add(fault.faultId);
  return fault;
}

export async function resetFault(db: Db, faultId: string): Promise<FaultDefinition> {
  const fault = findFault(faultId);
  if (!fault) {
    throw new Error(`Unknown faultId: ${faultId}`);
  }
  await fault.reset(db);
  runtimeState.activeFaults.delete(fault.faultId);
  return fault;
}

export async function resetAllFaults(db: Db): Promise<void> {
  const fresh = createInitialRuntimeState();
  runtimeState.config = fresh.config;
  runtimeState.missingIndexes = fresh.missingIndexes;
  runtimeState.dependencyLatencyMs = fresh.dependencyLatencyMs;
  runtimeState.memoryLeakBuffers = fresh.memoryLeakBuffers;
  runtimeState.tokens = fresh.tokens;
  runtimeState.featureFlags = fresh.featureFlags;
  runtimeState.pools = fresh.pools;
  runtimeState.cache = fresh.cache;
  runtimeState.circuitBreakers = fresh.circuitBreakers;
  runtimeState.validation = fresh.validation;
  runtimeState.activeFaults.clear();
  await ensureDefaultIndexes(db);
}

function clearActiveByCategoryAndMatch(category: FaultCategory, predicate: (faultId: string) => boolean): void {
  for (const id of Array.from(runtimeState.activeFaults)) {
    const def = findFault(id);
    if (def && def.category === category && predicate(id)) {
      runtimeState.activeFaults.delete(id);
    }
  }
}

export async function applyAllowlistRemediation(db: Db, action: AllowlistAction): Promise<string> {
  switch (action.actionType) {
    case 'restore_config': {
      if (action.target === 'taxRate') {
        runtimeState.config.taxRate = 0.08;
        clearActiveByCategoryAndMatch('bad_config', (id) => id === 'bad_config_tax_rate');
      } else if (action.target === 'paymentGatewayUrl') {
        runtimeState.config.paymentGatewayUrl = 'https://payments.mock.local/v1/charge';
        clearActiveByCategoryAndMatch('bad_config', (id) => id === 'bad_config_payment_url');
      } else if (action.target === 'dbTimeoutMs') {
        runtimeState.config.dbTimeoutMs = 3000;
        clearActiveByCategoryAndMatch('bad_config', (id) => id === 'bad_config_timeout_zero');
      }
      return `Restored config '${action.target}' to healthy default.`;
    }

    case 'ensure_db_index': {
      if (action.target === 'shop_products.category_price') {
        runtimeState.missingIndexes.productsCategory = false;
        await db.collection('shop_products').createIndex({ category: 1, price: 1 }, { name: 'idx_products_category_price' });
        clearActiveByCategoryAndMatch('missing_index', (id) => id === 'missing_index_products_category');
      } else if (action.target === 'shop_orders.user_created') {
        runtimeState.missingIndexes.ordersUser = false;
        await db.collection('shop_orders').createIndex({ userId: 1, createdAt: -1 }, { name: 'idx_orders_user_created' });
        clearActiveByCategoryAndMatch('missing_index', (id) => id === 'missing_index_orders_user');
      } else if (action.target === 'shop_carts.session') {
        runtimeState.missingIndexes.cartsSession = false;
        await db.collection('shop_carts').createIndex({ sessionId: 1 }, { name: 'idx_carts_session' });
        clearActiveByCategoryAndMatch('missing_index', (id) => id === 'missing_index_carts_session');
      }
      return `Ensured MongoDB index for '${action.target}'.`;
    }

    case 'reset_dependency_latency': {
      if (action.target === 'payment') {
        runtimeState.dependencyLatencyMs.payment = 40;
        clearActiveByCategoryAndMatch('slow_dependency', (id) => id === 'slow_dependency_payment');
      } else if (action.target === 'inventory') {
        runtimeState.dependencyLatencyMs.inventory = 25;
        clearActiveByCategoryAndMatch('slow_dependency', (id) => id === 'slow_dependency_inventory');
      } else if (action.target === 'shipping') {
        runtimeState.dependencyLatencyMs.shipping = 20;
        clearActiveByCategoryAndMatch('slow_dependency', (id) => id === 'slow_dependency_shipping');
      }
      return `Reset simulated dependency latency for '${action.target}'.`;
    }

    case 'clear_memory_leak': {
      runtimeState.memoryLeakBuffers[action.target] = [];
      clearActiveByCategoryAndMatch('memory_leak', (id) => id.endsWith(action.target));
      if (global.gc) {
        global.gc();
      }
      return `Cleared retained memory buffers for '${action.target}'.`;
    }

    case 'rotate_service_token': {
      if (action.target === 'payment_api') {
        runtimeState.tokens.paymentApiValid = true;
        clearActiveByCategoryAndMatch('expired_token', (id) => id === 'expired_token_payment');
      } else if (action.target === 'webhook_signer') {
        runtimeState.tokens.webhookSignerValid = true;
        clearActiveByCategoryAndMatch('expired_token', (id) => id === 'expired_token_webhook');
      } else if (action.target === 'inventory_internal') {
        runtimeState.tokens.inventoryInternalValid = true;
        clearActiveByCategoryAndMatch('expired_token', (id) => id === 'expired_token_inventory');
      }
      return `Rotated service token for '${action.target}'.`;
    }

    case 'rollback_feature_flag': {
      runtimeState.featureFlags[action.target] = false;
      clearActiveByCategoryAndMatch('broken_deployment', (id) =>
        id.includes(action.target.replace('V2', '').toLowerCase())
      );
      return `Rolled back feature flag '${action.target}' to false.`;
    }

    case 'restore_connection_pool': {
      if (action.target === 'db_pool') {
        runtimeState.pools.dbMaxPoolSize = 20;
        clearActiveByCategoryAndMatch('pool_exhaustion', (id) => id === 'pool_exhaustion_db');
      } else if (action.target === 'payment_http_pool') {
        runtimeState.pools.paymentMaxSockets = 20;
        clearActiveByCategoryAndMatch('pool_exhaustion', (id) => id === 'pool_exhaustion_payment');
      } else if (action.target === 'checkout_workers') {
        runtimeState.pools.checkoutMaxWorkers = 20;
        clearActiveByCategoryAndMatch('pool_exhaustion', (id) => id === 'pool_exhaustion_worker');
      }
      return `Restored connection/worker pool '${action.target}'.`;
    }

    case 'flush_and_reset_cache': {
      if (action.target === 'product_catalog') {
        runtimeState.cache.productCacheTtlMs = 30000;
        clearActiveByCategoryAndMatch('cache_issue', (id) => id === 'cache_issue_stampede');
      } else if (action.target === 'price_cache') {
        runtimeState.cache.stalePrices = false;
        clearActiveByCategoryAndMatch('cache_issue', (id) => id === 'cache_issue_stale_prices');
      } else if (action.target === 'cart_cache') {
        runtimeState.cache.poisonedCart = false;
        clearActiveByCategoryAndMatch('cache_issue', (id) => id === 'cache_issue_poisoned_cart');
      }
      return `Flushed and reset cache '${action.target}'.`;
    }

    case 'reset_circuit_breaker': {
      if (action.target === 'payment_breaker') {
        runtimeState.circuitBreakers.paymentOpen = false;
        clearActiveByCategoryAndMatch('circuit_breaker', (id) => id === 'circuit_breaker_payment_open');
      } else if (action.target === 'inventory_retry_policy') {
        runtimeState.circuitBreakers.inventoryRetryCount = 1;
        clearActiveByCategoryAndMatch('circuit_breaker', (id) => id === 'circuit_breaker_retry_storm');
      } else if (action.target === 'checkout_breaker') {
        runtimeState.circuitBreakers.checkoutOpen = false;
        clearActiveByCategoryAndMatch('circuit_breaker', (id) => id === 'circuit_breaker_checkout_open');
      }
      return `Reset circuit breaker / retry policy '${action.target}'.`;
    }

    case 'restore_validation_policy': {
      if (action.target === 'checkout_schema') {
        runtimeState.validation.strictCheckoutSchema = false;
        clearActiveByCategoryAndMatch('payload_validation', (id) => id === 'payload_validation_strict_schema');
      } else if (action.target === 'body_size_limit') {
        runtimeState.validation.maxBodyBytes = 1024 * 1024;
        clearActiveByCategoryAndMatch('payload_validation', (id) => id === 'payload_validation_body_limit');
      } else if (action.target === 'currency_policy') {
        runtimeState.validation.rejectUsdCurrency = false;
        clearActiveByCategoryAndMatch('payload_validation', (id) => id === 'payload_validation_currency_mismatch');
      }
      return `Restored validation policy '${action.target}'.`;
    }
  }
}
