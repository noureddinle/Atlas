CREATE FUNCTION public.pot_transfers_check_completion()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  target_transfer_id UUID;
  pot_account_id UUID;

  transfer public.pot_transfers%ROWTYPE;
  completion public.ledger_transactions%ROWTYPE;

  entry_count BIGINT;
  matching_entries BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'pot_transfers' THEN
    target_transfer_id := NEW.id;
  ELSIF TG_TABLE_NAME = 'ledger_entries' THEN
    SELECT pot_transfer_id INTO target_transfer_id
    FROM public.ledger_transactions
    WHERE id = NEW.transaction_id;
  ELSE
    target_transfer_id := NEW.pot_transfer_id;
  END IF;

  IF target_transfer_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO transfer
  FROM public.pot_transfers
  WHERE id = target_transfer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pot transfer is unavailable'
      USING ERRCODE = '23514';
  END IF;

  IF transfer.status IN ('pending', 'processing') THEN
    IF transfer.completion_transaction_id IS NOT NULL OR EXISTS (
      SELECT 1
      FROM public.ledger_transactions
      WHERE reversal_of = transfer.reservation_transaction_id
    ) THEN
      RAISE EXCEPTION 'Unfinished pot transfer holds cannot be released'
        USING ERRCODE = '23514';
    END IF;

    RETURN NULL;
  END IF;

  SELECT * INTO completion
  FROM public.ledger_transactions
  WHERE id = transfer.completion_transaction_id
    AND merchant_id = transfer.merchant_id
    AND pot_transfer_id = transfer.id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Completed pot transfers require their own completion journal'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ledger_transactions
    WHERE reversal_of = completion.id
  ) THEN
    RAISE EXCEPTION 'Pot transfer completions cannot be reversed independently'
      USING ERRCODE = '23514';
  END IF;

  IF transfer.status IN ('failed', 'canceled') THEN
    IF completion.type <> 'adjustment'
      OR completion.reversal_of
        IS DISTINCT FROM transfer.reservation_transaction_id
    THEN
      RAISE EXCEPTION 'Released pot transfers require a reversal of their hold'
        USING ERRCODE = '23514';
    END IF;

    -- The existing ledger_check_reversal() guard verifies every entry
    -- is the exact opposite of the original reservation.
    RETURN NULL;
  END IF;

  IF completion.type::text <> 'pot_transfer'
    OR completion.reversal_of IS NOT NULL
  THEN
    RAISE EXCEPTION 'Successful pot transfers require a transfer completion journal'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ledger_transactions
    WHERE reversal_of = transfer.reservation_transaction_id
  ) THEN
    RAISE EXCEPTION 'Successful pot transfer holds cannot also be reversed'
      USING ERRCODE = '23514';
  END IF;

  SELECT ledger_account_id INTO pot_account_id
  FROM public.pots
  WHERE id = transfer.pot_id
    AND merchant_id = transfer.merchant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pot transfer ledger account is unavailable'
      USING ERRCODE = '23514';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (
      WHERE entry.amount_minor = transfer.amount_minor
        AND entry.currency = transfer.currency
        AND account.currency = transfer.currency
        AND account.wallet_id = transfer.wallet_id
        AND account.normal_balance = 'credit'
        AND NOT account.allow_negative
        AND account.payment_provider_id IS NULL
        AND (
          (
            entry.direction = 'debit' AND
            account.type = 'merchant_reserved'
          ) OR (
            entry.direction = 'credit' AND (
              (
                transfer.direction = 'in' AND
                account.type::text = 'merchant_pot' AND
                account.id = pot_account_id
              ) OR (
                transfer.direction = 'out' AND
                account.type = 'merchant_available'
              )
            )
          )
        )
    )
  INTO entry_count, matching_entries
  FROM public.ledger_entries AS entry
  JOIN public.ledger_accounts AS account
    ON account.id = entry.account_id
  WHERE entry.transaction_id = completion.id;

  -- The existing balanced-journal guard also requires debit = credit.
  IF entry_count <> 2 OR matching_entries <> 2 THEN
    RAISE EXCEPTION
      'Pot completion must move the exact amount from reserved to its destination'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER pot_transfers_completion
AFTER INSERT OR UPDATE ON public.pot_transfers
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.pot_transfers_check_completion();

CREATE CONSTRAINT TRIGGER pot_journals_completion
AFTER INSERT ON public.ledger_transactions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.pot_transfers_check_completion();

CREATE CONSTRAINT TRIGGER pot_entries_completion
AFTER INSERT ON public.ledger_entries
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.pot_transfers_check_completion();