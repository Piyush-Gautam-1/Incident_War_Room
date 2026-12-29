import express from 'express';
import cors from 'cors';
import { connectShopDb, closeShopDb, getShopDb } from './db.js';
import shopRoutes from './routes/shopRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import { flushMetricSnapshot } from './telemetry.js';

async function main() {
  await connectShopDb();
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', shopRoutes);
  app.use('/admin', adminRoutes);

  const port = 4091;
  const server = app.listen(port);
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Check fault catalog count
    const faultsRes = await fetch(`${base}/admin/faults`);
    const faultsData = (await faultsRes.json()) as { totalFaults: number };
    console.log('Total faults registered:', faultsData.totalFaults);
    if (faultsData.totalFaults !== 30) throw new Error(`Expected 30 faults, got ${faultsData.totalFaults}`);

    // 2. Healthy baseline requests
    const prodOk = await fetch(`${base}/api/products?category=electronics`);
    const cartOk = await fetch(`${base}/api/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 'verify-sess', sku: 'EL-101', qty: 1 }),
    });
    const chkOk = await fetch(`${base}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'user-1', items: [{ sku: 'EL-101', qty: 1, price: 129.99 }] }),
    });
    const payOk = await fetch(`${base}/api/payments/charge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 140, currency: 'USD' }),
    });
    console.log('Healthy baseline statuses:', prodOk.status, cartOk.status, chkOk.status, payOk.status);
    if (prodOk.status !== 200 || cartOk.status !== 200 || chkOk.status !== 201 || payOk.status !== 200) {
      throw new Error('Healthy baseline failed');
    }

    // 3. Inject bad_config_tax_rate -> checkout should fail with 500
    await fetch(`${base}/admin/faults/inject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ faultId: 'bad_config_tax_rate' }),
    });
    const chkBadTax = await fetch(`${base}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'user-1', items: [{ sku: 'EL-101', qty: 1, price: 129.99 }] }),
    });
    console.log('After bad_config_tax_rate -> POST /api/checkout status:', chkBadTax.status);
    if (chkBadTax.status !== 500) throw new Error('Expected 500 for bad_config_tax_rate');

    // 4. Test allowlist rejection for arbitrary action
    const badRem = await fetch(`${base}/admin/remediate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actionType: 'exec_shell', command: 'rm -rf /' }),
    });
    console.log('Non-allowlisted remediation status (expected 400):', badRem.status);
    if (badRem.status !== 400) throw new Error('Expected 400 for non-allowlisted action');

    // 5. Remediate with allowlisted action -> checkout should recover to 201
    const goodRem = await fetch(`${base}/admin/remediate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actionType: 'restore_config',
        target: 'taxRate',
        reason: 'Restore default 8% tax rate after negative config fault',
      }),
    });
    const chkFixed = await fetch(`${base}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'user-1', items: [{ sku: 'EL-101', qty: 1, price: 129.99 }] }),
    });
    console.log('After allowlisted remediation:', goodRem.status, '-> checkout status:', chkFixed.status);
    if (chkFixed.status !== 201) throw new Error('Expected 201 after remediation');

    // 6. Test missing_index_products_category -> latency > 350ms, then reset
    await fetch(`${base}/admin/faults/inject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ faultId: 'missing_index_products_category' }),
    });
    const t0 = Date.now();
    await fetch(`${base}/api/products?category=electronics`);
    const slowMs = Date.now() - t0;
    console.log('After missing_index_products_category -> GET /api/products latency:', slowMs, 'ms');
    if (slowMs < 350) throw new Error(`Expected >= 350ms slow query, got ${slowMs}ms`);

    await fetch(`${base}/admin/faults/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    // 7. Verify MongoDB telemetry collections have data
    await flushMetricSnapshot();
    const db = getShopDb();
    const logCount = await db.collection('telemetry_logs').countDocuments();
    const metricCount = await db.collection('telemetry_metrics').countDocuments();
    console.log('MongoDB telemetry_logs:', logCount, 'telemetry_metrics:', metricCount);
    if (logCount < 1 || metricCount < 1) throw new Error('Telemetry not persisted to MongoDB');

    console.log('PHASE 1 VERIFICATION PASSED!');
  } finally {
    server.close();
    await closeShopDb();
  }
}

main().catch((err) => {
  console.error('PHASE 1 VERIFICATION FAILED:', err);
  process.exit(1);
});
