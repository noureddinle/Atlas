import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockActiveMerchantPaymentProviderAccount } from "../merchant-payment-provider-accounts/queries.js";
import { findLatestMerchantVerification } from "../verifications/identity/queries.js";
import { findWalletTierLimits } from "../wallets/limits.js";
import { lockWalletById } from "../wallets/queries.js";
import { PaymentError } from "./errors.js";
import type { PaymentScope } from "./types.js";

const tierRank = { level_1: 1, level_2: 2, level_3: 3 } as const;
export async function lockPaymentAcceptanceContext(
  trx: Transaction<Database>,
  input: PaymentScope & { wallet_id: string; currency: string; amount_minor: bigint },
) {
  const wallet = await lockWalletById(trx, input);
  if (wallet?.status !== "active" || wallet.payment_provider_id === null)
    throw new PaymentError("wallet_not_eligible");
  const scope = { ...input, payment_provider_id: wallet.payment_provider_id };
  const merchantProviderAccount = await lockActiveMerchantPaymentProviderAccount(trx, scope);
  if (!merchantProviderAccount) throw new PaymentError("payment_provider_not_eligible");
  const identity = await findLatestMerchantVerification(trx, scope);
  if (
    identity?.status !== "verified" ||
    identity.level === null ||
    tierRank[identity.level] < tierRank[wallet.tier]
  )
    throw new PaymentError("verification_required");
  const limits = await findWalletTierLimits(trx, wallet.tier);
  if (!limits || limits.max_single_txn_minor <= 0n) throw new PaymentError("limits_invalid");
  if (input.amount_minor > limits.max_single_txn_minor)
    throw new PaymentError("single_transaction_limit");
  return { wallet, merchantProviderAccount };
}
export async function lockPaymentLink(
  trx: Transaction<Database>,
  input: PaymentScope & {
    payment_link_id: string | null;
    currency: string;
    amount_minor: bigint;
    checkout_session_id?: string;
    payment_id?: string;
    wallet_id: string;
  },
): Promise<void> {
  if (input.payment_link_id === null) return;
  const link = await trx
    .selectFrom("payment_links")
    .select(["id", "amount_minor", "tax_calculation"])
    .where("id", "=", input.payment_link_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .where("currency", "=", input.currency)
    .where("active", "=", true)
    .where((eb) =>
      eb.or([
        eb("expires_at", "is", null),
        eb("expires_at", ">", sql<Date>`statement_timestamp()`),
      ]),
    )
    .forShare()
    .executeTakeFirst();
  if (!link) throw new PaymentError("payment_link_not_eligible");
  const checkoutId =
    input.checkout_session_id ??
    (input.payment_id === undefined
      ? undefined
      : (
          await trx
            .selectFrom("checkout_sessions")
            .select("id")
            .where("payment_id", "=", input.payment_id)
            .where("merchant_id", "=", input.merchant_id)
            .where("mode", "=", input.mode)
            .executeTakeFirst()
        )?.id);
  if (checkoutId !== undefined) {
    // Charge the committed quote, including tax. Catalogue/profile changes never reprice it.
    const quote = await trx
      .selectFrom("checkout_sessions")
      .select(["subtotal_minor", "amount_minor"])
      .where("id", "=", checkoutId)
      .where("merchant_id", "=", input.merchant_id)
      .where("mode", "=", input.mode)
      .where("currency", "=", input.currency)
      .where("wallet_id", "=", input.wallet_id)
      .where("payment_link_id", "=", link.id)
      .where("status", "in", ["open", "redirected"])
      .where("expires_at", ">", sql<Date>`statement_timestamp()`)
      .forUpdate()
      .executeTakeFirst();
    if (
      !quote ||
      quote.amount_minor !== input.amount_minor ||
      (link.amount_minor !== null && link.amount_minor !== quote.subtotal_minor)
    )
      throw new PaymentError("payment_link_not_eligible");
    return;
  }
  if (
    link.tax_calculation === "rates" ||
    (link.amount_minor !== null && link.amount_minor !== input.amount_minor)
  )
    throw new PaymentError("payment_link_not_eligible");
}

export async function lockPaymentCustomer(
  trx: Transaction<Database>,
  input: PaymentScope & { customer_id: string | null },
): Promise<void> {
  if (input.customer_id === null) return;

  const customer = await trx
    .selectFrom("customers")
    .select("id")
    .where("id", "=", input.customer_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .where("anonymized_at", "is", null)
    .forShare()
    .executeTakeFirst();

  if (!customer) {
    throw new PaymentError("customer_not_eligible");
  }
}
