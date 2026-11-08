/** Authenticate with the first JSON frame, never a token in the URL. */
export const voiceProtocol = {
  path: "/voice/stream",
  sampleRate: 16_000,
  channels: 1,
  sampleWidthBytes: 2,
  encoding: "pcm_s16le",
  maxChunkBytes: 32_000,
  maxUtteranceBytes: 960_000,
  maxUtteranceSeconds: 30,
  tokenTtlSeconds: 60,
} as const;
