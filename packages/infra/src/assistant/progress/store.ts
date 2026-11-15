import { createHash } from "node:crypto";
import {
  AssistantGrantScopeSchema,
  type AssistantJobProgressEvent,
  AssistantJobProgressEventSchema,
  ResourceChangeNotificationSchema,
} from "@software/contract";
import { AppError } from "@software/shared";
import type { Redis } from "ioredis";
import type { z } from "zod";
import { resourceChangeRedisChannel } from "../../notifications/channel.js";
import { assertArgument, assertPositiveInteger } from "../../shared/errors.js";
import type { AssistantProgressEncryption } from "./encrypt.js";

const TargetSchema = AssistantGrantScopeSchema.extend(
  AssistantJobProgressEventSchema.shape.data.pick({
    assistantJobId: true,
    attempt: true,
  }).shape,
);

export type AssistantProgressTarget = z.infer<typeof TargetSchema>;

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

function key(target: AssistantProgressTarget): string {
  return [
    "assistant",
    "progress",
    "v1",
    target.merchantId.toLowerCase(),
    target.mode,
    target.assistantJobId.toLowerCase(),
    target.userId.toLowerCase(),
    target.sessionId.toLowerCase(),
    String(target.attempt),
  ].join(":");
}

export interface AssistantProgressStoreOptions {
  client: Pick<Redis, "evalsha" | "eval" | "hmget" | "del" | "options">;
  encryption: AssistantProgressEncryption;

  /** Idle expiry. Defaults to one minute, capped at five minutes. */
  ttlMs?: number;
}

/** Callers authorize and select the current attempt in PostgreSQL. */
export function createAssistantProgressStore({
  client,
  encryption,
  ttlMs = 60_000,
}: AssistantProgressStoreOptions) {
  assertPositiveInteger(ttlMs, "ttlMs");
  assertArgument(ttlMs <= 300_000, "ttlMs must be at most 300000");

  async function write(
    input: AssistantProgressTarget,
    value: AssistantJobProgressEvent,
  ): Promise<boolean> {
    try {
      const target = TargetSchema.parse(input);
      const event = AssistantJobProgressEventSchema.parse(value);
      const binding = { ...target, sequence: event.data.sequence };
      const ciphertext = await encryption.encrypt(binding, event);

      if (!ciphertext || ciphertext.length > MAX_CIPHERTEXT_CHARS) {
        throw new Error("Invalid assistant progress ciphertext.");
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
            resource: "assistant_job",
            merchantId: target.merchantId.toLowerCase(),
            mode: target.mode,
            resourceId: target.assistantJobId.toLowerCase(),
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
        throw new Error("Unexpected assistant progress write response.");
      }

      return reply === 1;
    } catch {
      throw new AppError("service_unavailable", "Assistant progress is temporarily unavailable.");
    }
  }

  async function read(input: AssistantProgressTarget): Promise<AssistantJobProgressEvent | null> {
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
        throw new Error("Invalid assistant progress state.");
      }

      const sequence = AssistantJobProgressEventSchema.shape.data.shape.sequence.parse(
        Number(rawSequence),
      );

      if (String(sequence) !== rawSequence) {
        throw new Error("Invalid assistant progress sequence.");
      }

      return await encryption.decrypt({ ...target, sequence }, ciphertext);
    } catch {
      throw new AppError("service_unavailable", "Assistant progress is temporarily unavailable.");
    }
  }

  async function remove(input: AssistantProgressTarget): Promise<void> {
    try {
      const target = TargetSchema.parse(input);
      await client.del(key(target));
    } catch {
      throw new AppError("service_unavailable", "Assistant progress is temporarily unavailable.");
    }
  }

  return { write, read, remove };
}

export type AssistantProgressStore = ReturnType<typeof createAssistantProgressStore>;
