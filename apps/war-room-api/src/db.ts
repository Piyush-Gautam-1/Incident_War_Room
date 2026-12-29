import { Db, MongoClient } from 'mongodb';
import dns from 'dns';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dns.setServers(['8.8.8.8', '1.1.1.1']);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

let client: MongoClient | null = null;
let dbInstance: Db | null = null;

export async function connectWarRoomDb(): Promise<{ client: MongoClient; db: Db }> {
  if (client && dbInstance) return { client, db: dbInstance };

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not set in .env');
  }

  client = new MongoClient(uri, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 8000,
  });

  await client.connect();
  dbInstance = client.db();
  return { client, db: dbInstance };
}

export function getWarRoomDb(): Db {
  if (!dbInstance) {
    throw new Error('War Room DB not initialized. Call connectWarRoomDb() first.');
  }
  return dbInstance;
}

export function getWarRoomClient(): MongoClient {
  if (!client) {
    throw new Error('War Room MongoClient not initialized. Call connectWarRoomDb() first.');
  }
  return client;
}

export async function closeWarRoomDb(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    dbInstance = null;
  }
}
