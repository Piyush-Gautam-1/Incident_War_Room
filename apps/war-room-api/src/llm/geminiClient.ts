import { ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import { BaseMessage } from '@langchain/core/messages';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const MIN_DELAY_MS = Number(process.env.LLM_MIN_DELAY_MS ?? 1200);
const MAX_RETRIES = Number(process.env.LLM_MAX_RETRIES ?? 5);

// Approximate Gemini Flash pricing per 1M tokens (USD) for cost estimation
const INPUT_COST_PER_1M = 0.075;
const OUTPUT_COST_PER_1M = 0.30;

let lastCallAt = 0;
let queueChain: Promise<unknown> = Promise.resolve();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function getGeminiModelName(): string {
  return process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
}

export function getGeminiEmbeddingModelName(): string {
  return process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';
}

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error('GEMINI_API_KEY is not set in .env');
  }
  return key;
}

export function createChatModel(temperature = 0.1): ChatGoogleGenerativeAI {
  return new ChatGoogleGenerativeAI({
    apiKey: getApiKey(),
    model: getGeminiModelName(),
    temperature,
    maxRetries: 0, // We handle retries with rate-limit queue below
  });
}

export function createEmbeddingModel(): GoogleGenerativeAIEmbeddings {
  return new GoogleGenerativeAIEmbeddings({
    apiKey: getApiKey(),
    model: getGeminiEmbeddingModelName(),
  });
}

export interface LlmCallResult {
  text: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

export function estimateCostUsd(promptTokens: number, completionTokens: number): number {
  const cost =
    (promptTokens / 1_000_000) * INPUT_COST_PER_1M +
    (completionTokens / 1_000_000) * OUTPUT_COST_PER_1M;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

/**
 * Serialized, rate-limit-friendly Gemini call with exponential backoff on 429/503.
 */
export async function invokeGeminiRateLimited(
  messages: BaseMessage[],
  temperature = 0.1
): Promise<LlmCallResult> {
  const task = async (): Promise<LlmCallResult> => {
    const model = createChatModel(temperature);

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      const waitMs = Math.max(0, MIN_DELAY_MS - (Date.now() - lastCallAt));
      if (waitMs > 0) {
        await sleep(waitMs);
      }

      lastCallAt = Date.now();
      try {
        const response = await model.invoke(messages);
        const text =
          typeof response.content === 'string'
            ? response.content
            : JSON.stringify(response.content);

        const usage = (response.usage_metadata ?? {}) as {
          input_tokens?: number;
          output_tokens?: number;
          total_tokens?: number;
        };
        const promptTokens = usage.input_tokens ?? Math.ceil(JSON.stringify(messages).length / 4);
        const completionTokens = usage.output_tokens ?? Math.ceil(text.length / 4);
        const totalTokens = usage.total_tokens ?? promptTokens + completionTokens;

        return {
          text,
          promptTokens,
          completionTokens,
          totalTokens,
          estimatedCostUsd: estimateCostUsd(promptTokens, completionTokens),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isRetryable = msg.includes('429') || msg.includes('503') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota');
        if (!isRetryable || attempt === MAX_RETRIES) {
          throw err;
        }
        const backoffMs = Math.min(30_000, 2000 * Math.pow(2, attempt)) + Math.floor(Math.random() * 500);
        console.warn(`[geminiClient] Rate limit / transient error (attempt ${attempt + 1}/${MAX_RETRIES}). Retrying in ${backoffMs}ms...`);
        await sleep(backoffMs);
      }
    }

    throw new Error('Exhausted Gemini retries');
  };

  const resultPromise = queueChain.then(task, task);
  queueChain = resultPromise.catch(() => undefined);
  return resultPromise;
}

export async function embedTextRateLimited(text: string): Promise<number[]> {
  const task = async (): Promise<number[]> => {
    const embedder = createEmbeddingModel();
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      const waitMs = Math.max(0, Math.min(600, MIN_DELAY_MS) - (Date.now() - lastCallAt));
      if (waitMs > 0) await sleep(waitMs);
      lastCallAt = Date.now();
      try {
        return await embedder.embedQuery(text);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isRetryable = msg.includes('429') || msg.includes('503') || msg.includes('RESOURCE_EXHAUSTED');
        if (!isRetryable || attempt === MAX_RETRIES) throw err;
        const backoffMs = Math.min(20_000, 1500 * Math.pow(2, attempt));
        await sleep(backoffMs);
      }
    }
    throw new Error('Exhausted embedding retries');
  };

  const resultPromise = queueChain.then(task, task);
  queueChain = resultPromise.catch(() => undefined);
  return resultPromise;
}
