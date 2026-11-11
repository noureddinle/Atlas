CREATE OR REPLACE FUNCTION public.refunds_check_reservation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  payment_key UUID;
  payment_row public.payments%ROWTYPE;
  refund_row public.refunds%ROWTYPE;
  journal public.ledger_transactions%ROWTYPE;
  committed_amount NUMERIC;
  succeeded_amount NUMERIC;
  expected_status public.payment_status;
  entry_count BIGINT;
  available_count BIGINT;
  reserved_count BIGINT;
  safeguard_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'refunds' THEN
    payment_key := NEW.payment_id;
  ELSIF TG_TABLE_NAME = 'payments' THEN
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

    IF journal.type = 'refund' AND journal.refund_id IS NULL THEN
      RAISE EXCEPTION 'Refund journal requires its refund reference'
        USING ERRCODE = '23514';
    END IF;

    -- Resolve reversals through their original journal first.
    -- This also detects reversals that omit or change refund references.
    IF journal.reversal_of IS NOT NULL THEN
      SELECT r.payment_id
      INTO payment_key
      FROM public.ledger_transactions original
      JOIN public.refunds r ON r.id = original.refund_id
      WHERE original.id = journal.reversal_of;
    END IF;

    IF payment_key IS NULL AND journal.refund_id IS NOT NULL THEN
      SELECT r.payment_id
      INTO payment_key
      FROM public.refunds r
      WHERE r.id = journal.refund_id;
    END IF;

    IF payment_key IS NULL THEN
      payment_key := journal.payment_id;
    END IF;
  END IF;

  IF payment_key IS NULL THEN
    RETURN NULL;
  END IF;

  -- Serialize accounting checks on the owning payment.
  SELECT *
  INTO payment_row
  FROM public.payments
  WHERE id = payment_key
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.refunds r
    WHERE r.payment_id = payment_key
      AND r.request_hash IS NOT NULL
  ) THEN
    RETURN NULL;
  END IF;

  IF payment_row.request_hash IS NULL
    OR payment_row.capture_transaction_id IS NULL
  THEN
    RAISE EXCEPTION 'Managed refunds require a managed captured payment'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.refunds r
    WHERE r.payment_id = payment_key
      AND r.request_hash IS NULL
  ) THEN
    RAISE EXCEPTION
      'Historical refunds require reconciliation before managed refunds'
      USING ERRCODE = '23514';
  END IF;

  SELECT
    COALESCE(
      SUM(r.amount_minor) FILTER (
        WHERE r.status IN (
          'requested',
          'processing',
          'pending',
          'succeeded'
        )
      ),
      0
    ),
    COALESCE(
      SUM(r.amount_minor) FILTER (
        WHERE r.status = 'succeeded'
      ),
      0
    )
  INTO committed_amount, succeeded_amount
  FROM public.refunds r
  WHERE r.payment_id = payment_key;

  IF committed_amount > payment_row.amount_minor::numeric THEN
    RAISE EXCEPTION 'Refund obligations exceed the original payment principal'
      USING ERRCODE = '23514';
  END IF;

  expected_status := (
    CASE
      WHEN succeeded_amount = 0 THEN 'succeeded'
      WHEN succeeded_amount = payment_row.amount_minor::numeric
        THEN 'refunded'
      ELSE 'partially_refunded'
    END
  )::public.payment_status;

  IF payment_row.amount_refunded_minor::numeric
      IS DISTINCT FROM succeeded_amount
    OR payment_row.status IS DISTINCT FROM expected_status
  THEN
    RAISE EXCEPTION
      'Payment refund total and status must match successful refunds'
      USING ERRCODE = '23514';
  END IF;

  FOR refund_row IN
    SELECT r.*
    FROM public.refunds r
    WHERE r.payment_id = payment_key
      AND r.request_hash IS NOT NULL
    ORDER BY r.id
  LOOP
    IF ROW(
      refund_row.merchant_id,
      refund_row.mode,
      refund_row.currency,
      refund_row.payment_provider_id,
      refund_row.wallet_id,
      refund_row.merchant_payment_provider_account_id
    ) IS DISTINCT FROM ROW(
      payment_row.merchant_id,
      payment_row.mode,
      payment_row.currency,
      payment_row.payment_provider_id,
      payment_row.wallet_id,
      payment_row.merchant_payment_provider_account_id
    ) THEN
      RAISE EXCEPTION 'Refund routing must match its original payment'
        USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.settlement_lines line
      JOIN public.settlements header
        ON header.id = line.settlement_id
      WHERE line.payment_id = payment_key
        AND line.posting_transaction_id IS NOT NULL
        AND line.matched
        AND line.amount_minor = payment_row.amount_minor
        AND line.provider_transaction_reference
          IS NOT DISTINCT FROM payment_row.provider_transaction_reference
        AND header.request_hash IS NOT NULL
        AND header.merchant_id = refund_row.merchant_id
        AND header.mode = refund_row.mode
        AND header.currency = refund_row.currency
        AND header.payment_provider_id = refund_row.payment_provider_id
        AND header.wallet_id = refund_row.wallet_id
        AND header.merchant_payment_provider_account_id
          = refund_row.merchant_payment_provider_account_id
    ) THEN
      RAISE EXCEPTION 'Refund requires its original fully settled payment'
        USING ERRCODE = '23514';
    END IF;

    IF refund_row.reservation_transaction_id IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM public.ledger_transactions t
        WHERE t.id = refund_row.reservation_transaction_id
          AND t.refund_id = refund_row.id
          AND t.payment_id = payment_key
          AND t.merchant_id = refund_row.merchant_id
          AND t.mode = refund_row.mode
          AND t.type = 'hold'
          AND t.reversal_of IS NULL
          AND t.payout_id IS NULL
      )
    THEN
      RAISE EXCEPTION 'Refund requires its own reservation journal'
        USING ERRCODE = '23514';
    END IF;

    SELECT
      COUNT(*),
      COUNT(*) FILTER (
        WHERE a.type = 'merchant_available'
          AND a.wallet_id = refund_row.wallet_id
          AND a.mode = refund_row.mode
          AND a.currency = refund_row.currency
          AND a.normal_balance = 'credit'
          AND NOT a.allow_negative
          AND e.currency = refund_row.currency
          AND e.direction = 'debit'
          AND e.amount_minor = refund_row.amount_minor
      ),
      COUNT(*) FILTER (
        WHERE a.type = 'merchant_reserved'
          AND a.wallet_id = refund_row.wallet_id
          AND a.mode = refund_row.mode
          AND a.currency = refund_row.currency
          AND a.normal_balance = 'credit'
          AND NOT a.allow_negative
          AND e.currency = refund_row.currency
          AND e.direction = 'credit'
          AND e.amount_minor = refund_row.amount_minor
      )
    INTO entry_count, available_count, reserved_count
    FROM public.ledger_entries e
    JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = refund_row.reservation_transaction_id;

    IF entry_count <> 2
      OR available_count <> 1
      OR reserved_count <> 1
    THEN
      RAISE EXCEPTION
        'Refund reservation must move its exact principal from available to reserved'
        USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.ledger_transactions t
      WHERE t.refund_id = refund_row.id
        AND t.id IS DISTINCT FROM refund_row.reservation_transaction_id
        AND t.id IS DISTINCT FROM refund_row.completion_transaction_id
    ) OR EXISTS (
      SELECT 1
      FROM public.ledger_transactions t
      WHERE t.reversal_of = refund_row.reservation_transaction_id
        AND t.id IS DISTINCT FROM refund_row.completion_transaction_id
    ) THEN
      RAISE EXCEPTION
        'Refund journals must link to their reservation or completion'
        USING ERRCODE = '23514';
    END IF;

    IF refund_row.status IN ('requested', 'processing', 'pending') THEN
      IF refund_row.completion_transaction_id IS NOT NULL
        OR EXISTS (
          SELECT 1
          FROM public.ledger_transactions t
          WHERE t.reversal_of = refund_row.reservation_transaction_id
        )
      THEN
        RAISE EXCEPTION 'Unfinished refund must retain its reservation'
          USING ERRCODE = '23514';
      END IF;

    ELSIF refund_row.status IN ('failed', 'canceled') THEN
      IF refund_row.completion_transaction_id IS NULL
        OR NOT EXISTS (
          SELECT 1
          FROM public.ledger_transactions t
          WHERE t.id = refund_row.completion_transaction_id
            AND t.refund_id = refund_row.id
            AND t.payment_id = payment_key
            AND t.merchant_id = refund_row.merchant_id
            AND t.mode = refund_row.mode
            AND t.type = 'adjustment'
            AND t.reversal_of = refund_row.reservation_transaction_id
            AND t.payout_id IS NULL
        )
      THEN
        RAISE EXCEPTION
          'Failed or canceled refund requires its exact reservation reversal'
          USING ERRCODE = '23514';
      END IF;

      -- Existing ledger_check_reversal() independently verifies that
      -- every reversal entry exactly inverts the original hold.

    ELSIF refund_row.status = 'succeeded' THEN
      IF refund_row.completion_transaction_id IS NULL
        OR NOT EXISTS (
          SELECT 1
          FROM public.ledger_transactions t
          WHERE t.id = refund_row.completion_transaction_id
            AND t.refund_id = refund_row.id
            AND t.payment_id = payment_key
            AND t.merchant_id = refund_row.merchant_id
            AND t.mode = refund_row.mode
            AND t.type = 'refund'
            AND t.reversal_of IS NULL
            AND t.payout_id IS NULL
        )
        OR EXISTS (
          SELECT 1
          FROM public.ledger_transactions t
          WHERE t.reversal_of = refund_row.reservation_transaction_id
        )
      THEN
        RAISE EXCEPTION
          'Successful refund requires its completion journal and an unreversed hold'
          USING ERRCODE = '23514';
      END IF;

      SELECT
        COUNT(*),
        COUNT(*) FILTER (
          WHERE a.type = 'merchant_reserved'
            AND a.wallet_id = refund_row.wallet_id
            AND a.mode = refund_row.mode
            AND a.currency = refund_row.currency
            AND a.normal_balance = 'credit'
            AND NOT a.allow_negative
            AND e.currency = refund_row.currency
            AND e.direction = 'debit'
            AND e.amount_minor = refund_row.amount_minor
        ),
        COUNT(*) FILTER (
          WHERE a.type = 'safeguarding_asset'
            AND a.payment_provider_id = refund_row.payment_provider_id
            AND a.wallet_id IS NULL
            AND a.mode = refund_row.mode
            AND a.currency = refund_row.currency
            AND a.normal_balance = 'debit'
            AND NOT a.allow_negative
            AND e.currency = refund_row.currency
            AND e.direction = 'credit'
            AND e.amount_minor = refund_row.amount_minor
        )
      INTO entry_count, reserved_count, safeguard_count
      FROM public.ledger_entries e
      JOIN public.ledger_accounts a ON a.id = e.account_id
      WHERE e.transaction_id = refund_row.completion_transaction_id;

      IF entry_count <> 2
        OR reserved_count <> 1
        OR safeguard_count <> 1
      THEN
        RAISE EXCEPTION
          'Successful refund must debit reserved principal and credit the original provider safeguard'
          USING ERRCODE = '23514';
      END IF;

    ELSE
      RAISE EXCEPTION 'Unsupported managed refund status'
        USING ERRCODE = '23514';
    END IF;

    IF refund_row.completion_transaction_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.ledger_transactions t
        WHERE t.reversal_of = refund_row.completion_transaction_id
      )
    THEN
      RAISE EXCEPTION
        'Refund completion cannot be reversed independently'
        USING ERRCODE = '23514';
    END IF;
  END LOOP;

  RETURN NULL;
END;
$function$;
