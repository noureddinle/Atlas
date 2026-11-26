CREATE INDEX ledger_transactions_pot_transfer_idx
  ON public.ledger_transactions (pot_transfer_id)
  WHERE pot_transfer_id IS NOT NULL;

CREATE FUNCTION public.pot_transfers_check_reservation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  target_transfer_id UUID;
  journal_id UUID;
  original_transfer_id UUID;
  pot_account_id UUID;

  journal public.ledger_transactions%ROWTYPE;
  transfer public.pot_transfers%ROWTYPE;

  entry_count BIGINT;
  matching_entries BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'pot_transfers' THEN
    target_transfer_id := NEW.id;
  ELSE
    IF TG_TABLE_NAME = 'ledger_entries' THEN
      journal_id := NEW.transaction_id;
    ELSE
      journal_id := NEW.id;
    END IF;

    SELECT * INTO journal
    FROM public.ledger_transactions
    WHERE id = journal_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pot transfer journal is unavailable'
        USING ERRCODE = '23514';
    END IF;

    -- A reversal must preserve the original transfer association.
    IF journal.reversal_of IS NOT NULL THEN
      SELECT pot_transfer_id INTO original_transfer_id
      FROM public.ledger_transactions
      WHERE id = journal.reversal_of;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Original ledger journal is unavailable'
          USING ERRCODE = '23514';
      END IF;

      IF journal.pot_transfer_id
        IS DISTINCT FROM original_transfer_id
      THEN
        RAISE EXCEPTION 'Reversals must preserve their pot transfer'
          USING ERRCODE = '23514';
      END IF;
    END IF;

    target_transfer_id := journal.pot_transfer_id;

    IF target_transfer_id IS NULL THEN
      IF EXISTS (
        SELECT 1
        FROM public.ledger_entries AS entry
        JOIN public.ledger_accounts AS account
          ON account.id = entry.account_id
        WHERE entry.transaction_id = journal.id
          AND account.type::text = 'merchant_pot'
      ) THEN
        RAISE EXCEPTION 'Pot ledger entries require a linked transfer'
          USING ERRCODE = '23514';
      END IF;

      RETURN NULL;
    END IF;
  END IF;

  -- Reload the final row: the reservation is attached after insertion.
  SELECT * INTO transfer
  FROM public.pot_transfers
  WHERE id = target_transfer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pot transfer is unavailable'
      USING ERRCODE = '23514';
  END IF;

  IF transfer.reservation_transaction_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.ledger_transactions
    WHERE id = transfer.reservation_transaction_id
      AND merchant_id = transfer.merchant_id
      AND pot_transfer_id = transfer.id
      AND type = 'hold'
      AND reversal_of IS NULL
  ) THEN
    RAISE EXCEPTION 'Pot transfer requires its own reservation journal'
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
            entry.direction = 'debit' AND (
              (
                transfer.direction = 'in' AND
                account.type = 'merchant_available'
              ) OR (
                transfer.direction = 'out' AND
                account.type::text = 'merchant_pot' AND
                account.id = pot_account_id
              )
            )
          ) OR (
            entry.direction = 'credit' AND
            account.type = 'merchant_reserved'
          )
        )
    )
  INTO entry_count, matching_entries
  FROM public.ledger_entries AS entry
  JOIN public.ledger_accounts AS account
    ON account.id = entry.account_id
  WHERE entry.transaction_id = transfer.reservation_transaction_id;

  IF entry_count <> 2 OR matching_entries <> 2 THEN
    RAISE EXCEPTION
      'Pot reservation must move the exact amount from its source to reserved'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ledger_transactions
    WHERE pot_transfer_id = transfer.id
      AND id IS DISTINCT FROM transfer.reservation_transaction_id
      AND id IS DISTINCT FROM transfer.completion_transaction_id
  ) THEN
    RAISE EXCEPTION
      'Pot transfers may only have reservation and completion journals'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER pot_transfers_reservation
AFTER INSERT OR UPDATE ON public.pot_transfers
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.pot_transfers_check_reservation();

CREATE CONSTRAINT TRIGGER pot_journals_reservation
AFTER INSERT ON public.ledger_transactions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.pot_transfers_check_reservation();

CREATE CONSTRAINT TRIGGER pot_entries_reservation
AFTER INSERT ON public.ledger_entries
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.pot_transfers_check_reservation();