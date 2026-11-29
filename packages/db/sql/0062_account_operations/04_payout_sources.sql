-- A payout names one source account: the Main account (NULL pot) or one pot
-- in the same wallet. Existing payouts were all funded by their wallet's Main.
ALTER TABLE public.payouts
  ADD COLUMN source_pot_id UUID,
  ADD CONSTRAINT payouts_source_pot_fk
    FOREIGN KEY (
      source_pot_id,
      merchant_id,
      wallet_id,
      currency,
      payment_provider_id
    )
    REFERENCES public.pots (
      id,
      merchant_id,
      wallet_id,
      currency,
      payment_provider_id
    )
    ON DELETE RESTRICT;

CREATE INDEX payouts_source_pot_unfinished_idx
  ON public.payouts (merchant_id, source_pot_id)
  WHERE source_pot_id IS NOT NULL
    AND status IN ('requested', 'processing');

COMMENT ON COLUMN public.payouts.source_pot_id IS
  'Pot account funding the payout; NULL means the wallet''s Main account.';

COMMENT ON COLUMN public.payouts.account_verification_id IS
  'Historical ownership verification pinned by payouts requested before recipient confirmation. New payouts require an active recipient instead.';

CREATE OR REPLACE FUNCTION public.payouts_preserve_intent()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.request_hash IS NULL
      OR NEW.payment_provider_id IS NULL
      OR NEW.provider_account_id IS NULL
    THEN
      RAISE EXCEPTION 'New payouts require routing and request metadata'
        USING ERRCODE = '23514';
    END IF;

    -- Ownership verification no longer establishes payout eligibility.
    IF NEW.account_verification_id IS NOT NULL THEN
      RAISE EXCEPTION 'New payouts use active-recipient eligibility'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.status <> 'requested'
      OR NEW.provider_transfer_reference IS NOT NULL
      OR NEW.paid_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New payouts must start as unsent requests'
        USING ERRCODE = '23514';
    END IF;

    NEW.requested_at := statement_timestamp();
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id, NEW.merchant_id, NEW.wallet_id, NEW.source_pot_id, NEW.account_id,
    NEW.currency, NEW.amount_minor, NEW.fee_minor, NEW.idempotency_key,
    NEW.payment_provider_id, NEW.provider_account_id,
    NEW.account_verification_id, NEW.request_hash, NEW.requested_at
  ) IS DISTINCT FROM ROW(
    OLD.id, OLD.merchant_id, OLD.wallet_id, OLD.source_pot_id, OLD.account_id,
    OLD.currency, OLD.amount_minor, OLD.fee_minor, OLD.idempotency_key,
    OLD.payment_provider_id, OLD.provider_account_id,
    OLD.account_verification_id, OLD.request_hash, OLD.requested_at
  ) THEN
    RAISE EXCEPTION 'Payout intent, source and destination are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.reservation_transaction_id IS NOT NULL
    AND NEW.reservation_transaction_id IS DISTINCT FROM OLD.reservation_transaction_id
  THEN
    RAISE EXCEPTION 'Payout reservation reference is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.completion_transaction_id IS NOT NULL
    AND NEW.completion_transaction_id IS DISTINCT FROM OLD.completion_transaction_id
  THEN
    RAISE EXCEPTION 'Payout completion reference is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.provider_transfer_reference IS NOT NULL
    AND NEW.provider_transfer_reference IS DISTINCT FROM OLD.provider_transfer_reference
  THEN
    RAISE EXCEPTION 'Payout payment_provider reference is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status = 'requested' AND NEW.status IN ('processing', 'failed', 'canceled')) OR
    (OLD.status = 'processing' AND NEW.status IN ('paid', 'failed'))
  ) THEN
    RAISE EXCEPTION 'Invalid payout status transition'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END;
$function$;

-- Eligibility is enforced when a payout is requested and again when it is
-- claimed for dispatch. Repositories lock merchant, wallet, pot and recipient
-- in that order before writing; these reads re-check the locked state.
CREATE FUNCTION public.payouts_guard_eligibility()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  merchant_status public.merchant_status;
  wallet_status public.wallet_status;
  pot_status_text TEXT;
  recipient_status public.recipient_status;
BEGIN
  IF TG_OP = 'UPDATE' AND NOT (
    OLD.status = 'requested' AND NEW.status = 'processing'
  ) THEN
    RETURN NEW;
  END IF;

  SELECT status INTO merchant_status
  FROM public.merchants
  WHERE id = NEW.merchant_id;

  IF merchant_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'Payouts require an approved merchant'
      USING ERRCODE = '23514';
  END IF;

  SELECT status INTO wallet_status
  FROM public.wallets
  WHERE id = NEW.wallet_id
    AND merchant_id = NEW.merchant_id;

  IF wallet_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Payout source wallet must be active'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.source_pot_id IS NOT NULL THEN
    SELECT status::text INTO pot_status_text
    FROM public.pots
    WHERE id = NEW.source_pot_id
      AND merchant_id = NEW.merchant_id
      AND wallet_id = NEW.wallet_id;

    IF pot_status_text IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'Payout source pot account must be active'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT a.recipient_status INTO recipient_status
  FROM public.accounts AS a
  WHERE a.id = NEW.account_id
    AND a.merchant_id = NEW.merchant_id
  FOR SHARE;

  IF recipient_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Payouts require an active confirmed recipient'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER payouts_guard_eligibility
BEFORE INSERT OR UPDATE OF status ON public.payouts
FOR EACH ROW
EXECUTE FUNCTION public.payouts_guard_eligibility();

CREATE OR REPLACE FUNCTION public.payouts_check_reservation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  target_id UUID;
  journal public.ledger_transactions%ROWTYPE;
  payout public.payouts%ROWTYPE;
  source_account_id UUID;
  total NUMERIC;
  matching_entries BIGINT;
  entry_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'payouts' THEN
    target_id := NEW.id;
  ELSE
    IF TG_TABLE_NAME = 'ledger_entries' THEN
      SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
    ELSE
      journal := NEW;
    END IF;
    target_id := journal.payout_id;
    IF target_id IS NULL AND journal.reversal_of IS NOT NULL THEN
      SELECT payout_id INTO target_id FROM public.ledger_transactions WHERE id = journal.reversal_of;
    END IF;
  END IF;
  IF target_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO payout FROM public.payouts WHERE id = target_id;
  IF NOT FOUND OR payout.request_hash IS NULL THEN RETURN NULL; END IF;

  IF payout.reservation_transaction_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.ledger_transactions
    WHERE id = payout.reservation_transaction_id AND payout_id = payout.id
      AND merchant_id = payout.merchant_id AND type = 'payout_requested'
  ) THEN
    RAISE EXCEPTION 'Payout requires its own reservation journal' USING ERRCODE = '23514';
  END IF;

  IF payout.source_pot_id IS NOT NULL THEN
    SELECT ledger_account_id INTO source_account_id
    FROM public.pots
    WHERE id = payout.source_pot_id AND merchant_id = payout.merchant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Payout source pot account is unavailable' USING ERRCODE = '23514';
    END IF;
  END IF;

  total := payout.amount_minor::numeric + payout.fee_minor::numeric;
  SELECT COUNT(*), COUNT(*) FILTER (
    WHERE e.currency = payout.currency AND e.amount_minor::numeric = total
      AND a.wallet_id = payout.wallet_id AND a.currency = payout.currency
      AND a.normal_balance = 'credit' AND NOT a.allow_negative
      AND (
        (e.direction = 'debit' AND (
          (payout.source_pot_id IS NULL AND a.type = 'merchant_available') OR
          (payout.source_pot_id IS NOT NULL AND a.type::text = 'merchant_pot'
            AND a.id = source_account_id)
        ))
        OR (a.type = 'merchant_reserved' AND e.direction = 'credit')
      )
  ) INTO entry_count, matching_entries
  FROM public.ledger_entries AS e JOIN public.ledger_accounts AS a ON a.id = e.account_id
  WHERE e.transaction_id = payout.reservation_transaction_id;
  IF entry_count <> 2 OR matching_entries <> 2 THEN
    RAISE EXCEPTION 'Payout reservation must move the exact total from its source account to reserved'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.ledger_transactions
    WHERE payout_id = payout.id AND type = 'payout_requested'
      AND id <> payout.reservation_transaction_id
  ) THEN
    RAISE EXCEPTION 'Payout cannot have another reservation journal' USING ERRCODE = '23514';
  END IF;

  IF payout.status IN ('requested', 'processing') THEN
    IF payout.completion_transaction_id IS NOT NULL OR EXISTS (
      SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payout.reservation_transaction_id
    ) THEN
      RAISE EXCEPTION 'Active payout reservation cannot be released' USING ERRCODE = '23514';
    END IF;
  ELSIF payout.status IN ('failed', 'canceled') THEN
    IF payout.completion_transaction_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.ledger_transactions
      WHERE id = payout.completion_transaction_id AND payout_id = payout.id
        AND reversal_of = payout.reservation_transaction_id
    ) THEN
      RAISE EXCEPTION 'Released payout requires an exact reversal of its reservation'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    IF payout.paid_at IS NULL OR payout.provider_transfer_reference IS NULL
      OR payout.completion_transaction_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.ledger_transactions
        WHERE id = payout.completion_transaction_id AND payout_id = payout.id
          AND type = 'payout_paid'
      )
    THEN
      RAISE EXCEPTION 'Paid payout requires payment_provider confirmation and a completion journal'
        USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payout.reservation_transaction_id) THEN
      RAISE EXCEPTION 'Paid payout reservation cannot also be reversed' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF payout.completion_transaction_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payout.completion_transaction_id
  ) THEN
    RAISE EXCEPTION 'Payout completion cannot be reversed independently' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$function$;
