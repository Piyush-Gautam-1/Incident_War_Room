let trafficTimer: NodeJS.Timeout | null = null;
let step = 0;

async function hitShop(baseUrl: string, path: string, method: 'GET' | 'POST', body?: unknown): Promise<void> {
  try {
    await fetch(`${baseUrl}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    // Ignore transient network errors during shutdown
  }
}

export async function runTrafficStep(baseUrl: string): Promise<void> {
  const idx = step % 6;
  step++;

  switch (idx) {
    case 0:
      await hitShop(baseUrl, '/api/products?category=electronics', 'GET');
      break;
    case 1:
      await hitShop(baseUrl, '/api/cart/sess-demo', 'GET');
      break;
    case 2:
      await hitShop(baseUrl, '/api/cart/items', 'POST', {
        sessionId: 'sess-demo',
        sku: 'EL-101',
        qty: 1,
      });
      break;
    case 3:
      await hitShop(baseUrl, '/api/checkout', 'POST', {
        userId: 'user-1',
        items: [{ sku: 'EL-101', qty: 1, price: 129.99 }],
      });
      break;
    case 4:
      await hitShop(baseUrl, '/api/payments/charge', 'POST', {
        amount: 140.39,
        currency: 'USD',
      });
      break;
    case 5:
      await hitShop(baseUrl, '/api/orders/user-1', 'GET');
      break;
  }
}

export async function runTrafficBurst(baseUrl: string, rounds = 1): Promise<void> {
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < 6; i++) {
      await runTrafficStep(baseUrl);
    }
  }
}

export function startTrafficGenerator(port: number, intervalMs = 1200): void {
  if (trafficTimer) return;
  const baseUrl = `http://127.0.0.1:${port}`;
  trafficTimer = setInterval(() => {
    void runTrafficStep(baseUrl);
  }, intervalMs);
}

export function stopTrafficGenerator(): void {
  if (trafficTimer) {
    clearInterval(trafficTimer);
    trafficTimer = null;
  }
}
