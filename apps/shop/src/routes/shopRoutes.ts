import { Router, Request, Response } from 'express';
import { getShopDb } from '../db.js';
import { runtimeState } from '../runtimeState.js';
import { recordRequestSample, writeStructuredLog } from '../telemetry.js';

const router = Router();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Helper to wrap route execution with structured logging & latency tracking
async function trackRoute(
  req: Request,
  res: Response,
  handler: () => Promise<{ statusCode: number; body: unknown; dbQueryMs?: number; errorCode?: string; logMessage?: string }>
): Promise<void> {
  const start = Date.now();
  try {
    // Check dynamic body size limit fault
    const contentLength = Number(req.headers['content-length'] ?? 0);
    if (contentLength > runtimeState.validation.maxBodyBytes) {
      const latencyMs = Date.now() - start;
      recordRequestSample(latencyMs, 413);
      await writeStructuredLog({
        level: 'error',
        endpoint: req.path,
        method: req.method,
        statusCode: 413,
        latencyMs,
        errorCode: 'PAYLOAD_TOO_LARGE',
        message: `PayloadTooLargeError: request body (${contentLength} bytes) exceeds maxBodyBytes=${runtimeState.validation.maxBodyBytes}`,
      });
      res.status(413).json({ error: 'PayloadTooLargeError', maxBodyBytes: runtimeState.validation.maxBodyBytes });
      return;
    }

    const result = await handler();
    const latencyMs = Date.now() - start;
    recordRequestSample(latencyMs, result.statusCode, result.dbQueryMs ?? 0);

    await writeStructuredLog({
      level: result.statusCode >= 500 ? 'error' : result.statusCode >= 400 ? 'warn' : 'info',
      endpoint: req.path,
      method: req.method,
      statusCode: result.statusCode,
      latencyMs,
      errorCode: result.errorCode,
      message: result.logMessage ?? `${req.method} ${req.path} -> ${result.statusCode} (${latencyMs}ms)`,
    });

    res.status(result.statusCode).json(result.body);
  } catch (err) {
    const latencyMs = Date.now() - start;
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    recordRequestSample(latencyMs, 500);
    await writeStructuredLog({
      level: 'error',
      endpoint: req.path,
      method: req.method,
      statusCode: 500,
      latencyMs,
      errorCode: 'UNHANDLED_EXCEPTION',
      message,
    });
    res.status(500).json({ error: message });
  }
}

// GET /api/products?category=electronics
router.get('/products', async (req: Request, res: Response) => {
  await trackRoute(req, res, async () => {
    if (runtimeState.pools.dbMaxPoolSize < 1) {
      return {
        statusCode: 503,
        errorCode: 'DB_POOL_EXHAUSTED',
        logMessage: 'MongoPoolClearedError: DB connection pool exhausted (maxPoolSize=0, available=0)',
        body: { error: 'Database connection pool exhausted' },
      };
    }

    if (runtimeState.featureFlags.pricingV2) {
      return {
        statusCode: 500,
        errorCode: 'PRICING_V2_RANGE_ERROR',
        logMessage: 'RangeError: pricingV2 discount multiplier out of bounds (-Infinity) on catalog render',
        body: { error: 'Pricing calculation failed in v2 release' },
      };
    }

    if (runtimeState.memoryLeakBuffers.catalog.length > 0) {
      runtimeState.memoryLeakBuffers.catalog.push(Buffer.alloc(2 * 1024 * 1024, 0x61));
    }

    const db = getShopDb();
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const query = category ? { category } : {};

    const dbStart = Date.now();
    if (runtimeState.missingIndexes.productsCategory) {
      await sleep(420);
    }
    if (runtimeState.cache.productCacheTtlMs === 0) {
      await sleep(380);
    }

    const products = await db.collection('shop_products').find(query).sort({ price: 1 }).toArray();
    const dbQueryMs = Date.now() - dbStart;

    let logMessage = `Fetched ${products.length} products (db=${dbQueryMs}ms)`;
    if (runtimeState.missingIndexes.productsCategory) {
      logMessage = `Slow query on shop_products: COLLSCAN without index idx_products_category_price (${dbQueryMs}ms)`;
    } else if (runtimeState.cache.productCacheTtlMs === 0) {
      logMessage = `Cache miss storm on product_catalog (cacheTtlMs=0), recomputed from DB in ${dbQueryMs}ms`;
    } else if (runtimeState.memoryLeakBuffers.catalog.length > 0) {
      const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
      logMessage = `High memory warning in catalog handler: retained buffers=${runtimeState.memoryLeakBuffers.catalog.length}, rss=${rssMb}MB`;
    }

    return { statusCode: 200, dbQueryMs, logMessage, body: { products } };
  });
});

// GET /api/cart/:sessionId
router.get('/cart/:sessionId', async (req: Request, res: Response) => {
  await trackRoute(req, res, async () => {
    if (runtimeState.cache.poisonedCart) {
      return {
        statusCode: 500,
        errorCode: 'CART_CACHE_DESERIALIZATION',
        logMessage: 'SyntaxError: Unexpected token in cart_cache JSON deserialization for session ' + req.params.sessionId,
        body: { error: 'Failed to deserialize cart state from cache' },
      };
    }

    const db = getShopDb();
    const dbStart = Date.now();
    if (runtimeState.missingIndexes.cartsSession) {
      await sleep(380);
    }
    const cart = await db.collection('shop_carts').findOne({ sessionId: req.params.sessionId });
    const dbQueryMs = Date.now() - dbStart;

    const logMessage = runtimeState.missingIndexes.cartsSession
      ? `Slow query on shop_carts: COLLSCAN on sessionId without index (${dbQueryMs}ms)`
      : `Loaded cart for ${req.params.sessionId} (${dbQueryMs}ms)`;

    return {
      statusCode: 200,
      dbQueryMs,
      logMessage,
      body: { sessionId: req.params.sessionId, items: cart?.items ?? [] },
    };
  });
});

// POST /api/cart/items
router.post('/cart/items', async (req: Request, res: Response) => {
  await trackRoute(req, res, async () => {
    if (runtimeState.featureFlags.cartV2) {
      return {
        statusCode: 500,
        errorCode: 'CART_V2_CORRUPT_STATE',
        logMessage: 'TypeError: cartV2.mergeLineItems failed - subtotal NaN in cart service',
        body: { error: 'Cart v2 service error' },
      };
    }

    if (runtimeState.memoryLeakBuffers.cart.length > 0) {
      runtimeState.memoryLeakBuffers.cart.push(Buffer.alloc(2 * 1024 * 1024, 0x62));
    }

    const { sessionId = 'sess-default', sku = 'EL-101', qty = 1 } = req.body ?? {};
    const db = getShopDb();
    const dbStart = Date.now();
    const product = await db.collection('shop_products').findOne({ sku });
    if (!product) {
      return { statusCode: 404, errorCode: 'PRODUCT_NOT_FOUND', body: { error: 'Product not found' } };
    }

    await db.collection('shop_carts').updateOne(
      { sessionId },
      { $set: { sessionId, updatedAt: new Date() }, $push: { items: { sku, qty, price: product.price } } as never },
      { upsert: true }
    );
    const dbQueryMs = Date.now() - dbStart;

    return {
      statusCode: 200,
      dbQueryMs,
      body: { ok: true, sessionId, added: { sku, qty, price: product.price } },
    };
  });
});

// POST /api/checkout
router.post('/checkout', async (req: Request, res: Response) => {
  await trackRoute(req, res, async () => {
    if (runtimeState.circuitBreakers.checkoutOpen) {
      return {
        statusCode: 503,
        errorCode: 'CIRCUIT_BREAKER_OPEN',
        logMessage: 'CircuitBreakerOpen: checkout-orchestrator breaker is OPEN, failing fast',
        body: { error: 'Checkout service temporarily unavailable (circuit open)' },
      };
    }

    if (runtimeState.pools.checkoutMaxWorkers < 1) {
      return {
        statusCode: 503,
        errorCode: 'WORKER_POOL_EXHAUSTED',
        logMessage: 'WorkerQueueFullError: checkout worker pool exhausted (maxWorkers=0)',
        body: { error: 'Checkout worker pool exhausted' },
      };
    }

    if (runtimeState.featureFlags.checkoutV2) {
      return {
        statusCode: 500,
        errorCode: 'CHECKOUT_V2_NULL_DEREF',
        logMessage: "TypeError: Cannot read properties of undefined (reading 'amountCents') at checkoutV2.finalize",
        body: { error: 'Checkout v2 runtime exception' },
      };
    }

    const body = req.body ?? {};
    if (runtimeState.validation.strictCheckoutSchema && !body.taxJurisdictionCode) {
      return {
        statusCode: 400,
        errorCode: 'VALIDATION_STRICT_SCHEMA',
        logMessage: "ValidationError: strict checkout schema requires field 'taxJurisdictionCode'",
        body: { error: "Missing required field 'taxJurisdictionCode'" },
      };
    }

    if (runtimeState.config.taxRate < 0 || Number.isNaN(runtimeState.config.taxRate)) {
      return {
        statusCode: 500,
        errorCode: 'INVALID_TAX_CONFIG',
        logMessage: `ConfigError: invalid taxRate=${runtimeState.config.taxRate} during checkout tax calculation`,
        body: { error: 'Invalid tax configuration' },
      };
    }

    if (runtimeState.cache.stalePrices) {
      return {
        statusCode: 409,
        errorCode: 'STALE_PRICE_CONFLICT',
        logMessage: 'PriceMismatchError: cached cart price differs from catalog price (stale price_cache)',
        body: { error: 'Price conflict detected during checkout' },
      };
    }

    if (!runtimeState.tokens.inventoryInternalValid) {
      return {
        statusCode: 403,
        errorCode: 'INVENTORY_TOKEN_EXPIRED',
        logMessage: '403 Forbidden: internal inventory service bearer token expired',
        body: { error: 'Inventory authorization failed' },
      };
    }

    // Simulate inventory & shipping downstream calls (and retry storm if active)
    const retries = runtimeState.circuitBreakers.inventoryRetryCount;
    for (let i = 0; i < retries; i++) {
      await sleep(runtimeState.dependencyLatencyMs.inventory);
    }
    await sleep(runtimeState.dependencyLatencyMs.shipping);

    if (retries > 1) {
      await writeStructuredLog({
        level: 'warn',
        endpoint: '/api/checkout',
        method: 'POST',
        statusCode: 200,
        latencyMs: retries * runtimeState.dependencyLatencyMs.inventory,
        errorCode: 'INVENTORY_RETRY_STORM',
        message: `Inventory call retried ${retries}x due to aggressive retry policy`,
      });
    }

    if (runtimeState.memoryLeakBuffers.checkout.length > 0) {
      runtimeState.memoryLeakBuffers.checkout.push(Buffer.alloc(2 * 1024 * 1024, 0x63));
    }

    const dbStart = Date.now();
    // Simulate DB timeout misconfiguration
    if (runtimeState.config.dbTimeoutMs <= 10) {
      return {
        statusCode: 504,
        errorCode: 'DB_TIMEOUT',
        logMessage: `MongoNetworkTimeoutError: operation exceeded configured dbTimeoutMs=${runtimeState.config.dbTimeoutMs}ms`,
        body: { error: 'Database operation timed out' },
      };
    }

    const items = Array.isArray(body.items) && body.items.length > 0
      ? body.items
      : [{ sku: 'EL-101', qty: 1, price: 129.99 }];
    const subtotal = items.reduce((sum: number, item: { qty?: number; price?: number }) => {
      return sum + (item.qty ?? 1) * (item.price ?? 50);
    }, 0);
    const tax = Math.round(subtotal * runtimeState.config.taxRate * 100) / 100;
    const total = Math.round((subtotal + tax) * 100) / 100;

    const db = getShopDb();
    const orderId = `ORD-${Date.now().toString().slice(-6)}`;
    await db.collection('shop_orders').insertOne({
      orderId,
      userId: body.userId ?? 'user-1',
      items,
      subtotal,
      tax,
      total,
      status: 'pending_payment',
      createdAt: new Date(),
    });
    const dbQueryMs = Date.now() - dbStart;

    let logMessage = `Created order ${orderId} total=$${total}`;
    if (runtimeState.dependencyLatencyMs.inventory > 500 || runtimeState.dependencyLatencyMs.shipping > 500) {
      logMessage = `Slow downstream dependency in checkout (inventory=${runtimeState.dependencyLatencyMs.inventory}ms, shipping=${runtimeState.dependencyLatencyMs.shipping}ms)`;
    }

    return { statusCode: 201, dbQueryMs, logMessage, body: { orderId, subtotal, tax, total } };
  });
});

// GET /api/orders/:userId
router.get('/orders/:userId', async (req: Request, res: Response) => {
  await trackRoute(req, res, async () => {
    const db = getShopDb();
    const dbStart = Date.now();
    if (runtimeState.missingIndexes.ordersUser) {
      await sleep(480);
    }
    const orders = await db
      .collection('shop_orders')
      .find({ userId: req.params.userId })
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray();
    const dbQueryMs = Date.now() - dbStart;

    const logMessage = runtimeState.missingIndexes.ordersUser
      ? `Slow query on shop_orders: COLLSCAN for userId=${req.params.userId} without index (${dbQueryMs}ms)`
      : `Fetched ${orders.length} orders for ${req.params.userId}`;

    return { statusCode: 200, dbQueryMs, logMessage, body: { orders } };
  });
});

// POST /api/payments/charge
router.post('/payments/charge', async (req: Request, res: Response) => {
  await trackRoute(req, res, async () => {
    if (runtimeState.circuitBreakers.paymentOpen) {
      return {
        statusCode: 503,
        errorCode: 'PAYMENT_CIRCUIT_OPEN',
        logMessage: 'CircuitBreakerOpen: payment-gateway circuit breaker is OPEN',
        body: { error: 'Payment gateway circuit breaker open' },
      };
    }

    if (runtimeState.pools.paymentMaxSockets < 1) {
      return {
        statusCode: 503,
        errorCode: 'PAYMENT_SOCKET_POOL_EXHAUSTED',
        logMessage: 'SocketPoolExhausted: outbound HTTP socket pool to payment gateway has 0 available sockets',
        body: { error: 'Payment socket pool exhausted' },
      };
    }

    if (!runtimeState.config.paymentGatewayUrl.startsWith('https://payments.mock.local')) {
      return {
        statusCode: 502,
        errorCode: 'PAYMENT_GATEWAY_UNREACHABLE',
        logMessage: `ECONNREFUSED: failed to connect to paymentGatewayUrl=${runtimeState.config.paymentGatewayUrl}`,
        body: { error: 'Payment gateway unreachable' },
      };
    }

    if (!runtimeState.tokens.paymentApiValid) {
      return {
        statusCode: 401,
        errorCode: 'PAYMENT_TOKEN_EXPIRED',
        logMessage: '401 Unauthorized: payment_api bearer token has expired',
        body: { error: 'Payment API token expired' },
      };
    }

    if (!runtimeState.tokens.webhookSignerValid) {
      return {
        statusCode: 401,
        errorCode: 'WEBHOOK_SIGNER_EXPIRED',
        logMessage: '401 Unauthorized: webhook_signer HMAC secret expired or invalid',
        body: { error: 'Webhook signing secret expired' },
      };
    }

    const currency = req.body?.currency ?? 'USD';
    if (runtimeState.validation.rejectUsdCurrency && currency === 'USD') {
      return {
        statusCode: 422,
        errorCode: 'UNSUPPORTED_CURRENCY',
        logMessage: '422 Unprocessable Entity: currency policy rejected USD (expected ISO-4217 numeric)',
        body: { error: 'Unsupported currency: USD' },
      };
    }

    await sleep(runtimeState.dependencyLatencyMs.payment);

    const logMessage =
      runtimeState.dependencyLatencyMs.payment > 500
        ? `Slow payment gateway response: ${runtimeState.dependencyLatencyMs.payment}ms`
        : `Payment charged successfully (${currency})`;

    return {
      statusCode: 200,
      logMessage,
      body: {
        transactionId: `TXN-${Date.now().toString().slice(-6)}`,
        status: 'succeeded',
        currency,
      },
    };
  });
});

export default router;
