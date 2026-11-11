CREATE OR REPLACE FUNCTION public.settlements_check_posting()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  settlement_key UUID;
  settlement_row public.settlements%ROWTYPE;
  line_row public.settlement_lines%ROWTYPE;
  payment_row public.payments%ROWTYPE;
  journal public.ledger_transactions%ROWTYPE;
  line_count BIGINT;
  gross_amount NUMERIC;
  fee_amount NUMERIC;
  entry_count BIGINT;
  receivable_count BIGINT;
  safeguard_count BIGINT;
  pending_count BIGINT;
  available_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'settlements' THEN
    settlement_key := NEW.id;
  ELSIF TG_TABLE_NAME = 'settlement_lines' THEN
    settlement_key := NEW.settlement_id;
  ELSE
    IF TG_TABLE_NAME = 'ledger_entries' THEN
      SELECT *
      INTO journal
      FROM public.ledger_transactions
      WHERE id = NEW.transaction_id;
    ELSE
      journal := NEW;
    END IF;

    IF journal.type = 'payment_settled' AND (
      journal.payment_id IS NULL
      OR journal.refund_id IS NOT NULL
      OR journal.payout_id IS NOT NULL
      OR journal.reversal_of IS NOT NULL
    ) THEN
      RAISE EXCEPTION
        'Settlement journal requires only its original payment reference'
        USING ERRCODE = '23514';
    END IF;

    -- Resolve reversals through the original settlement journal.
    IF journal.reversal_of IS NOT NULL THEN
      SELECT line.settlement_id
      INTO settlement_key
      FROM public.settlement_lines line
      WHERE line.posting_transaction_id = journal.reversal_of;
    END IF;

    IF settlement_key IS NULL THEN
      SELECT line.settlement_id
      INTO settlement_key
      FROM public.settlement_lines line
      WHERE line.posting_transaction_id = journal.id;
    END IF;

    IF settlement_key IS NULL AND journal.type = 'payment_settled' THEN
      RAISE EXCEPTION
        'Settlement journal must link to one confirmed settlement line'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF settlement_key IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT *
  INTO settlement_row
  FROM public.settlements
  WHERE id = settlement_key;

  IF NOT FOUND OR settlement_row.request_hash IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT
    COUNT(*),
    COALESCE(SUM(line.amount_minor), 0),
    COALESCE(SUM(line.fee_minor), 0)
  INTO line_count, gross_amount, fee_amount
  FROM public.settlement_lines line
  WHERE line.settlement_id = settlement_key;

  IF line_count < 1
    OR line_count > 50
    OR gross_amount <> settlement_row.gross_minor
    OR fee_amount <> settlement_row.fees_minor
    OR gross_amount - fee_amount <> settlement_row.net_minor
  THEN
    RAISE EXCEPTION
      'Settlement totals must exactly match 1-50 full payment lines'
      USING ERRCODE = '23514';
  END IF;

  FOR line_row IN
    SELECT line.*
    FROM public.settlement_lines line
    WHERE line.settlement_id = settlement_key
    ORDER BY line.payment_id
  LOOP
    SELECT *
    INTO payment_row
    FROM public.payments
    WHERE id = line_row.payment_id;

    IF NOT FOUND
      OR payment_row.request_hash IS NULL
      OR payment_row.capture_transaction_id IS NULL
      OR payment_row.status NOT IN (
        'succeeded',
        'partially_refunded',
        'refunded'
      )
      OR ROW(
        payment_row.merchant_id,
        payment_row.payment_provider_id,
        payment_row.mode,
        payment_row.currency,
        payment_row.wallet_id,
        payment_row.merchant_payment_provider_account_id,
        payment_row.provider_transaction_reference,
        payment_row.amount_minor
      ) IS DISTINCT FROM ROW(
        settlement_row.merchant_id,
        settlement_row.payment_provider_id,
        settlement_row.mode,
        settlement_row.currency,
        settlement_row.wallet_id,
        settlement_row.merchant_payment_provider_account_id,
        line_row.provider_transaction_reference,
        line_row.amount_minor
      )
    THEN
      RAISE EXCEPTION
        'Settlement line must match its original captured payment and routing'
        USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.settlement_lines other_line
      WHERE other_line.payment_id = line_row.payment_id
        AND other_line.id <> line_row.id
    ) THEN
      RAISE EXCEPTION
        'Payment already appears in settlement history'
        USING ERRCODE = '23514';
    END IF;

    IF line_row.posting_transaction_id IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM public.ledger_transactions t
        WHERE t.id = line_row.posting_transaction_id
          AND t.type = 'payment_settled'
          AND t.payment_id = line_row.payment_id
          AND t.merchant_id = settlement_row.merchant_id
          AND t.mode = settlement_row.mode
          AND t.reversal_of IS NULL
          AND t.refund_id IS NULL
          AND t.payout_id IS NULL
      )
      OR EXISTS (
        SELECT 1
        FROM public.ledger_transactions t
        WHERE t.reversal_of = line_row.posting_transaction_id
      )
    THEN
      RAISE EXCEPTION
        'Settlement requires its immutable original posting journal'
        USING ERRCODE = '23514';
    END IF;

    SELECT
      COUNT(*),
      COUNT(*) FILTER (
        WHERE a.type = 'payment_provider_receivable'
          AND a.payment_provider_id = settlement_row.payment_provider_id
          AND a.wallet_id IS NULL
          AND a.mode = settlement_row.mode
          AND a.currency = settlement_row.currency
          AND a.normal_balance = 'debit'
          AND NOT a.allow_negative
          AND e.direction = 'credit'
          AND e.currency = settlement_row.currency
          AND e.amount_minor = line_row.amount_minor
      ),
      COUNT(*) FILTER (
        WHERE a.type = 'safeguarding_asset'
          AND a.payment_provider_id = settlement_row.payment_provider_id
          AND a.wallet_id IS NULL
          AND a.mode = settlement_row.mode
          AND a.currency = settlement_row.currency
          AND a.normal_balance = 'debit'
          AND NOT a.allow_negative
          AND e.direction = 'debit'
          AND e.currency = settlement_row.currency
          AND e.amount_minor = line_row.amount_minor - line_row.fee_minor
      ),
      COUNT(*) FILTER (
        WHERE a.type = 'merchant_pending'
          AND a.wallet_id = settlement_row.wallet_id
          AND a.mode = settlement_row.mode
          AND a.currency = settlement_row.currency
          AND a.normal_balance = 'credit'
          AND NOT a.allow_negative
          AND e.direction = 'debit'
          AND e.currency = settlement_row.currency
          AND e.amount_minor = line_row.amount_minor
      ),
      COUNT(*) FILTER (
        WHERE a.type = 'merchant_available'
          AND a.wallet_id = settlement_row.wallet_id
          AND a.mode = settlement_row.mode
          AND a.currency = settlement_row.currency
          AND a.normal_balance = 'credit'
          AND NOT a.allow_negative
          AND e.direction = 'credit'
          AND e.currency = settlement_row.currency
          AND e.amount_minor = line_row.amount_minor - line_row.fee_minor
      )
    INTO
      entry_count,
      receivable_count,
      safeguard_count,
      pending_count,
      available_count
    FROM public.ledger_entries e
    JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = line_row.posting_transaction_id;

    IF entry_count <> 4
      OR receivable_count <> 1
      OR safeguard_count <> 1
      OR pending_count <> 1
      OR available_count <> 1
    THEN
      RAISE EXCEPTION
        'Settlement must preserve its exact gross receivable/pending and net safeguard/available postings'
        USING ERRCODE = '23514';
    END IF;
  END LOOP;

  RETURN NULL;
END;
$function$;
