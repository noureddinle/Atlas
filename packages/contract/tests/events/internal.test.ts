import { describe, expect, it } from "vitest";
import { MerchantEventSchema, ResourceChangeNotificationSchema } from "../../src/index.js";
import { id, payment, timestamp } from "../support/fixtures.js";

const notification = {
  version: 1,
  resource: "payment",
  merchantId: id,
  mode: "test",
  resourceId: id,
};

describe("internal resource change messages", () => {
  it.each(["sandbox", "production"])(
    "preserves verification environment %s",
    (providerEnvironment) => {
      const expected = {
        version: 1,
        resource: "verification_case",
        merchantId: id,
        resourceId: id,
        providerEnvironment,
      };
      expect(ResourceChangeNotificationSchema.parse(JSON.parse(JSON.stringify(expected)))).toEqual(
        expected,
      );
    },
  );

  it.each([
    {},
    { mode: "test" },
    { providerEnvironment: "test" },
    { providerEnvironment: "sandbox", mode: "test" },
    { providerEnvironment: "sandbox", subjectUserId: id },
    { providerEnvironment: "sandbox", hostedUrl: "https://private.invalid/token" },
    { providerEnvironment: "sandbox", facts: { companyFound: true } },
  ])("rejects missing/mixed verification scopes and private data: %j", (extra) => {
    expect(
      ResourceChangeNotificationSchema.safeParse({
        version: 1,
        resource: "verification_case",
        merchantId: id,
        resourceId: id,
        ...extra,
      }).success,
    ).toBe(false);
  });

  it("rejects provider environment scope on a payment", () => {
    expect(
      ResourceChangeNotificationSchema.safeParse({
        ...notification,
        providerEnvironment: "sandbox",
      }).success,
    ).toBe(false);
  });

  it("preserves scoped identifiers through JSON for every supported resource and mode", () => {
    for (const resource of [
      "payment",
      "checkout_session",
      "assistant_job",
      "payout",
      "refund",
      "invoice",
      "subscription",
    ]) {
      for (const mode of ["test", "live"]) {
        const expected = { ...notification, resource, mode };
        expect(
          ResourceChangeNotificationSchema.parse(JSON.parse(JSON.stringify(expected))),
        ).toEqual(expected);
      }
    }
  });

  it("keeps internal wakeups distinct from public merchant event snapshots", () => {
    const event = {
      id,
      merchantId: id,
      mode: "test",
      createdAt: timestamp,
      apiVersion: "v1",
      type: "payment.created",
      data: { payment: { ...payment, status: "created" } },
    };
    expect(MerchantEventSchema.safeParse(event).success).toBe(true);
    expect(ResourceChangeNotificationSchema.safeParse(event).success).toBe(false);
    expect(MerchantEventSchema.safeParse(notification).success).toBe(false);
  });

  it.each([
    { status: "succeeded" },
    { data: { payment } },
    { customerEmail: "private@example.invalid", token: "synthetic-private-token" },
  ])("rejects copied business state or private data: %j", (extra) => {
    expect(ResourceChangeNotificationSchema.safeParse({ ...notification, ...extra }).success).toBe(
      false,
    );
  });

  it.each([undefined, 2, "1"])("requires the supported protocol version: %s", (version) => {
    expect(ResourceChangeNotificationSchema.safeParse({ ...notification, version }).success).toBe(
      false,
    );
  });

  it("requires explicit merchant and mode scope without defaulting missing fields", () => {
    const { merchantId: _merchant, mode: _mode, ...unscoped } = notification;
    expect(ResourceChangeNotificationSchema.safeParse(unscoped).success).toBe(false);
    expect(
      ResourceChangeNotificationSchema.safeParse({ ...unscoped, merchantId: id }).success,
    ).toBe(false);
    expect(ResourceChangeNotificationSchema.safeParse({ ...unscoped, mode: "test" }).success).toBe(
      false,
    );
  });
});
