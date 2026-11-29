ALTER TABLE public.ledger_transactions
  ADD CONSTRAINT ledger_transactions_payout_return_binding_check CHECK (
    type::text <> 'payout_returned' OR (
      payout_id IS NOT NULL
      AND merchant_id IS NOT NULL
      AND payment_id IS NULL
      AND refund_id IS NULL
      AND pot_transfer_id IS NULL
      AND reversal_of IS NULL
    )
  );

CREATE FUNCTION public.payout_returns_validate_journal(payout_key UUID)
RETURNS void
LANGUAGE plpgsql
AS $function$
DECLARE
  bank_return public.payout_returns%ROWTYPE;
  payout public.payouts%ROWTYPE;
  journal public.ledger_transactions%ROWTYPE;
  credited_account_id UUID;
  entry_count BIGINT;
  asset_count BIGINT;
  credit_count BIGINT;
BEGIN
  SELECT * INTO bank_return FROM public.payout_returns
  WHERE payout_id = payout_key;

  IF NOT FOUND THEN
    IF EXISTS (
      SELECT 1 FROM public.ledger_transactions
      WHERE payout_id = payout_key AND type::text = 'payout_returned'
    ) THEN
      RAISE EXCEPTION 'Payout return journal requires its return record'
        USING ERRCODE = '23514';
    END IF;
    RETURN;
  END IF;

  SELECT * INTO payout FROM public.payouts WHERE id = payout_key;
  IF NOT FOUND
    OR payout.status IS DISTINCT FROM 'paid'
    OR payout.request_hash IS NULL
    OR bank_return.merchant_id IS DISTINCT FROM payout.merchant_id
    OR bank_return.wallet_id IS DISTINCT FROM payout.wallet_id
    OR bank_return.payment_provider_id IS DISTINCT FROM payout.payment_provider_id
    OR bank_return.currency IS DISTINCT FROM payout.currency
    OR bank_return.amount_minor IS DISTINCT FROM payout.amount_minor
  THEN
    RAISE EXCEPTION 'Payout return must match a paid payout and its full principal'
      USING ERRCODE = '23514';
  END IF;

  SELECT * INTO journal FROM public.ledger_transactions
  WHERE id = bank_return.return_transaction_id;

  IF NOT FOUND
    OR journal.type::text <> 'payout_returned'
    OR journal.merchant_id IS DISTINCT FROM payout.merchant_id
    OR journal.payout_id IS DISTINCT FROM payout.id
    OR journal.request_hash IS NULL
    OR journal.reversal_of IS NOT NULL
    OR journal.payment_id IS NOT NULL
    OR journal.refund_id IS NOT NULL
    OR journal.pot_transfer_id IS NOT NULL
    OR journal.id IN (payout.reservation_transaction_id, payout.completion_transaction_id)
  THEN
    RAISE EXCEPTION 'Payout return requires its own principal-only return journal'
      USING ERRCODE = '23514';
  END IF;

  IF bank_return.credited_pot_id IS NULL THEN
    SELECT id INTO credited_account_id FROM public.ledger_accounts
    WHERE wallet_id = payout.wallet_id
      AND type = 'merchant_available'
      AND currency = payout.currency;
  ELSE
    -- Validate the pinned historical destination, not its later lifecycle state.
    SELECT ledger_account_id INTO credited_account_id FROM public.pots
    WHERE id = bank_return.credited_pot_id
      AND id = payout.source_pot_id
      AND merchant_id = payout.merchant_id
      AND wallet_id = payout.wallet_id
      AND currency = payout.currency
      AND payment_provider_id = payout.payment_provider_id;
  END IF;

  IF credited_account_id IS NULL THEN
    RAISE EXCEPTION 'Payout return credited account is unavailable'
      USING ERRCODE = '23514';
  END IF;

  SELECT COUNT(*),
    COUNT(*) FILTER (
      WHERE account.type = 'safeguarding_asset'
        AND account.payment_provider_id = payout.payment_provider_id
        AND account.wallet_id IS NULL
        AND account.normal_balance = 'debit' AND NOT account.allow_negative
        AND account.currency = payout.currency
        AND entry.currency = payout.currency
        AND entry.direction = 'debit' AND entry.amount_minor = payout.amount_minor
    ),
    COUNT(*) FILTER (
      WHERE account.id = credited_account_id
        AND account.wallet_id = payout.wallet_id
        AND account.payment_provider_id IS NULL
        AND account.normal_balance = 'credit' AND NOT account.allow_negative
        AND account.currency = payout.currency
        AND entry.currency = payout.currency
        AND entry.direction = 'credit' AND entry.amount_minor = payout.amount_minor
        AND (
          (bank_return.credited_pot_id IS NULL AND account.type = 'merchant_available')
          OR (bank_return.credited_pot_id IS NOT NULL AND account.type::text = 'merchant_pot')
        )
    )
  INTO entry_count, asset_count, credit_count
  FROM public.ledger_entries AS entry
  JOIN public.ledger_accounts AS account ON account.id = entry.account_id
  WHERE entry.transaction_id = journal.id;

  IF entry_count <> 2 OR asset_count <> 1 OR credit_count <> 1 THEN
    RAISE EXCEPTION 'Payout return journal must credit exactly the principal and retain the fee'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.ledger_transactions
    WHERE reversal_of = journal.id
  ) THEN
    RAISE EXCEPTION 'Payout return journal cannot be reversed independently'
      USING ERRCODE = '23514';
  END IF;
END;
$function$;

CREATE FUNCTION public.payout_returns_check_journal()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  PERFORM public.payout_returns_validate_journal(NEW.payout_id);
  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER payout_returns_journal_consistent
AFTER INSERT ON public.payout_returns
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.payout_returns_check_journal();

CREATE OR REPLACE FUNCTION public.payouts_check_completion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    target_id UUID;
    journal public.ledger_transactions%ROWTYPE;
    payout public.payouts%ROWTYPE;
    entry_count BIGINT;
    reserved_count BIGINT;
    asset_count BIGINT;
    fee_count BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'payouts' THEN target_id := NEW.id;
    ELSE
        IF TG_TABLE_NAME = 'ledger_entries' THEN
            SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
        ELSE journal := NEW; END IF;
        target_id := journal.payout_id;
        IF target_id IS NULL AND journal.reversal_of IS NOT NULL THEN
            SELECT payout_id INTO target_id FROM public.ledger_transactions WHERE id = journal.reversal_of;
        END IF;
    END IF;
    IF target_id IS NULL THEN RETURN NULL; END IF;
    SELECT * INTO payout FROM public.payouts WHERE id = target_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    -- Ledger and entry triggers also reject orphaned or malformed return journals.
    PERFORM public.payout_returns_validate_journal(payout.id);
    IF payout.request_hash IS NULL THEN RETURN NULL; END IF;

    IF payout.status IN ('processing', 'paid', 'failed') AND payout.processing_started_at IS NULL THEN
        RAISE EXCEPTION 'Payout must be claimed before processing or confirmation' USING ERRCODE = '23514';
    END IF;
    IF payout.status IN ('requested', 'canceled') AND payout.processing_started_at IS NOT NULL THEN
        RAISE EXCEPTION 'Unsent payout cannot have processing history' USING ERRCODE = '23514';
    END IF;
    IF payout.status = 'failed' AND (payout.provider_transfer_reference IS NULL OR payout.failure_reason IS NULL
        OR payout.failure_reason NOT IN ('rejected', 'invalid_destination', 'account_closed',
            'compliance_rejected', 'insufficient_partner_funds',
            'insufficient_payment_provider_funds', 'transfer_failed')) THEN
        RAISE EXCEPTION 'Failed payout requires a definitive normalized payment_provider result' USING ERRCODE = '23514';
    END IF;

    -- Keep the reservation and completion checks, allowing only the one
    -- additional journal pinned by a fully validated bank-return record.
    IF EXISTS (
        SELECT 1 FROM public.ledger_transactions t WHERE t.payout_id = payout.id
          AND t.id IS DISTINCT FROM payout.reservation_transaction_id
          AND t.id IS DISTINCT FROM payout.completion_transaction_id
          AND NOT EXISTS (
            SELECT 1 FROM public.payout_returns AS bank_return
            WHERE bank_return.payout_id = payout.id
              AND bank_return.return_transaction_id = t.id
          )
    ) THEN
        RAISE EXCEPTION 'Payout journal is not linked to its reservation or completion' USING ERRCODE = '23514';
    END IF;
    IF payout.status <> 'paid' THEN RETURN NULL; END IF;

    SELECT COUNT(*),
      COUNT(*) FILTER (WHERE a.type = 'merchant_reserved' AND a.wallet_id = payout.wallet_id
        AND a.normal_balance = 'credit' AND NOT a.allow_negative AND e.direction = 'debit'
        AND e.amount_minor::numeric = payout.amount_minor::numeric + payout.fee_minor::numeric
        AND e.currency = payout.currency AND a.currency = payout.currency),
      COUNT(*) FILTER (WHERE a.type = 'safeguarding_asset' AND a.payment_provider_id = payout.payment_provider_id
        AND a.wallet_id IS NULL AND a.normal_balance = 'debit' AND NOT a.allow_negative
        AND e.direction = 'credit' AND e.amount_minor = payout.amount_minor
        AND e.currency = payout.currency AND a.currency = payout.currency),
      COUNT(*) FILTER (WHERE a.type = 'fees_revenue' AND a.wallet_id IS NULL AND a.payment_provider_id IS NULL
        AND a.normal_balance = 'credit' AND NOT a.allow_negative
        AND e.direction = 'credit' AND e.amount_minor = payout.fee_minor
        AND e.currency = payout.currency AND a.currency = payout.currency)
      INTO entry_count, reserved_count, asset_count, fee_count
    FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = payout.completion_transaction_id;
    IF reserved_count <> 1 OR asset_count <> 1 OR
        (payout.fee_minor = 0 AND (entry_count <> 2 OR fee_count <> 0)) OR
        (payout.fee_minor > 0 AND (entry_count <> 3 OR fee_count <> 1)) THEN
        RAISE EXCEPTION 'Paid payout journal must consume its exact hold, payment_provider principal and fee'
            USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;
