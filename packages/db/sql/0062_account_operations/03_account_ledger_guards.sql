-- Reservations debit the source account and credit the wallet reserved bucket.
-- Pot ledger entries belong either to a transfer or to a pot-funded payout.
CREATE OR REPLACE FUNCTION public.pot_transfers_check_reservation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  target_transfer_id UUID;
  journal_id UUID;
  original_transfer_id UUID;
  payout_reference UUID;
  source_account_id UUID;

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
      payout_reference := journal.payout_id;

      IF payout_reference IS NULL AND journal.reversal_of IS NOT NULL THEN
        SELECT payout_id INTO payout_reference
        FROM public.ledger_transactions
        WHERE id = journal.reversal_of;
      END IF;

      IF EXISTS (
        SELECT 1
        FROM public.ledger_entries AS entry
        JOIN public.ledger_accounts AS account
          ON account.id = entry.account_id
        WHERE entry.transaction_id = journal.id
          AND account.type::text = 'merchant_pot'
          AND NOT EXISTS (
            SELECT 1
            FROM public.payouts AS payout
            JOIN public.pots AS pot
              ON pot.id = payout.source_pot_id
             AND pot.merchant_id = payout.merchant_id
            WHERE payout.id = payout_reference
              AND pot.ledger_account_id = account.id
          )
      ) THEN
        RAISE EXCEPTION 'Pot ledger entries require a linked transfer or pot-funded payout'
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

  IF transfer.source_pot_id IS NOT NULL THEN
    SELECT ledger_account_id INTO source_account_id
    FROM public.pots
    WHERE id = transfer.source_pot_id
      AND merchant_id = transfer.merchant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pot transfer source account is unavailable'
        USING ERRCODE = '23514';
    END IF;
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
                transfer.source_pot_id IS NULL AND
                account.type = 'merchant_available'
              ) OR (
                transfer.source_pot_id IS NOT NULL AND
                account.type::text = 'merchant_pot' AND
                account.id = source_account_id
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

CREATE OR REPLACE FUNCTION public.pot_transfers_check_completion()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  target_transfer_id UUID;
  destination_account_id UUID;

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

    -- ledger_check_reversal() verifies the exact inversion of the hold.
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

  IF transfer.destination_pot_id IS NOT NULL THEN
    SELECT ledger_account_id INTO destination_account_id
    FROM public.pots
    WHERE id = transfer.destination_pot_id
      AND merchant_id = transfer.merchant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pot transfer destination account is unavailable'
        USING ERRCODE = '23514';
    END IF;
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
                transfer.destination_pot_id IS NULL AND
                account.type = 'merchant_available'
              ) OR (
                transfer.destination_pot_id IS NOT NULL AND
                account.type::text = 'merchant_pot' AND
                account.id = destination_account_id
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

  IF entry_count <> 2 OR matching_entries <> 2 THEN
    RAISE EXCEPTION
      'Pot completion must move the exact amount from reserved to its destination'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.pots_check_ledger_state()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  target_pot_ids UUID[];
  target_pot_id UUID;
  target_account_id UUID;
  pot public.pots%ROWTYPE;
  account public.ledger_accounts%ROWTYPE;
  pot_balance BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'pots' THEN
    target_pot_ids := ARRAY[NEW.id];

  ELSIF TG_TABLE_NAME = 'pot_transfers' THEN
    SELECT array_agg(id ORDER BY id) INTO target_pot_ids
    FROM unnest(ARRAY[NEW.source_pot_id, NEW.destination_pot_id]) AS id
    WHERE id IS NOT NULL;

  ELSIF TG_TABLE_NAME = 'ledger_accounts' THEN
    SELECT array_agg(id) INTO target_pot_ids
    FROM public.pots
    WHERE ledger_account_id = NEW.id;

    IF target_pot_ids IS NULL THEN
      RAISE EXCEPTION 'Pot ledger accounts require an owning pot'
        USING ERRCODE = '23514';
    END IF;

  ELSE
    IF TG_OP = 'DELETE' THEN
      target_account_id := OLD.account_id;
    ELSE
      target_account_id := NEW.account_id;
    END IF;

    SELECT array_agg(id) INTO target_pot_ids
    FROM public.pots
    WHERE ledger_account_id = target_account_id;

    IF target_pot_ids IS NULL THEN
      RETURN NULL;
    END IF;
  END IF;

  FOREACH target_pot_id IN ARRAY target_pot_ids LOOP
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

    IF pot.status::text <> 'active' AND (
      pot_balance <> 0
      OR EXISTS (
        SELECT 1
        FROM public.pot_transfers AS transfer
        WHERE transfer.merchant_id = pot.merchant_id
          AND (
            transfer.source_pot_id = pot.id OR
            transfer.destination_pot_id = pot.id
          )
          AND transfer.status IN ('pending', 'processing')
      )
      OR EXISTS (
        SELECT 1
        FROM public.payouts AS payout
        WHERE payout.merchant_id = pot.merchant_id
          AND payout.source_pot_id = pot.id
          AND payout.status IN ('requested', 'processing')
      )
    ) THEN
      RAISE EXCEPTION 'Inactive pots must be empty with no unfinished money movements'
        USING ERRCODE = '23514';
    END IF;
  END LOOP;

  RETURN NULL;
END;
$function$;
