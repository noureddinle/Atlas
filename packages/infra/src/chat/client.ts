import {
  type ChatBody,
  type ChatGenerationCompleteEvent,
  type ChatGenerationDeltaEvent,
  ChatResponseSchema,
  type ChatScope,
  type Locale,
  VoiceTokenResponseSchema,
} from "@software/contract";
import { AppError } from "@software/shared";
import type { z } from "zod";
import { readChatGenerationEvents } from "./stream.js";

const MAX_RESPONSE_BYTES = 256 * 1024;

async function readJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();

  if (!reader) {
    throw new Error("Missing chat response body.");
  }

  const chunks: Uint8Array[] = [];
  let size = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      size += value.byteLength;

      if (size > MAX_RESPONSE_BYTES) {
        throw new Error("Chat response exceeds the size limit.");
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function createChatClient(config: { AI_SERVICE_URL: string; AI_SERVICE_SECRET: string }) {
  const baseUrl = new URL(config.AI_SERVICE_URL);

  if (baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) {
    throw new Error("AI_SERVICE_URL must not contain credentials, a query, or a fragment.");
  }

  baseUrl.pathname = `${baseUrl.pathname.replace(/\/+$/, "")}/`;

  async function post<T>(
    path: "internal/chat" | "internal/voice-token",
    body: unknown,
    schema: z.ZodType<T>,
    expectedStatus: 200 | 201,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<T> {
    const deadline = AbortSignal.timeout(timeoutMs);
    let response: Response | undefined;

    try {
      response = await fetch(new URL(path, baseUrl), {
        method: "POST",
        redirect: "error",
        signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Internal-Secret": config.AI_SERVICE_SECRET,
        },
        body: JSON.stringify(body),
      });

      if (response.status === 403) {
        throw new AppError("forbidden", "Chat access is no longer available.");
      }

      if (response.status !== expectedStatus) {
        throw new Error("Unexpected chat response status.");
      }

      const result = schema.safeParse(await readJson(response));

      if (!result.success) {
        throw new Error("Invalid chat response.");
      }

      return result.data;
    } catch (error) {
      if (error instanceof AppError) throw error;

      throw new AppError("service_unavailable", "Chat service is temporarily unavailable.");
    } finally {
      await response?.body?.cancel().catch(() => undefined);
    }
  }

  function chat(scope: ChatScope, input: ChatBody, signal?: AbortSignal) {
    return post(
      "internal/chat",
      {
        scope,
        message: input.message,
        locale: input.locale ?? "en",
        history: input.history ?? [],
      },
      ChatResponseSchema,
      200,
      150_000,
      signal,
    );
  }

  async function* streamChat(
    scope: ChatScope,
    input: ChatBody,
    options: {
      workload?: "interactive" | "background";
      signal?: AbortSignal;
    } = {},
  ): AsyncGenerator<ChatGenerationDeltaEvent | ChatGenerationCompleteEvent> {
    const cancellation = new AbortController();
    const signals = [cancellation.signal, AbortSignal.timeout(150_000)];

    if (options.signal) signals.push(options.signal);

    const signal = AbortSignal.any(signals);
    let response: Response | undefined;
    let replyChars = 0;

    try {
      response = await fetch(new URL("internal/chat/stream", baseUrl), {
        method: "POST",
        redirect: "error",
        signal,
        headers: {
          Accept: "text/event-stream",
          "Content-Type": "application/json",
          "X-Internal-Secret": config.AI_SERVICE_SECRET,
          "X-Chat-Workload": options.workload ?? "interactive",
        },
        body: JSON.stringify({
          scope,
          message: input.message,
          locale: input.locale ?? "en",
          history: input.history ?? [],
        }),
      });

      if (response.status === 403) {
        throw new AppError("forbidden", "Chat access is no longer available.");
      }

      const contentType = response.headers.get("content-type");
      const mediaType = contentType?.split(";")[0]?.trim().toLowerCase();

      if (response.status !== 200 || mediaType !== "text/event-stream" || !response.body) {
        throw new Error("Unexpected chat stream response.");
      }

      for await (const event of readChatGenerationEvents(response.body)) {
        signal.throwIfAborted();

        if (event.type === "chat.reply.error") {
          if (event.data.code === "access_denied") {
            throw new AppError("forbidden", "Chat access is no longer available.");
          }

          throw new AppError("service_unavailable", "Chat service is temporarily unavailable.");
        }

        if (event.type === "chat.reply.delta") {
          replyChars += event.data.text.length;

          if (replyChars > 16_000) {
            throw new Error("Chat reply exceeds the size limit.");
          }
        }

        yield event;

        if (event.type === "chat.reply.complete") return;
      }

      throw new Error("Chat stream ended before completion.");
    } catch (error) {
      if (error instanceof AppError) throw error;

      throw new AppError("service_unavailable", "Chat service is temporarily unavailable.");
    } finally {
      cancellation.abort();
      await response?.body?.cancel().catch(() => undefined);
    }
  }

  function createVoiceToken(scope: ChatScope, locale: Locale = "en", signal?: AbortSignal) {
    return post(
      "internal/voice-token",
      { scope, locale },
      VoiceTokenResponseSchema,
      201,
      10_000,
      signal,
    );
  }

  return { chat, createVoiceToken, streamChat };
}

export type ChatClient = ReturnType<typeof createChatClient>;
