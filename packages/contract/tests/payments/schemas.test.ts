import { type PaymentStatus as DomainPaymentStatus, paymentStatuses } from "@software/shared";
import { expect, expectTypeOf, it } from "vitest";
import { type PaymentStatus, PaymentStatusSchema } from "../../src/payments/schemas.js";

it("uses the domain payment statuses without inventing transport-only states", () => {
  for (const status of paymentStatuses) {
    expect(PaymentStatusSchema.parse(status)).toBe(status);
  }
  expect(PaymentStatusSchema.safeParse("invented").success).toBe(false);
  expectTypeOf<PaymentStatus>().toEqualTypeOf<DomainPaymentStatus>();
});
