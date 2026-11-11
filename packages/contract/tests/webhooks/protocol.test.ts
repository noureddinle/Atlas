import { expect, it } from "vitest";
import {
  MerchantWebhookHeadersSchema,
  MerchantWebhookSignatureSchema,
} from "../../src/webhooks/protocol.js";

it("describes the existing timestamped HMAC header and rotation signatures", () => {
  const signature = `t=1731000000,v1=${"a".repeat(64)}`;
  expect(
    MerchantWebhookHeadersSchema.safeParse({
      "x-signature": signature,
      "content-type": "application/json",
    }).success,
  ).toBe(true);
  expect(
    MerchantWebhookSignatureSchema.safeParse(`${signature},v1=${"b".repeat(64)}`).success,
  ).toBe(true);
  expect(MerchantWebhookSignatureSchema.safeParse("unsigned").success).toBe(false);
});
