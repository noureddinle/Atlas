import { createHash } from "node:crypto";
import {
  ChatGrantScopeSchema,
  type ChatRunProgressEvent,
  ChatRunProgressEventSchema,
  ResourceChangeNotificationSchema,
} from "@software/contract";
import { AppError } from "@software/shared";
import type { Redis } from "ioredis";
import type { z } from "zod";
import { resourceChangeRedisChannel } from "../../notifications/channel.js";
import { assertArgument, assertPositiveInteger } from "../../shared/errors.js";
import type { ChatProgressEncryption } from "./encrypt.js";

const TargetSchema = ChatGrantScopeSchema.extend(
  ChatRunProgressEventSchema.shape.data.pick({
    chatRunId: true,
    attempt: true,
  }).shape,
);

export type ChatProgressTarget = z.infer<typeof TargetSchema>;

const MAX_CIPHERTEXT_CHARS = 256 * 1024;

const WRITE_LUA = `
local sequence = tonumber(ARGV[1])
local current = tonumber(redis.call('HGET', KEYS[1], 'sequence'))
if current and current >= sequence then
  return 0
end
redis.call('HSET', KEYS[1], 'sequence', ARGV[1], 'ciphertext', ARGV[2])
redis.call('PEXPIRE', KEYS[1], ARGV[3])
redis.call('PUBLISH', ARGV[4], ARGV[5])
return 1
`;

const WRITE_SHA = createHash("sha1").update(WRITE_LUA).digest("hex");

function key(target: ChatProgressTarget): string {
  return [
    // Retain the versioned cache namespace so in-flight progress survives the rename.
    "assistant",
    "progress",
    "v1",
    target.merchantId.toLowerCase(),
    target.mode,
    target.chatRunId.toLowerCase(),
    target.userId.toLowerCase(),
    target.sessionId.toLowerCase(),
    String(target.attempt),
  ].join(":");
}

export interface ChatProgressStoreOptions {
  client: Pick<Redis, "evalsha" | "eval" | "hmget" | "del" | "options">;
  encryption: ChatProgressEncryption;

  /** Idle expiry. Defaults to one minute, capped at five minutes. */
  ttlMs?: number;
}

/** Callers authorize and select the current attempt in PostgreSQL. */
export function createChatProgressStore({
  client,
  encryption,
  ttlMs = 60_000,
}: ChatProgressStoreOptions) {
  assertPositiveInteger(ttlMs, "ttlMs");
  assertArgument(ttlMs <= 300_000, "ttlMs must be at most 300000");

  async function write(input: ChatProgressTarget, value: ChatRunProgressEvent): Promise<boolean> {
    try {
      const target = TargetSchema.parse(input);
      const event = ChatRunProgressEventSchema.parse(value);
      const binding = { ...target, sequence: event.data.sequence };
      const ciphertext = await encryption.encrypt(binding, event);

      if (!ciphertext || ciphertext.length > MAX_CIPHERTEXT_CHARS) {
        throw new Error("Invalid chat progress ciphertext.");
      }

      const args = [
        key(target),
        binding.sequence,
        ciphertext,
        ttlMs,
        resourceChangeRedisChannel(client.options),
        JSON.stringify(
          ResourceChangeNotificationSchema.parse({
            version: 1,
            resource: "chat_run",
            merchantId: target.merchantId.toLowerCase(),
            mode: target.mode,
            resourceId: target.chatRunId.toLowerCase(),
          }),
        ),
      ] as const;

      let reply: unknown;

      try {
        reply = await client.evalsha(WRITE_SHA, 1, ...args);
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes("NOSCRIPT")) {
          throw error;
        }

        reply = await client.eval(WRITE_LUA, 1, ...args);
      }

      if (reply !== 0 && reply !== 1) {
        throw new Error("Unexpected chat progress write response.");
      }

      return reply === 1;
    } catch {
      throw new AppError("service_unavailable", "Chat progress is temporarily unavailable.");
    }
  }

  async function read(input: ChatProgressTarget): Promise<ChatRunProgressEvent | null> {
    try {
      const target = TargetSchema.parse(input);
      const [rawSequence, ciphertext] = await client.hmget(key(target), "sequence", "ciphertext");

      if (rawSequence === null && ciphertext === null) return null;

      if (
        typeof rawSequence !== "string" ||
        typeof ciphertext !== "string" ||
        !ciphertext ||
        ciphertext.length > MAX_CIPHERTEXT_CHARS
      ) {
        throw new Error("Invalid chat progress state.");
      }

      const sequence = ChatRunProgressEventSchema.shape.data.shape.sequence.parse(
        Number(rawSequence),
      );

      if (String(sequence) !== rawSequence) {
        throw new Error("Invalid chat progress sequence.");
      }

      return await encryption.decrypt({ ...target, sequence }, ciphertext);
    } catch {
      throw new AppError("service_unavailable", "Chat progress is temporarily unavailable.");
    }
  }

  async function remove(input: ChatProgressTarget): Promise<void> {
    try {
      const target = TargetSchema.parse(input);
      await client.del(key(target));
    } catch {
      throw new AppError("service_unavailable", "Chat progress is temporarily unavailable.");
    }
  }

  return { write, read, remove };
}

export type ChatProgressStore = ReturnType<typeof createChatProgressStore>;
