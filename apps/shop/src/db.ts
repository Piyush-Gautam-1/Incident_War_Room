import { Db, MongoClient } from 'mongodb';
import dns from 'dns';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Ensure Node.js c-ares resolver can resolve MongoDB Atlas SRV records on Windows
dns.setServers(['8.8.8.8', '1.1.1.1']);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

let client: MongoClient | null = null;
let dbInstance: Db | null = null;

export async function connectShopDb(): Promise<Db> {
  if (dbInstance) return dbInstance;

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not set in .env. Please configure your MongoDB Atlas connection string.');
  }

  client = new MongoClient(uri, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 8000,
  });

  await client.connect();
  dbInstance = client.db();

  await ensureDefaultIndexes(dbInstance);
  await seedShopData(dbInstance);

  return dbInstance;
}

export function getShopDb(): Db {
  if (!dbInstance) {
    throw new Error('Shop DB not initialized. Call connectShopDb() first.');
  }
  return dbInstance;
}

export async function ensureDefaultIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection('shop_products').createIndex(
      { category: 1, price: 1 },
      { name: 'idx_products_category_price' }
    ),
    db.collection('shop_orders').createIndex(
      { userId: 1, createdAt: -1 },
      { name: 'idx_orders_user_created' }
    ),
    db.collection('shop_carts').createIndex(
      { sessionId: 1 },
      { name: 'idx_carts_session' }
    ),
    db.collection('telemetry_logs').createIndex(
      { timestamp: -1 },
      { name: 'idx_telemetry_logs_ts' }
    ),
    db.collection('telemetry_metrics').createIndex(
      { timestamp: -1 },
      { name: 'idx_telemetry_metrics_ts' }
    ),
  ]);
}

async function seedShopData(db: Db): Promise<void> {
  const productsCol = db.collection('shop_products');
  const count = await productsCol.countDocuments();
  if (count === 0) {
    await productsCol.insertMany([
      { sku: 'EL-101', name: 'Mechanical Keyboard Pro', category: 'electronics', price: 129.99, stock: 50 },
      { sku: 'EL-102', name: '4K USB-C Monitor', category: 'electronics', price: 399.0, stock: 25 },
      { sku: 'EL-103', name: 'Noise-Canceling Headphones', category: 'electronics', price: 249.5, stock: 40 },
      { sku: 'EL-104', name: 'Ergonomic Wireless Mouse', category: 'electronics', price: 79.99, stock: 80 },
      { sku: 'AP-201', name: 'Merino Wool Hoodie', category: 'apparel', price: 110.0, stock: 60 },
      { sku: 'AP-202', name: 'Tech Chino Pants', category: 'apparel', price: 89.0, stock: 45 },
      { sku: 'AP-203', name: 'Waterproof Shell Jacket', category: 'apparel', price: 175.0, stock: 30 },
      { sku: 'AP-204', name: 'Organic Cotton Tee', category: 'apparel', price: 32.0, stock: 120 },
      { sku: 'AC-301', name: 'Minimalist Laptop Backpack', category: 'accessories', price: 95.0, stock: 55 },
      { sku: 'AC-302', name: 'Braided Thunderbolt Cable', category: 'accessories', price: 29.99, stock: 150 },
      { sku: 'AC-303', name: 'Aluminum Laptop Stand', category: 'accessories', price: 54.0, stock: 70 },
      { sku: 'AC-304', name: 'Insulated Travel Tumbler', category: 'accessories', price: 34.5, stock: 90 },
    ]);
  }

  const ordersCol = db.collection('shop_orders');
  const orderCount = await ordersCol.countDocuments();
  if (orderCount === 0) {
    await ordersCol.insertMany([
      {
        orderId: 'ORD-1001',
        userId: 'user-1',
        items: [{ sku: 'EL-101', qty: 1, price: 129.99 }],
        subtotal: 129.99,
        tax: 10.4,
        total: 140.39,
        status: 'paid',
        createdAt: new Date(Date.now() - 3600_000),
      },
      {
        orderId: 'ORD-1002',
        userId: 'user-1',
        items: [{ sku: 'AC-302', qty: 2, price: 29.99 }],
        subtotal: 59.98,
        tax: 4.8,
        total: 64.78,
        status: 'paid',
        createdAt: new Date(Date.now() - 1800_000),
      },
    ]);
  }
}

export async function closeShopDb(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    dbInstance = null;
  }
}
