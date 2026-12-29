import { Db } from 'mongodb';
import { embedTextRateLimited } from '../llm/geminiClient.js';
import { RagChunkDoc } from './seedRunbooks.js';

export interface RagHit {
  docId: string;
  source: string;
  title: string;
  content: string;
  score: number;
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function searchRunbooks(db: Db, queryText: string, limit = 3): Promise<RagHit[]> {
  const queryVector = await embedTextRateLimited(queryText);
  const col = db.collection<RagChunkDoc>('rag_documents');

  // Prefer MongoDB Atlas Vector Search ($vectorSearch)
  try {
    const pipeline = [
      {
        $vectorSearch: {
          index: 'vector_index',
          path: 'embedding',
          queryVector,
          numCandidates: 30,
          limit,
        },
      },
      {
        $project: {
          _id: 0,
          docId: 1,
          source: 1,
          title: 1,
          content: 1,
          score: { $meta: 'vectorSearchScore' },
        },
      },
    ];

    const hits = (await col.aggregate(pipeline).toArray()) as RagHit[];
    if (hits.length > 0) {
      return hits;
    }
  } catch (err) {
    console.warn(
      '[rag] Atlas $vectorSearch unavailable (create index "vector_index" on rag_documents.embedding); using cosine fallback:',
      err instanceof Error ? err.message : err
    );
  }

  // Fallback cosine similarity if Atlas vector_index is not yet provisioned
  const docs = await col.find({}).toArray();
  return docs
    .map((doc) => ({
      docId: doc.docId,
      source: doc.source,
      title: doc.title,
      content: doc.content,
      score: Math.round(cosineSimilarity(queryVector, doc.embedding) * 1000) / 1000,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
