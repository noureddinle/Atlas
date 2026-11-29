import type { AuditLog } from "./types.js";

const actionRenames = new Map<string, string>([
  ["merchant_payment_provider_account.created", "provider_account.created"],
  ["merchant_payment_provider_account.status_changed", "provider_account.status_changed"],
  ["merchant_payment_provider_account.credentials_rotated", "provider_account.credentials_rotated"],
  // Payout destinations are recipients; Main and pot accounts reuse "account".
  ["bank_account.created", "recipient.created"],
  ["bank_account.default_changed", "recipient.default_changed"],
  ["bank_account.disabled", "recipient.disabled"],
  ["account.created", "recipient.created"],
  ["account.default_changed", "recipient.default_changed"],
  ["account.disabled", "recipient.disabled"],
  ["bank_verification.created", "account_verification.created"],
  ["bank_verification.result_applied", "account_verification.result_applied"],
  ["product_plan.created", "plan.created"],
  ["product_plan.updated", "plan.updated"],
  ["product_plan.deactivated", "plan.deactivated"],
  ["product_plan.reactivated", "plan.reactivated"],
  ["merchant_checkout_origin.created", "checkout_origin.created"],
  ["merchant_checkout_origin.deactivated", "checkout_origin.deactivated"],
  ["merchant_checkout_origin.reactivated", "checkout_origin.reactivated"],
]);

const targetPrefixes = [
  ["merchant_payment_provider_account:", "provider_account:"],
  ["bank_account:", "recipient:"],
  ["account:", "recipient:"],
  ["bank_verification:", "account_verification:"],
  ["product_plan:", "plan:"],
  ["merchant_checkout_origin:", "checkout_origin:"],
] as const;

/** Expose current domain names while preserving the original stored audit rows. */
export function normalizeAuditLogNames(row: AuditLog): AuditLog {
  const action = actionRenames.get(row.action) ?? row.action;
  let target = row.target;

  for (const [previous, current] of targetPrefixes) {
    if (target?.startsWith(previous)) {
      target = current + target.slice(previous.length);
      break;
    }
  }

  return action === row.action && target === row.target ? row : { ...row, action, target };
}
