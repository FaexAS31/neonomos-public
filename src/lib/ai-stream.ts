import "server-only";
import OpenAI from "openai";

let _openai: OpenAI | null = null;

function getOpenAI() {
  if (!_openai) {
    _openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return _openai;
}

const AI_MODEL = "gpt-4o-mini";

export { AI_MODEL };

/**
 * Create a streaming chat completion and return as SSE-compatible ReadableStream.
 * Passes the request signal to abort the OpenAI call when the client disconnects.
 * On completion, calls `onDone` with the full concatenated text and token count.
 */
export function createAIStream(
  messages: OpenAI.Chat.ChatCompletionMessageParam[],
  opts?: {
    onDone?: (text: string, tokenCount: number) => void | Promise<void>;
    signal?: AbortSignal;
  }
): ReadableStream {
  const encoder = new TextEncoder();

  return new ReadableStream({
    async start(controller) {
      let fullText = "";
      let tokenCount = 0;

      try {
        const stream = await getOpenAI().chat.completions.create({
          model: AI_MODEL,
          messages,
          stream: true,
          stream_options: { include_usage: true },
          max_tokens: 2000,
          temperature: 0.3,
        });

        // Abort the OpenAI stream when client disconnects
        if (opts?.signal) {
          opts.signal.addEventListener("abort", () => {
            stream.controller.abort();
          }, { once: true });
        }

        for await (const chunk of stream) {
          // Stop if client disconnected
          if (opts?.signal?.aborted) break;

          const delta = chunk.choices[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ text: delta })}\n\n`)
            );
          }

          if (chunk.usage) {
            tokenCount = chunk.usage.total_tokens;
          }
        }

        if (!opts?.signal?.aborted) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`)
          );

          if (opts?.onDone) {
            try {
              await opts.onDone(fullText, tokenCount);
            } catch (e) {
              console.error("[ai-stream] onDone error:", e);
            }
          }
        }
      } catch (error) {
        // Ignore abort errors — client just disconnected
        if (error instanceof Error && error.name === "AbortError") return;

        const message =
          error instanceof Error ? error.message : "Error de IA";
        try {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ error: message })}\n\n`
            )
          );
        } catch {
          // Controller already closed
        }
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed
        }
      }
    },
  });
}
