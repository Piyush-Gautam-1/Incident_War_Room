export interface ShopRuntimeState {
  config: {
    taxRate: number;
    paymentGatewayUrl: string;
    dbTimeoutMs: number;
  };
  missingIndexes: {
    productsCategory: boolean;
    ordersUser: boolean;
    cartsSession: boolean;
  };
  dependencyLatencyMs: {
    payment: number;
    inventory: number;
    shipping: number;
  };
  memoryLeakBuffers: {
    catalog: Buffer[];
    cart: Buffer[];
    checkout: Buffer[];
  };
  tokens: {
    paymentApiValid: boolean;
    webhookSignerValid: boolean;
    inventoryInternalValid: boolean;
  };
  featureFlags: {
    checkoutV2: boolean;
    pricingV2: boolean;
    cartV2: boolean;
  };
  pools: {
    dbMaxPoolSize: number;
    activeDbOps: number;
    paymentMaxSockets: number;
    activePaymentSockets: number;
    checkoutMaxWorkers: number;
    activeCheckoutWorkers: number;
  };
  cache: {
    productCacheTtlMs: number;
    stalePrices: boolean;
    poisonedCart: boolean;
  };
  circuitBreakers: {
    paymentOpen: boolean;
    inventoryRetryCount: number;
    checkoutOpen: boolean;
  };
  validation: {
    strictCheckoutSchema: boolean;
    maxBodyBytes: number;
    rejectUsdCurrency: boolean;
  };
  activeFaults: Set<string>;
}

export function createInitialRuntimeState(): ShopRuntimeState {
  return {
    config: {
      taxRate: 0.08,
      paymentGatewayUrl: 'https://payments.mock.local/v1/charge',
      dbTimeoutMs: 3000,
    },
    missingIndexes: {
      productsCategory: false,
      ordersUser: false,
      cartsSession: false,
    },
    dependencyLatencyMs: {
      payment: 40,
      inventory: 25,
      shipping: 20,
    },
    memoryLeakBuffers: {
      catalog: [],
      cart: [],
      checkout: [],
    },
    tokens: {
      paymentApiValid: true,
      webhookSignerValid: true,
      inventoryInternalValid: true,
    },
    featureFlags: {
      checkoutV2: false,
      pricingV2: false,
      cartV2: false,
    },
    pools: {
      dbMaxPoolSize: 20,
      activeDbOps: 0,
      paymentMaxSockets: 20,
      activePaymentSockets: 0,
      checkoutMaxWorkers: 20,
      activeCheckoutWorkers: 0,
    },
    cache: {
      productCacheTtlMs: 30000,
      stalePrices: false,
      poisonedCart: false,
    },
    circuitBreakers: {
      paymentOpen: false,
      inventoryRetryCount: 1,
      checkoutOpen: false,
    },
    validation: {
      strictCheckoutSchema: false,
      maxBodyBytes: 1024 * 1024,
      rejectUsdCurrency: false,
    },
    activeFaults: new Set<string>(),
  };
}

export const runtimeState: ShopRuntimeState = createInitialRuntimeState();
