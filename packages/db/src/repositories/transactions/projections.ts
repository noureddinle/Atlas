import { type RawBuilder, sql } from "kysely";
import { normalizeLedgerScope } from "../ledger/validation.js";
import type { MerchantTransaction, TransactionScope } from "./types.js";

export function createTransactionProjection(
  input: TransactionScope,
): RawBuilder<MerchantTransaction> {
  const scope = normalizeLedgerScope(input);

  return sql<MerchantTransaction>`
    SELECT
      'payment'::text AS kind,
      p.id AS resource_id,
      p.merchant_id,
      p.mode,
      p.wallet_id,
      'incoming'::text AS direction,
      p.status::text AS status,
      p.amount_minor,
      p.currency,
      NULL::bigint AS fee_minor,
      NULL::uuid AS related_payment_id,
      p.created_at,
      p.updated_at
    FROM public.payments AS p
    INNER JOIN public.wallets AS w
      ON w.id = p.wallet_id
      AND w.merchant_id = p.merchant_id
      AND w.mode = p.mode
      AND w.currency = p.currency
    WHERE p.merchant_id = ${scope.merchant_id}::uuid
      AND p.mode = ${scope.mode}::public.env_mode
      AND w.currency = 'MAD'

    UNION ALL

    SELECT
      'refund'::text,
      r.id,
      p.merchant_id,
      p.mode,
      p.wallet_id,
      'outgoing'::text,
      r.status::text,
      r.amount_minor,
      p.currency,
      NULL::bigint,
      p.id,
      r.created_at,
      r.updated_at
    FROM public.refunds AS r
    INNER JOIN public.payments AS p
      ON p.id = r.payment_id
    INNER JOIN public.wallets AS w
      ON w.id = p.wallet_id
      AND w.merchant_id = p.merchant_id
      AND w.mode = p.mode
      AND w.currency = p.currency
    WHERE p.merchant_id = ${scope.merchant_id}::uuid
      AND p.mode = ${scope.mode}::public.env_mode
      AND w.currency = 'MAD'
      AND (r.merchant_id IS NULL OR r.merchant_id = p.merchant_id)
      AND (r.mode IS NULL OR r.mode = p.mode)
      AND (r.wallet_id IS NULL OR r.wallet_id = p.wallet_id)
      AND (r.currency IS NULL OR r.currency = p.currency)

    UNION ALL

    SELECT
      'payout'::text,
      p.id,
      p.merchant_id,
      p.mode,
      p.wallet_id,
      'outgoing'::text,
      p.status::text,
      p.amount_minor,
      p.currency,
      p.fee_minor,
      NULL::uuid,
      p.requested_at,
      p.updated_at
    FROM public.payouts AS p
    INNER JOIN public.wallets AS w
      ON w.id = p.wallet_id
      AND w.merchant_id = p.merchant_id
      AND w.mode = p.mode
      AND w.currency = p.currency
    WHERE p.merchant_id = ${scope.merchant_id}::uuid
      AND p.mode = ${scope.mode}::public.env_mode
      AND w.currency = 'MAD'
  `;
}