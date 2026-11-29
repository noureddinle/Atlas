-- Transfers move money between a merchant's Main account (NULL pot) and pot
-- accounts in the same wallet: Main to pot, pot to Main and pot to pot.
ALTER TABLE public.pot_transfers
  ADD COLUMN source_pot_id UUID,
  ADD COLUMN destination_pot_id UUID;

-- Backfill the route of existing transfers from their recorded direction without
-- changing their identity, amounts, journals or provider references. User
-- triggers are paused only for this deterministic column copy; the CHECK
-- constraints below validate every resulting row.
ALTER TABLE public.pot_transfers DISABLE TRIGGER USER;

UPDATE public.pot_transfers
SET
  source_pot_id = CASE WHEN direction = 'out' THEN pot_id END,
  destination_pot_id = CASE WHEN direction = 'in' THEN pot_id END;

ALTER TABLE public.pot_transfers ENABLE TRIGGER USER;

ALTER TABLE public.pot_transfers
  DROP CONSTRAINT pot_transfers_source_earmark_direction_check,
  DROP CONSTRAINT pot_transfers_pot_context_fk,
  DROP COLUMN pot_id,
  DROP COLUMN direction,

  ADD CONSTRAINT pot_transfers_source_pot_fk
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
    ON DELETE RESTRICT,

  ADD CONSTRAINT pot_transfers_destination_pot_fk
    FOREIGN KEY (
      destination_pot_id,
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
    ON DELETE RESTRICT,

  ADD CONSTRAINT pot_transfers_route_check CHECK (
    (source_pot_id IS NOT NULL OR destination_pot_id IS NOT NULL) AND
    source_pot_id IS DISTINCT FROM destination_pot_id
  ),

  ADD CONSTRAINT pot_transfers_source_earmark_route_check CHECK (
    source_earmark_id IS NULL OR (
      source_pot_id IS NULL AND
      destination_pot_id IS NOT NULL
    )
  );

DROP TYPE public.pot_transfer_direction;

COMMENT ON COLUMN public.pot_transfers.source_pot_id IS
  'Source pot account; NULL means the wallet''s Main account.';

COMMENT ON COLUMN public.pot_transfers.destination_pot_id IS
  'Destination pot account; NULL means the wallet''s Main account.';

CREATE INDEX pot_transfers_merchant_idx
  ON public.pot_transfers (merchant_id, id DESC);

CREATE INDEX pot_transfers_source_pot_idx
  ON public.pot_transfers (merchant_id, source_pot_id, id DESC)
  WHERE source_pot_id IS NOT NULL;

CREATE INDEX pot_transfers_destination_pot_idx
  ON public.pot_transfers (merchant_id, destination_pot_id, id DESC)
  WHERE destination_pot_id IS NOT NULL;

CREATE INDEX pot_transfers_unfinished_wallet_idx
  ON public.pot_transfers (merchant_id, wallet_id)
  WHERE status IN ('pending', 'processing');

CREATE OR REPLACE FUNCTION public.pot_transfers_preserve_intent()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending'
      OR NEW.provider_transfer_reference IS NOT NULL
      OR NEW.completion_transaction_id IS NOT NULL
      OR NEW.failure_code IS NOT NULL
      OR NEW.started_at IS NOT NULL
      OR NEW.completed_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New pot transfers must start as unsent requests'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := statement_timestamp();
    NEW.updated_at := NEW.created_at;

    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id,
    NEW.merchant_id,
    NEW.source_pot_id,
    NEW.destination_pot_id,
    NEW.wallet_id,
    NEW.payment_provider_id,
    NEW.currency,
    NEW.amount_minor,
    NEW.idempotency_key,
    NEW.request_hash,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.merchant_id,
    OLD.source_pot_id,
    OLD.destination_pot_id,
    OLD.wallet_id,
    OLD.payment_provider_id,
    OLD.currency,
    OLD.amount_minor,
    OLD.idempotency_key,
    OLD.request_hash,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Pot transfer intent and routing are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status IN ('succeeded', 'failed', 'canceled') THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Completed pot transfers are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (
      OLD.status = 'pending' AND
      NEW.status IN ('processing', 'failed', 'canceled')
    ) OR (
      OLD.status = 'processing' AND
      NEW.status IN ('succeeded', 'failed')
    )
  ) THEN
    RAISE EXCEPTION 'Invalid pot transfer status transition'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.reservation_transaction_id IS NOT NULL
    AND NEW.reservation_transaction_id
      IS DISTINCT FROM OLD.reservation_transaction_id
  THEN
    RAISE EXCEPTION 'Pot transfer reservation is immutable once recorded'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status <> 'pending'
    AND OLD.reservation_transaction_id IS NULL
  THEN
    RAISE EXCEPTION 'Pot transfer processing requires a recorded reservation'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    statement_timestamp()
  );

  IF OLD.status = 'pending' AND NEW.status = 'processing' THEN
    NEW.started_at := NEW.updated_at;
  ELSIF NEW.started_at IS DISTINCT FROM OLD.started_at THEN
    RAISE EXCEPTION 'Pot transfer processing timestamp is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.provider_transfer_reference IS NOT NULL
    AND NEW.provider_transfer_reference
      IS DISTINCT FROM OLD.provider_transfer_reference
  THEN
    RAISE EXCEPTION 'Pot transfer provider reference is immutable once recorded'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.provider_transfer_reference IS NULL
    AND NEW.provider_transfer_reference IS NOT NULL
    AND OLD.status <> 'processing'
  THEN
    RAISE EXCEPTION 'Pot transfer provider results require a prior processing claim'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'failed' AND (
    (
      NEW.started_at IS NULL AND
      NEW.failure_code NOT IN (
        'wallet_not_eligible',
        'pot_not_eligible',
        'limits_exceeded'
      )
    ) OR (
      NEW.started_at IS NOT NULL AND
      NEW.failure_code NOT IN (
        'provider_rejected',
        'transfer_failed'
      )
    )
  ) THEN
    RAISE EXCEPTION 'Pot transfer failure code does not match its processing phase'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IN ('succeeded', 'failed', 'canceled') THEN
    NEW.completed_at := NEW.updated_at;
  ELSIF NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
    RAISE EXCEPTION 'Pot transfer completion timestamp requires a terminal outcome'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;
