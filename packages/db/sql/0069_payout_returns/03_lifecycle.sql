CREATE FUNCTION public.payout_returns_guard_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  payout public.payouts%ROWTYPE;
  source_pot public.pots%ROWTYPE;
  expected_pot_id UUID;
BEGIN
  -- Match the account workflows: merchant, wallet, source pot, then payout.
  PERFORM 1 FROM public.merchants
  WHERE id = NEW.merchant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout return merchant is unavailable'
      USING ERRCODE = '23514';
  END IF;

  PERFORM 1 FROM public.wallets
  WHERE id = NEW.wallet_id
    AND merchant_id = NEW.merchant_id
    AND currency = NEW.currency
    AND payment_provider_id = NEW.payment_provider_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout return wallet context is invalid'
      USING ERRCODE = '23514';
  END IF;

  -- Routing is immutable; preview it before taking the source-pot lock.
  SELECT * INTO payout
  FROM public.payouts
  WHERE id = NEW.payout_id
    AND merchant_id = NEW.merchant_id
    AND wallet_id = NEW.wallet_id
    AND payment_provider_id = NEW.payment_provider_id
    AND currency = NEW.currency;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout return does not match its payout'
      USING ERRCODE = '23514';
  END IF;

  IF payout.source_pot_id IS NOT NULL THEN
    SELECT * INTO source_pot
    FROM public.pots
    WHERE id = payout.source_pot_id
      AND merchant_id = payout.merchant_id
      AND wallet_id = payout.wallet_id
      AND payment_provider_id = payout.payment_provider_id
      AND currency = payout.currency
    FOR NO KEY UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Payout return source pot is unavailable'
        USING ERRCODE = '23514';
    END IF;

    IF source_pot.status::text = 'active' THEN
      expected_pot_id := source_pot.id;
    ELSIF source_pot.status::text NOT IN ('closing', 'closed') THEN
      RAISE EXCEPTION 'Payout return source pot state is invalid'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT * INTO payout FROM public.payouts
  WHERE id = NEW.payout_id
  FOR UPDATE;

  IF payout.status IS DISTINCT FROM 'paid'
    OR payout.paid_at IS NULL
    OR payout.request_hash IS NULL
    OR payout.reservation_transaction_id IS NULL
    OR payout.completion_transaction_id IS NULL
    OR payout.provider_transfer_reference IS NULL
  THEN
    RAISE EXCEPTION 'Only a confirmed paid payout can be returned'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.amount_minor IS DISTINCT FROM payout.amount_minor THEN
    RAISE EXCEPTION 'Payout return must credit the full principal without its fee'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.credited_pot_id IS DISTINCT FROM expected_pot_id THEN
    RAISE EXCEPTION 'Payout return must credit its active source pot or Main fallback'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.return_transaction_id IS NULL
    OR NEW.return_transaction_id IN (
      payout.reservation_transaction_id,
      payout.completion_transaction_id
    )
  THEN
    RAISE EXCEPTION 'Payout return requires a distinct return journal'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.returned_at IS NULL
    OR NOT isfinite(NEW.returned_at)
    OR NEW.returned_at < payout.paid_at
  THEN
    RAISE EXCEPTION 'Payout return timestamp must follow its paid timestamp'
      USING ERRCODE = '23514';
  END IF;

  -- Actual bank outcomes remain recordable for frozen wallets or inactive providers.
  NEW.created_at := statement_timestamp();
  RETURN NEW;
END;
$function$;

CREATE TRIGGER payout_returns_guard_insert
BEFORE INSERT ON public.payout_returns
FOR EACH ROW
EXECUTE FUNCTION public.payout_returns_guard_insert();

CREATE FUNCTION public.payout_returns_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Payout return records are append-only'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER payout_returns_no_update_delete
BEFORE UPDATE OR DELETE ON public.payout_returns
FOR EACH ROW
EXECUTE FUNCTION public.payout_returns_reject_mutation();

CREATE TRIGGER payout_returns_no_truncate
BEFORE TRUNCATE ON public.payout_returns
FOR EACH STATEMENT
EXECUTE FUNCTION public.payout_returns_reject_mutation();
