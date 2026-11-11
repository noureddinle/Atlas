import { describe, expect, it } from "vitest";
import { generateWebhookSecret, signWebhook, verifyWebhook } from "../src/index.js";

const payload = JSON.stringify({
  type: "payment.succeeded",
  data: { id: "pay_123", amount: 25000 },
});

describe("webhook signatures", () => {
  const secret = generateWebhookSecret();
  const now = 1_731_000_000;

  it("generates prefixed secrets", () => {
    expect(secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
  });

  it("signs and verifies", () => {
    const { header } = signWebhook({ payload, secrets: secret, timestamp: now });
    expect(header).toMatch(/^t=1731000000,v1=[0-9a-f]{64}$/);
    expect(verifyWebhook({ payload, header, secrets: secret, now })).toEqual({
      valid: true,
      timestamp: now,
    });
  });

  it("rejects a modified body", () => {
    const { header } = signWebhook({ payload, secrets: secret, timestamp: now });
    const res = verifyWebhook({
      payload: payload.replace("25000", "99999"),
      header,
      secrets: secret,
      now,
    });
    expect(res).toEqual({ valid: false, reason: "NO_MATCHING_SIGNATURE" });
  });

  it("rejects the wrong secret", () => {
    const { header } = signWebhook({ payload, secrets: secret, timestamp: now });
    expect(verifyWebhook({ payload, header, secrets: generateWebhookSecret(), now }).valid).toBe(
      false,
    );
  });

  it("rejects old or future timestamps (replay protection)", () => {
    const { header } = signWebhook({ payload, secrets: secret, timestamp: now });
    expect(verifyWebhook({ payload, header, secrets: secret, now: now + 301 })).toEqual({
      valid: false,
      reason: "TIMESTAMP_OUT_OF_RANGE",
    });
    expect(verifyWebhook({ payload, header, secrets: secret, now: now - 301 }).valid).toBe(false);
    expect(verifyWebhook({ payload, header, secrets: secret, now: now + 300 }).valid).toBe(true);
  });

  it("supports secret rotation on both sides", () => {
    const oldSecret = generateWebhookSecret();
    const newSecret = generateWebhookSecret();
    // sender signs with both during rotation
    const { header } = signWebhook({ payload, secrets: [newSecret, oldSecret], timestamp: now });
    expect(header.split(",")).toHaveLength(3);
    expect(verifyWebhook({ payload, header, secrets: oldSecret, now }).valid).toBe(true);
    expect(verifyWebhook({ payload, header, secrets: newSecret, now }).valid).toBe(true);
    // receiver accepts any of its known secrets
    const single = signWebhook({ payload, secrets: oldSecret, timestamp: now });
    expect(
      verifyWebhook({ payload, header: single.header, secrets: [newSecret, oldSecret], now }).valid,
    ).toBe(true);
  });

  it.each([
    undefined,
    "",
    "garbage",
    "t=abc,v1=00",
    "v1=" + "a".repeat(64),
    "t=1731000000",
    "t=1,t=2,v1=" + "a".repeat(64),
  ])("rejects malformed header %s", (header) => {
    expect(verifyWebhook({ payload, header, secrets: secret, now })).toEqual({
      valid: false,
      reason: "MALFORMED_HEADER",
    });
  });

  it("works with Buffer payloads identical to strings", () => {
    const { header } = signWebhook({ payload, secrets: secret, timestamp: now });
    expect(
      verifyWebhook({ payload: Buffer.from(payload), header, secrets: secret, now }).valid,
    ).toBe(true);
  });

  it("refuses tolerance / clock values that would disable replay protection", () => {
    const { header } = signWebhook({ payload, secrets: secret, timestamp: 1 });
    for (const toleranceSeconds of [Number.NaN, Infinity, -1, 0, 1.5, 86_400]) {
      expect(() =>
        verifyWebhook({ payload, header, secrets: secret, toleranceSeconds, now }),
      ).toThrow();
    }
    expect(() => verifyWebhook({ payload, header, secrets: secret, now: Number.NaN })).toThrow();
  });

  it("rejects weak secrets", () => {
    expect(() => signWebhook({ payload, secrets: "short" })).toThrow();
  });
});
