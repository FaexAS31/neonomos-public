"""
OpenAI embedding generation.

Matches the existing app's embedding format:
  - Model: text-embedding-3-small (1536 dimensions)
  - Input text: "Articulo {N}. {content}"
  - Batch size: 100 (matching seed.ts)

Long texts (>8191 tokens) are split into chunks, embedded separately,
and averaged into a single vector — no information is lost.
"""

import math

from openai import AsyncOpenAI

from src.config.settings import ScraperSettings
from src.utils.logging import get_logger

log = get_logger(__name__)

# text-embedding-3-small max: 8191 tokens.
# Spanish ≈ 1 token per 3.5 chars. Safe chunk size: 7000 tokens ≈ 24,500 chars.
# Use 20,000 chars per chunk for comfortable margin.
CHUNK_MAX_CHARS = 20000


def _chunk_text(text: str) -> list[str]:
    """Split text into chunks that fit within the token limit.
    Splits on paragraph boundaries when possible."""
    if len(text) <= CHUNK_MAX_CHARS:
        return [text]

    chunks: list[str] = []
    remaining = text

    while remaining:
        if len(remaining) <= CHUNK_MAX_CHARS:
            chunks.append(remaining)
            break

        # Try to split at a paragraph boundary
        split_at = remaining.rfind("\n\n", 0, CHUNK_MAX_CHARS)
        if split_at < CHUNK_MAX_CHARS // 2:
            # No good paragraph break — split at sentence boundary
            split_at = remaining.rfind(". ", 0, CHUNK_MAX_CHARS)
        if split_at < CHUNK_MAX_CHARS // 2:
            # No good sentence break — hard split
            split_at = CHUNK_MAX_CHARS

        chunks.append(remaining[: split_at + 1])
        remaining = remaining[split_at + 1 :].lstrip()

    return chunks


def _average_embeddings(embeddings: list[list[float]]) -> list[float]:
    """Average multiple embedding vectors into one (L2-normalized)."""
    n = len(embeddings)
    dim = len(embeddings[0])
    avg = [0.0] * dim

    for emb in embeddings:
        for i in range(dim):
            avg[i] += emb[i]

    # Normalize to unit vector
    magnitude = math.sqrt(sum(x * x for x in avg))
    if magnitude > 0:
        avg = [x / magnitude for x in avg]

    return avg


class EmbeddingClient:
    """Generates embeddings via OpenAI API in batches."""

    def __init__(self, settings: ScraperSettings):
        self.client = AsyncOpenAI(api_key=settings.openai_api_key)
        self.model = settings.embedding_model
        self.batch_size = settings.embedding_batch_size

    async def _embed_single_batch(self, texts: list[str]) -> list[list[float] | None]:
        """Call OpenAI embeddings API for a single batch of short texts.

        Returns None for texts that failed to embed (instead of crashing the pipeline).
        """
        import asyncio

        max_retries = 3
        for attempt in range(max_retries):
            try:
                response = await self.client.embeddings.create(
                    model=self.model,
                    input=texts,
                )
                sorted_data = sorted(response.data, key=lambda d: d.index)
                return [d.embedding for d in sorted_data]
            except Exception as e:
                if attempt < max_retries - 1:
                    delay = 2 ** attempt * 5  # 5s, 10s, 20s
                    log.warning(
                        "embedding_batch_retry",
                        attempt=attempt + 1,
                        error=str(e)[:200],
                        delay=delay,
                    )
                    await asyncio.sleep(delay)
                else:
                    log.error(
                        "embedding_batch_failed",
                        attempts=max_retries,
                        error=str(e)[:200],
                        batch_size=len(texts),
                    )
                    # Return None for each text in the failed batch
                    return [None] * len(texts)

    async def generate_batch(self, texts: list[str]) -> list[list[float] | None]:
        """Generate embeddings in batches.

        Long texts are automatically chunked, embedded separately,
        and averaged into a single vector — no information is lost.

        Returns None for texts that failed to embed (instead of crashing the pipeline).
        """
        # Separate short texts (direct) from long texts (need chunking)
        short_texts: list[tuple[int, str]] = []  # (original_index, text)
        long_texts: list[tuple[int, list[str]]] = []  # (original_index, chunks)

        for idx, text in enumerate(texts):
            chunks = _chunk_text(text)
            if len(chunks) == 1:
                short_texts.append((idx, chunks[0]))
            else:
                long_texts.append((idx, chunks))
                log.info(
                    "chunking_long_text",
                    index=idx,
                    chars=len(text),
                    chunks=len(chunks),
                )

        # Results array (indexed by original position)
        results: dict[int, list[float] | None] = {}

        # Process short texts in batches
        short_only = [t for _, t in short_texts]
        for i in range(0, len(short_only), self.batch_size):
            batch = short_only[i : i + self.batch_size]
            log.info(
                "generating_embeddings",
                batch_start=i,
                batch_size=len(batch),
                total=len(texts),
            )
            embeddings = await self._embed_single_batch(batch)
            for j, emb in enumerate(embeddings):
                orig_idx = short_texts[i + j][0]
                results[orig_idx] = emb

        # Process long texts: embed each chunk, then average
        for orig_idx, chunks in long_texts:
            chunk_embeddings: list[list[float]] = []
            failed_chunks = False
            for ci in range(0, len(chunks), self.batch_size):
                batch = chunks[ci : ci + self.batch_size]
                embs = await self._embed_single_batch(batch)
                for emb in embs:
                    if emb is None:
                        failed_chunks = True
                    else:
                        chunk_embeddings.append(emb)
            if failed_chunks or not chunk_embeddings:
                results[orig_idx] = None
                log.warning("long_text_embedding_failed", index=orig_idx)
            else:
                results[orig_idx] = _average_embeddings(chunk_embeddings)

        # Log summary of failures
        failed_count = sum(1 for v in results.values() if v is None)
        if failed_count > 0:
            log.warning(
                "embedding_failures_summary",
                failed=failed_count,
                total=len(texts),
            )

        # Return in original order
        return [results[i] for i in range(len(texts))]
