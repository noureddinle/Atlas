import { sha256 } from "@software/crypto";
import type { CheckoutScope, DatabaseClient, PublicCheckoutSession } from "@software/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "../../../src/middleware/index.js";
import {
  createCheckoutPublicService,
  createCheckoutStreamReadService,
} from "../../../src/modules/checkout/public.js";

const mocks = vi.hoisted(() => ({ view: vi.fn() }));
vi.mock("@software/db", async (original) => ({
  ...(await original<typeof import("@software/db")>()),
  findPublicCheckoutSessionByTokenHash: mocks.view,
}));

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const otherId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const merchantId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000003";
const token = `checkout_${"x".repeat(43)}`;
const context: AuthContext = {
  principal: { kind: "checkout_token", checkoutSessionId: id, mode: "test" },
};
const session: PublicCheckoutSession & CheckoutScope = {
  id,
  merchant_id: merchantId,
  mode: "test",
  status: "redirected",
  amount_minor: 9_007_199_254_740_993n,
  subtotal_minor: 9_007_199_254_740_993n,
  discount_minor: 0n,
  tax_minor: 0n,
  inclusive_tax_minor: 0n,
  issuer_vat_status: "exempt",
  currency: "MAD",
  locale: "fr",
  merchant_display_name: "Synthetic Shop",
  merchant_logo_url: null,
  line_items: [
    {
      name: "Item",
      quantity: 1,
      unit_amount_minor: 9_007_199_254_740_993n,
      image_url: null,
      tax: null,
    },
  ],
  expires_at: new Date("2099-01-01T00:00:00.000Z"),
  completed_at: null,
  success_url: "https://shop.example.invalid/success",
  cancel_url: "https://shop.example.invalid/cancel",
  branding: {},
  customer_email: "private@example.invalid",
  customer_phone: "+212600000000",
  customer_name: "Private customer",
};
const db = {} as DatabaseClient;
const service = createCheckoutPublicService({ db });
const streamReader = createCheckoutStreamReadService({ db });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.view.mockResolvedValue(session);
});

describe("cancellable public checkout reads", () => {
  it("queries by token digest and returns only the public quote fields", async () => {
    const result = await service.publicGet(context, token, new AbortController().signal);
    expect(mocks.view).toHaveBeenCalledWith(db, sha256(token));
    expect(result.checkoutSession).toMatchObject({
      status: "redirected",
      amountMinor: "9007199254740993",
      subtotalMinor: "9007199254740993",
      issuerVatStatus: "exempt",
      merchantDisplayName: "Synthetic Shop",
    });
    for (const field of [
      "id",
      "mode",
      "merchantId",
      "paymentId",
      "customerEmail",
      "customer_email",
      "customer_phone",
      "customer_name",
      "successUrl",
      "branding",
      "checkoutToken",
    ]) {
      expect(result.checkoutSession).not.toHaveProperty(field);
    }
    expect(JSON.stringify(result)).not.toContain(token);
    expect(JSON.stringify(result)).not.toContain("private@example.invalid");
    expect(JSON.stringify(result)).not.toContain(merchantId);
    expect(Object.keys(result)).toEqual(["checkoutSession"]);
  });

  it("performs a fresh lookup on every poll and denies a token that no longer resolves", async () => {
    const signal = new AbortController().signal;
    await service.publicGet(context, token, signal);
    mocks.view.mockResolvedValue(undefined);
    await expect(service.publicGet(context, token, signal)).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
    expect(mocks.view).toHaveBeenCalledTimes(2);
  });

  it.each([
    { kind: "checkout_token" as const, checkoutSessionId: otherId, mode: "test" as const },
    { kind: "checkout_token" as const, checkoutSessionId: id, mode: "live" as const },
  ])("denies a snapshot bound to another checkout or mode", async (principal) => {
    await expect(
      service.publicGet({ principal }, token, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
  });

  it("requires checkout authentication before querying", async () => {
    await expect(
      service.publicGet(null, token, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.view).not.toHaveBeenCalled();
  });

  it("rejects malformed tokens before querying", async () => {
    await expect(
      service.publicGet(context, "invalid", new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.view).not.toHaveBeenCalled();
  });

  it("does not query after cancellation", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(service.publicGet(context, token, controller.signal)).rejects.toThrow();
    expect(mocks.view).not.toHaveBeenCalled();
  });

  it("withholds a result when cancelled during the lookup", async () => {
    const controller = new AbortController();
    mocks.view.mockImplementationOnce(async () => {
      controller.abort();
      return session;
    });
    await expect(service.publicGet(context, token, controller.signal)).rejects.toThrow();
    expect(mocks.view).toHaveBeenCalledTimes(1);
  });

  it("supports existing REST callers that do not pass a signal", async () => {
    await expect(service.publicGet(context, token)).resolves.toHaveProperty(
      "checkoutSession.status",
      "redirected",
    );
  });

  it("preserves the stored redirected status beyond the quote deadline", async () => {
    mocks.view.mockResolvedValue({ ...session, expires_at: new Date("2000-01-01T00:00:00.000Z") });
    await expect(
      service.publicGet(context, token, new AbortController().signal),
    ).resolves.toHaveProperty("checkoutSession.status", "redirected");
  });
});

describe("authorized checkout stream snapshot", () => {
  it("returns validated routing separately from the public snapshot using one lookup", async () => {
    const signal = new AbortController().signal;
    const result = await streamReader.getSnapshot(context, token, signal);
    expect(result.target).toEqual({
      resource: "checkout_session",
      merchantId,
      mode: "test",
      resourceId: id,
    });
    expect(mocks.view).toHaveBeenCalledExactlyOnceWith(db, sha256(token));
    expect(result.snapshot).toEqual(await service.publicGet(context, token, signal));
    expect(Object.keys(result.snapshot)).toEqual(["checkoutSession"]);
    const publicJson = JSON.stringify(result.snapshot);
    for (const privateValue of [
      merchantId,
      id,
      token,
      "private@example.invalid",
      "Private customer",
    ]) {
      expect(publicJson).not.toContain(privateValue);
    }
  });

  it("refreshes authorization when the token stops resolving", async () => {
    await streamReader.getSnapshot(context, token, new AbortController().signal);
    mocks.view.mockResolvedValueOnce(undefined);
    await expect(
      streamReader.getSnapshot(context, token, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.view).toHaveBeenCalledTimes(2);
  });

  it.each([
    { kind: "checkout_token" as const, checkoutSessionId: otherId, mode: "test" as const },
    { kind: "checkout_token" as const, checkoutSessionId: id, mode: "live" as const },
  ])("rejects a stream snapshot outside the authenticated checkout scope", async (principal) => {
    await expect(
      streamReader.getSnapshot({ principal }, token, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
  });

  it("requires authentication before querying", async () => {
    await expect(
      streamReader.getSnapshot(null, token, new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.view).not.toHaveBeenCalled();
  });

  it("rejects malformed tokens before querying", async () => {
    await expect(
      streamReader.getSnapshot(context, "invalid", new AbortController().signal),
    ).rejects.toHaveProperty("code", "unauthorized");
    expect(mocks.view).not.toHaveBeenCalled();
  });

  it("does not query after cancellation", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(streamReader.getSnapshot(context, token, controller.signal)).rejects.toThrow();
    expect(mocks.view).not.toHaveBeenCalled();
  });

  it("withholds routing and data when cancelled during the lookup", async () => {
    const controller = new AbortController();
    mocks.view.mockImplementationOnce(async () => {
      controller.abort();
      return session;
    });
    await expect(streamReader.getSnapshot(context, token, controller.signal)).rejects.toThrow();
  });

  it.each([undefined, "not-a-uuid"])(
    "rejects malformed repository routing",
    async (merchant_id) => {
      mocks.view.mockResolvedValueOnce({ ...session, merchant_id });
      await expect(
        streamReader.getSnapshot(context, token, new AbortController().signal),
      ).rejects.toThrow();
    },
  );
});
