import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectShopDb, closeShopDb } from './db.js';
import shopRoutes from './routes/shopRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import { startMetricsFlusher, stopMetricsFlusher } from './telemetry.js';
import { startTrafficGenerator, stopTrafficGenerator, runTrafficBurst } from './trafficGenerator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const PORT = Number(process.env.SHOP_PORT ?? 4001);

async function main(): Promise<void> {
  await connectShopDb();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', shopRoutes);
  app.use('/admin', adminRoutes);

  // Trigger a synthetic burst on demand (used by War Room / eval)
  app.post('/admin/traffic/burst', async (_req, res) => {
    await runTrafficBurst(`http://127.0.0.1:${PORT}`, 1);
    res.json({ ok: true });
  });

  const server = app.listen(PORT, () => {
    console.log(`[demo-shop] Listening on http://localhost:${PORT}`);
    startMetricsFlusher(5000);
    if (process.env.DISABLE_TRAFFIC_SIM !== 'true') {
      startTrafficGenerator(PORT, 1200);
    }
  });

  const shutdown = async () => {
    stopTrafficGenerator();
    stopMetricsFlusher();
    server.close();
    await closeShopDb();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('[demo-shop] Fatal startup error:', err);
  process.exit(1);
});
