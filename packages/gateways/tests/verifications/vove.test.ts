import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createVoveProvider } from "../../src/adapters/vove/provider.js";
import { mapVoveStatus } from "../../src/adapters/vove/status.js";

const refId = "00000000-0000-4000-8000-000000000001";
const secretBytes = Buffer.alloc(32, 7);
const options = {
  apiKey: "synthetic-api-key",
  publicKey: "synthetic-public-key",
  webhookSecret: `whsec_${secretBytes.toString("base64")}`,
  apiUrl: "https://api.voveid.net",
  webUrl: "https://web.voveid.net",
  environment: "sandbox" as const,
};

describe("VOVE verification adapter", () => {
  it.each([
    ["open", "pending"],
    ["in-progress", "pending"],
    ["pending", "pending"],
    ["successful", "verified"],
    ["suspected", "in_review"],
    ["new_unknown_status", null],
  ] as const)("maps personal status %s to %s", (status, expected) => {
    expect(mapVoveStatus("kyc", status)).toBe(expected);
  });
  it("keeps completed KYB evidence separate from personal verification", () => {
    expect(mapVoveStatus("kyb", "COMPLETED")).toBe("completed");
    expect(mapVoveStatus("kyc", "COMPLETED")).toBeNull();
    expect(mapVoveStatus("kyb", "successful")).toBeNull();
  });
  it("uses the production configuration for both requests and hosted links", async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ success: true, token: "synthetic-production-token" })),
      );
    const provider = createVoveProvider({
      ...options,
      environment: "production",
      apiUrl: "https://api.voveid.com",
      webUrl: "https://web.voveid.com",
      fetch: send,
    });
    const link = await provider.createHostedLink(refId, "kyc");
    expect(provider.environment).toBe("production");
    expect(send.mock.calls[0]?.[0]).toBe("https://api.voveid.com/v2/sessions");
    expect(new URL(link.hostedUrl).origin).toBe("https://web.voveid.com");
    expect(new URL(link.hostedUrl).searchParams.get("environment")).toBe("Production");
  });
  it("creates a person session with a server key and a bounded token lifetime", async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ success: true, token: "synthetic-token" })));
    const provider = createVoveProvider({ ...options, fetch: send });
    const started = Date.now();
    const link = await provider.createHostedLink(refId, "kyc");
    expect(send.mock.calls[0]?.[0]).toBe("https://api.voveid.net/v2/sessions");
    expect(send.mock.calls[0]?.[1]).toMatchObject({
      method: "POST",
      redirect: "error",
      body: JSON.stringify({ refId }),
      headers: { "x-api-key": options.apiKey },
    });
    const url = new URL(link.hostedUrl);
    expect(url.origin).toBe("https://web.voveid.net");
    expect(url.searchParams.get("authToken")).toBe("synthetic-token");
    expect(url.searchParams.get("environment")).toBe("Sandbox");
    expect(link.expiresAt.getTime()).toBeGreaterThanOrEqual(started + 1800000);
  });
  it.each(["kyb", "kyc"] as const)(
    "rejects unsuccessful %s link responses even when a token is present",
    async (kind) => {
      const send = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response(JSON.stringify({ success: false, token: "synthetic-token" })),
        );
      const provider = createVoveProvider({ ...options, fetch: send });

      await expect(provider.createHostedLink(refId, kind)).rejects.toMatchObject({
        code: "invalid_response",
      });
      expect(send).toHaveBeenCalledTimes(1);
    },
  );
  it("rejects unsuccessful personal link renewals even when a token is present", async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ success: false, token: "synthetic-token" })),
      );
    const provider = createVoveProvider({ ...options, fetch: send });

    await expect(provider.renewHostedLink(refId, "kyc")).rejects.toMatchObject({
      code: "invalid_response",
    });
    expect(send).toHaveBeenCalledTimes(1);
  });
  describe.each([
    {
      label: "personal",
      kind: "kyc",
      resource: { refId, status: "successful" },
      expected: "verified",
    },
    {
      label: "business",
      kind: "kyb",
      resource: { refId, status: "COMPLETED" },
      expected: "completed",
    },
    {
      label: "wrapped business",
      kind: "kyb",
      resource: { case: { refId, status: "COMPLETED" } },
      expected: "completed",
    },
  ] as const)("$label evidence responses", ({ kind, resource, expected }) => {
    it("rejects explicit failure even when a completed status is present", async () => {
      const send = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(JSON.stringify({ ...resource, success: false })));
      const provider = createVoveProvider({ ...options, fetch: send });

      await expect(provider.getEvidence(refId, kind)).rejects.toMatchObject({
        code: "invalid_response",
      });
      expect(send).toHaveBeenCalledTimes(1);
    });
    it.each([true, undefined])("accepts valid evidence with success=%s", async (success) => {
      const send = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(JSON.stringify({ ...resource, success })));

      const evidence = await createVoveProvider({ ...options, fetch: send }).getEvidence(
        refId,
        kind,
      );

      expect(evidence).toMatchObject({ refId, status: expected, fixableReasons: [] });
      if (kind === "kyc") {
        expect(evidence.facts).toBeNull();
      } else {
        expect(evidence.facts).not.toBeNull();
        expect(Object.values(evidence.facts ?? {}).every((value) => value === null)).toBe(true);
      }
    });
  });
  it("keeps unconfirmed business facts unknown", async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ refId, status: "COMPLETED", companyActive: true })),
      );
    const result = await createVoveProvider({ ...options, fetch: send }).getEvidence(refId, "kyb");
    expect(result.status).toBe("completed");
    expect(Object.values(result.facts ?? {}).every((value) => value === null)).toBe(true);
  });
  it("does not recreate a business case after an uncertain submission", async () => {
    const send = vi.fn<typeof fetch>();
    const provider = createVoveProvider({ ...options, fetch: send });
    expect(await provider.recoverHostedLink(refId, "kyb")).toBeNull();
    await expect(provider.renewHostedLink(refId, "kyb")).rejects.toMatchObject({
      code: "renewal_unavailable",
    });
    expect(send).not.toHaveBeenCalled();
  });
  it("does not leak credential-bearing HTTP errors", async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("synthetic-token-and-private-data"));
    await expect(
      createVoveProvider({ ...options, fetch: send }).createHostedLink(refId, "kyc"),
    ).rejects.toMatchObject({ message: "Verification provider unavailable", code: "unavailable" });
  });
  it("verifies original signed bytes and rejects altered or missing signatures", () => {
    const provider = createVoveProvider(options);
    const body = Buffer.from(JSON.stringify({ refId, status: "successful" }));
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const id = "msg_synthetic_1";
    const signature = createHmac("sha256", secretBytes)
      .update(`${id}.${timestamp}.${body.toString()}`)
      .digest("base64");
    const headers = {
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": `v1,${signature}`,
    };
    expect(provider.verifyWebhook(body, headers)).toEqual({ refId, eventId: id });
    expect(() => provider.verifyWebhook(Buffer.from(`${body.toString()} `), headers)).toThrow();
    expect(() => provider.verifyWebhook(body, {})).toThrow();
  });
});
