CREATE INDEX ledger_transactions_payout_idx
  ON public.ledger_transactions (payout_id)
  WHERE payout_id IS NOT NULL;

CREATE INDEX ledger_transactions_refund_idx
  ON public.ledger_transactions (refund_id)
  WHERE refund_id IS NOT NULL;