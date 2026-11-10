import type { Config } from "@software/config";
import {
  AssistantChatResponseSchema,
  VoiceTokenResponseSchema,
  type AssistantChatBody,
  type EnvironmentMode,
  type Locale,
} from "@software/contract";
import { AppError } from "@software/shared";
import type { z } from "zod";

export interface AssistantScope {
  userId: string;
  merchantId: string;
  mode: EnvironmentMode;
  toolToken: string;
}

const MAX_RESPONSE_BYTES = 256 * 1024;

async function readJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();

  if (!reader) {
    throw new Error("Missing assistant response body.");
  }

  const chunks: Uint8Array[] = [];
  let size = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      size += value.byteLength;

      if (size > MAX_RESPONSE_BYTES) {
        throw new Error("Assistant response exceeds the size limit.");
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function createAssistantClient(
  config: Pick<Config, "AI_SERVICE_URL" | "AI_SERVICE_SECRET">,
) {
  const baseUrl = new URL(config.AI_SERVICE_URL);

  if (
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.search ||
    baseUrl.hash
  ) {
    throw new Error(
      "AI_SERVICE_URL must not contain credentials, a query, or a fragment.",
    );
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
        signal: signal
          ? AbortSignal.any([signal, deadline])
          : deadline,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Internal-Secret": config.AI_SERVICE_SECRET,
        },
        body: JSON.stringify(body),
      });

      if (response.status === 403) {
        throw new AppError(
          "forbidden",
          "Assistant access is no longer available.",
        );
      }

      if (response.status !== expectedStatus) {
        throw new Error("Unexpected assistant response status.");
      }

      const result = schema.safeParse(await readJson(response));

      if (!result.success) {
        throw new Error("Invalid assistant response.");
      }

      return result.data;
    } catch (error) {
      if (error instanceof AppError) throw error;

      throw new AppError(
        "service_unavailable",
        "Assistant service is temporarily unavailable.",
      );
    } finally {
      await response?.body?.cancel().catch(() => undefined);
    }
  }

  function chat(
    scope: AssistantScope,
    input: AssistantChatBody,
    signal?: AbortSignal,
  ) {
    return post(
      "internal/chat",
      {
        scope,
        message: input.message,
        locale: input.locale ?? "en",
        history: input.history ?? [],
      },
      AssistantChatResponseSchema,
      200,
      150_000,
      signal,
    );
  }

  function createVoiceToken(
    scope: AssistantScope,
    locale: Locale = "en",
    signal?: AbortSignal,
  ) {
    return post(
      "internal/voice-token",
      { scope, locale },
      VoiceTokenResponseSchema,
      201,
      10_000,
      signal,
    );
  }

  return { chat, createVoiceToken };
}

export type AssistantClient = ReturnType<
  typeof createAssistantClient
>;