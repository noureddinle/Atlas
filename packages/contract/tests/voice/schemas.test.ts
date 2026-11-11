import { expect, it } from "vitest";
import { voiceProtocol } from "../../src/voice/protocol.js";
import {
  VoiceAuthenticationEventSchema,
  VoiceClientEventSchema,
  VoiceServerEventSchema,
} from "../../src/voice/schemas.js";

it("matches Python voice control field names and the existing PCM transport", () => {
  for (const event of [
    { type: "start", turn_id: "synthetic-turn", language: "ary" },
    { type: "commit", turn_id: "synthetic-turn" },
    { type: "cancel", turn_id: "synthetic-turn" },
  ])
    expect(VoiceClientEventSchema.parse(event)).toEqual(event);
  expect(
    VoiceClientEventSchema.safeParse({ type: "start", turnId: "synthetic-turn" }).success,
  ).toBe(false);
  expect(
    VoiceClientEventSchema.safeParse({
      type: "start",
      turn_id: "synthetic-turn",
      merchant_id: "spoofed",
    }).success,
  ).toBe(false);
  expect(
    VoiceAuthenticationEventSchema.safeParse({
      type: "authenticate",
      token: "synthetic.token.value",
    }).success,
  ).toBe(true);
  expect(voiceProtocol).toMatchObject({
    sampleRate: 16000,
    sampleWidthBytes: 2,
    channels: 1,
    maxChunkBytes: 32000,
    maxUtteranceBytes: 960000,
  });
});

it("validates all server events without exposing an action-execution event", () => {
  const turn_id = "synthetic-turn";
  for (const event of [
    { type: "started", turn_id },
    { type: "transcript", turn_id, text: "Hello" },
    { type: "reply_delta", turn_id, text: "Hi" },
    { type: "reply_done", turn_id, reply: "Hi", citations: [], actions: [] },
    { type: "cancelled", turn_id },
    { type: "error", turn_id: null, code: "invalid_audio", message: "Invalid recording" },
  ])
    expect(VoiceServerEventSchema.parse(event)).toEqual(event);
  expect(VoiceServerEventSchema.safeParse({ type: "execute", amountMinor: "100" }).success).toBe(
    false,
  );
});
