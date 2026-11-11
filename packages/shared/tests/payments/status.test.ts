import { expect, it } from "vitest";
import { canTransition, paymentStatuses } from "../../src/payments/status.js";

const permitted = new Set([
  "created:pending",
  "pending:succeeded",
  "pending:failed",
  "pending:canceled",
  "succeeded:refunded",
  "succeeded:partially_refunded",
]);
it("checks all status pairs, including self-transitions and terminal states", () => {
  for (const from of paymentStatuses) {
    for (const to of paymentStatuses)
      expect(canTransition(from, to)).toBe(permitted.has(`${from}:${to}`));
  }
});
