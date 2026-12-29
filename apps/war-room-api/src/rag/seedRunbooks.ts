import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { Db } from 'mongodb';
import { connectWarRoomDb, closeWarRoomDb } from '../db.js';
import { embedTextRateLimited } from '../llm/geminiClient.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RUNBOOKS_DIR = path.resolve(__dirname, '../../../../data/runbooks');

export interface RagChunkDoc {
  docId: string;
  source: string;
  title: string;
  content: string;
  embedding: number[];
  updatedAt: Date;
}

export async function seedRunbooksToDb(db: Db): Promise<number> {
  const files = (await fs.readdir(RUNBOOKS_DIR)).filter((f) => f.endsWith('.md')).sort();
  const col = db.collection<RagChunkDoc>('rag_documents');

  let seeded = 0;
  for (const file of files) {
    const raw = await fs.readFile(path.join(RUNBOOKS_DIR, file), 'utf-8');
    const titleMatch = raw.match(/^#\s+(.+)$/m);
    const title = titleMatch ? titleMatch[1].trim() : file;

    const embedding = await embedTextRateLimited(raw);
    const docId = file.replace(/\.md$/, '');

    await col.updateOne(
      { docId },
      {
        $set: {
          docId,
          source: `data/runbooks/${file}`,
          title,
          content: raw.trim(),
          embedding,
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );
    seeded++;
    console.log(`[rag] Seeded ${file} (${embedding.length}-dim embedding)`);
  }

  return seeded;
}

// Allow running directly via `npm run seed:rag`
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  connectWarRoomDb()
    .then(async ({ db }) => {
      const count = await seedRunbooksToDb(db);
      console.log(`[rag] Successfully seeded ${count} runbooks/reports into MongoDB.`);
    })
    .catch((err) => {
      console.error('[rag] Seeding failed:', err);
      process.exit(1);
    })
    .finally(() => void closeWarRoomDb());
}
