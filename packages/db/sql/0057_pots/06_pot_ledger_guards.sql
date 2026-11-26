CREATE INDEX pot_transfers_unfinished_pot_idx
  ON public.pot_transfers (merchant_id, pot_id)
  WHERE status IN ('pending', 'processing');

CREATE FUNCTION public.pots_check_ledger_state()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  target_pot_id UUID;
  target_account_id UUID;
  pot public.pots%ROWTYPE;
  account public.ledger_accounts%ROWTYPE;
  pot_balance BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'pots' THEN
    target_pot_id := NEW.id;

  ELSIF TG_TABLE_NAME = 'pot_transfers' THEN
    target_pot_id := NEW.pot_id;

  ELSIF TG_TABLE_NAME = 'ledger_accounts' THEN
    SELECT id INTO target_pot_id
    FROM public.pots
    WHERE ledger_account_id = NEW.id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pot ledger accounts require an owning pot'
        USING ERRCODE = '23514';
    END IF;

  ELSE
    IF TG_OP = 'DELETE' THEN
      target_account_id := OLD.account_id;
    ELSE
      target_account_id := NEW.account_id;
    END IF;

    SELECT id INTO target_pot_id
    FROM public.pots
    WHERE ledger_account_id = target_account_id;

    IF NOT FOUND THEN
      RETURN NULL;
    END IF;
  END IF;

  -- Serialize with lifecycle changes while allowing foreign-key checks.
  SELECT * INTO pot
  FROM public.pots
  WHERE id = target_pot_id
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pot ledger context is unavailable'
      USING ERRCODE = '23514';
  END IF;

  SELECT * INTO account
  FROM public.ledger_accounts
  WHERE id = pot.ledger_account_id;

  IF NOT FOUND
    OR account.type::text <> 'merchant_pot'
    OR account.code IS DISTINCT FROM ('pot:' || pot.id::text)
  THEN
    RAISE EXCEPTION 'Pot ledger account type or code is invalid'
      USING ERRCODE = '23514';
  END IF;

  SELECT balance_minor INTO pot_balance
  FROM public.account_balances
  WHERE account_id = pot.ledger_account_id;

  IF NOT FOUND OR pot_balance < 0 THEN
    RAISE EXCEPTION 'Pot ledger balance is missing or invalid'
      USING ERRCODE = '23514';
  END IF;

  IF pot.status <> 'active' AND (
    pot_balance <> 0 OR EXISTS (
      SELECT 1
      FROM public.pot_transfers AS transfer
      WHERE transfer.merchant_id = pot.merchant_id
        AND transfer.pot_id = pot.id
        AND transfer.status IN ('pending', 'processing')
    )
  ) THEN
    RAISE EXCEPTION 'Inactive pots must be empty with no unfinished transfers'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER pots_ledger_state
AFTER INSERT OR UPDATE ON public.pots
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.pots_check_ledger_state();

CREATE CONSTRAINT TRIGGER ledger_accounts_pot_ledger_state
AFTER INSERT ON public.ledger_accounts
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
WHEN (NEW.type::text = 'merchant_pot')
EXECUTE FUNCTION public.pots_check_ledger_state();

CREATE CONSTRAINT TRIGGER account_balances_pot_ledger_state
AFTER INSERT OR UPDATE OR DELETE ON public.account_balances
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.pots_check_ledger_state();

CREATE CONSTRAINT TRIGGER pot_transfers_pot_ledger_state
AFTER INSERT OR UPDATE ON public.pot_transfers
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.pots_check_ledger_state();