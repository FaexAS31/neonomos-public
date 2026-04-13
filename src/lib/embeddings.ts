import "server-only";
import OpenAI from "openai";
import { createHash } from "crypto";
import { prisma } from "@/lib/db";

let _openai: OpenAI | null = null;

function getOpenAI() {
  if (!_openai) {
    _openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return _openai;
}

// ---------------------------------------------------------------------------
// In-memory L1 cache (fast, lost on cold start)
// ---------------------------------------------------------------------------

const memCache = new Map<string, { embedding: number[]; ts: number }>();
const MEM_MAX = 200;
const MEM_TTL = 30 * 60 * 1000; // 30 min

// ---------------------------------------------------------------------------
// Postgres L2 cache (persistent, 24h TTL)
// ---------------------------------------------------------------------------

const PG_TTL_HOURS = 24;

const EMBEDDING_MODEL = "text-embedding-3-small";

function queryHash(text: string): string {
  // Include model name in hash so cache is invalidated on model change
  return createHash("sha256")
    .update(`${EMBEDDING_MODEL}:${text.trim().toLowerCase()}`)
    .digest("hex");
}

async function getFromPgCache(hash: string): Promise<number[] | null> {
  try {
    const rows = await prisma.$queryRawUnsafe<
      { embedding: string }[]
    >(
      `SELECT embedding::text FROM embedding_cache
       WHERE query_hash = $1
         AND created_at > now() - interval '${PG_TTL_HOURS} hours'`,
      hash
    );
    if (rows.length === 0) return null;
    // Postgres returns vector as "[0.1,0.2,...]" string
    return JSON.parse(rows[0].embedding) as number[];
  } catch {
    return null;
  }
}

async function saveToPgCache(
  hash: string,
  embedding: number[]
): Promise<void> {
  try {
    const vectorStr = `[${embedding.join(",")}]`;
    await prisma.$queryRawUnsafe(
      `INSERT INTO embedding_cache (query_hash, embedding)
       VALUES ($1, $2::vector)
       ON CONFLICT (query_hash) DO UPDATE SET
         embedding = EXCLUDED.embedding,
         created_at = now()`,
      hash,
      vectorStr
    );
  } catch {
    // Non-critical — cache miss next time is fine
  }
}

/**
 * Delete expired entries from the Postgres embedding cache.
 * Call periodically (e.g., from a cron endpoint or after search).
 */
export async function cleanupEmbeddingCache(): Promise<number> {
  try {
    const result = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
      `WITH deleted AS (
         DELETE FROM embedding_cache
         WHERE created_at < now() - interval '${PG_TTL_HOURS} hours'
         RETURNING 1
       ) SELECT count(*)::bigint as count FROM deleted`
    );
    return Number(result[0]?.count ?? 0);
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Check if OpenAI embedding generation is available.
 * Returns true only if OPENAI_API_KEY is configured.
 */
export function isEmbeddingAvailable(): boolean {
  return !!process.env.OPENAI_API_KEY;
}

/**
 * Generate embedding for a text using OpenAI text-embedding-3-small.
 * Returns a 1536-dimensional vector.
 *
 * Cache layers: L1 in-memory (30min) → L2 Postgres (24h) → OpenAI API
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const normalizedKey = text.trim().toLowerCase();
  const hash = queryHash(normalizedKey);

  // L1: in-memory
  const memHit = memCache.get(hash);
  if (memHit && Date.now() - memHit.ts < MEM_TTL) {
    return memHit.embedding;
  }

  // L2: Postgres
  const pgHit = await getFromPgCache(hash);
  if (pgHit) {
    // Promote to L1
    if (memCache.size >= MEM_MAX) {
      const oldest = memCache.keys().next().value!;
      memCache.delete(oldest);
    }
    memCache.set(hash, { embedding: pgHit, ts: Date.now() });
    return pgHit;
  }

  // L3: OpenAI API
  const response = await getOpenAI().embeddings.create({
    model: EMBEDDING_MODEL,
    input: text,
  });

  const embedding = response.data[0].embedding;

  // Save to both caches
  if (memCache.size >= MEM_MAX) {
    const oldest = memCache.keys().next().value!;
    memCache.delete(oldest);
  }
  memCache.set(hash, { embedding, ts: Date.now() });
  saveToPgCache(hash, embedding); // fire-and-forget

  return embedding;
}

/**
 * Generate embeddings for multiple texts in batch.
 * OpenAI supports up to 2048 inputs per request.
 */
export async function generateEmbeddings(
  texts: string[]
): Promise<number[][]> {
  const batchSize = 100;
  const allEmbeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const response = await getOpenAI().embeddings.create({
      model: EMBEDDING_MODEL,
      input: batch,
    });

    const embeddings = response.data
      .sort((a, b) => a.index - b.index)
      .map((d) => d.embedding);

    allEmbeddings.push(...embeddings);
  }

  return allEmbeddings;
}
