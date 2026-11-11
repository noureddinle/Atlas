CREATE OR REPLACE FUNCTION public.payments_check_capture()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  payment_key UUID;
  payment_row public.payments%ROWTYPE;
  journal public.ledger_transactions%ROWTYPE;
  entry_count BIGINT;
  pending_count BIGINT;
  receivable_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'payments' THEN
    payment_key := NEW.id;
  ELSE
    IF TG_TABLE_NAME = 'ledger_entries' THEN
      SELECT *
      INTO journal
      FROM public.ledger_transactions
      WHERE id = NEW.transaction_id;
    ELSE
      journal := NEW;
    END IF;

    IF journal.type = 'payment_captured' AND (
      journal.payment_id IS NULL
      OR journal.payout_id IS NOT NULL
      OR journal.refund_id IS NOT NULL
      OR journal.reversal_of IS NOT NULL
    ) THEN
      RAISE EXCEPTION
        'Capture journal requires only its original payment reference'
        USING ERRCODE = '23514';
    END IF;

    -- Resolve reversals through their original journal first.
    -- Changing or omitting the reversal's payment reference must
    -- never bypass validation of the original capture.
    IF journal.reversal_of IS NOT NULL THEN
      SELECT original.payment_id
      INTO payment_key
      FROM public.ledger_transactions original
      WHERE original.id = journal.reversal_of;
    END IF;

    IF payment_key IS NULL THEN
      payment_key := journal.payment_id;
    END IF;
  END IF;

  IF payment_key IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT *
  INTO payment_row
  FROM public.payments
  WHERE id = payment_key
  FOR NO KEY UPDATE;

  IF NOT FOUND OR payment_row.request_hash IS NULL THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ledger_transactions t
    WHERE t.payment_id = payment_key
      AND t.type = 'payment_captured'
      AND t.id IS DISTINCT FROM payment_row.capture_transaction_id
  ) THEN
    RAISE EXCEPTION
      'Capture journal must link to its confirmed payment'
      USING ERRCODE = '23514';
  END IF;

  IF payment_row.status NOT IN (
    'succeeded',
    'partially_refunded',
    'refunded'
  ) THEN
    IF payment_row.capture_transaction_id IS NOT NULL THEN
      RAISE EXCEPTION
        'Uncaptured payment cannot reference a capture journal'
        USING ERRCODE = '23514';
    END IF;

    RETURN NULL;
  END IF;

  IF payment_row.capture_transaction_id IS NULL
    OR NOT EXISTS (
      SELECT 1
      FROM public.ledger_transactions t
      WHERE t.id = payment_row.capture_transaction_id
        AND t.payment_id = payment_key
        AND t.merchant_id = payment_row.merchant_id
        AND t.mode = payment_row.mode
        AND t.type = 'payment_captured'
        AND t.reversal_of IS NULL
        AND t.payout_id IS NULL
        AND t.refund_id IS NULL
    )
    OR EXISTS (
      SELECT 1
      FROM public.ledger_transactions t
      WHERE t.reversal_of = payment_row.capture_transaction_id
    )
  THEN
    RAISE EXCEPTION
      'Captured payment requires its immutable original capture journal'
      USING ERRCODE = '23514';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (
      WHERE a.type = 'merchant_pending'
        AND a.wallet_id = payment_row.wallet_id
        AND a.mode = payment_row.mode
        AND a.currency = payment_row.currency
        AND a.normal_balance = 'credit'
        AND NOT a.allow_negative
        AND e.direction = 'credit'
        AND e.currency = payment_row.currency
        AND e.amount_minor = payment_row.amount_minor
    ),
    COUNT(*) FILTER (
      WHERE a.type = 'payment_provider_receivable'
        AND a.payment_provider_id = payment_row.payment_provider_id
        AND a.wallet_id IS NULL
        AND a.mode = payment_row.mode
        AND a.currency = payment_row.currency
        AND a.normal_balance = 'debit'
        AND NOT a.allow_negative
        AND e.direction = 'debit'
        AND e.currency = payment_row.currency
        AND e.amount_minor = payment_row.amount_minor
    )
  INTO entry_count, pending_count, receivable_count
  FROM public.ledger_entries e
  JOIN public.ledger_accounts a ON a.id = e.account_id
  WHERE e.transaction_id = payment_row.capture_transaction_id;

  IF entry_count <> 2
    OR pending_count <> 1
    OR receivable_count <> 1
  THEN
    RAISE EXCEPTION
      'Capture must debit the original provider receivable and credit the original wallet pending account for the full principal'
      USING ERRCODE = '23514';
  END IF;

  IF payment_row.status = 'succeeded' THEN
    PERFORM public.review_payment_capture(payment_key);
  END IF;

  RETURN NULL;
END;
$function$;
