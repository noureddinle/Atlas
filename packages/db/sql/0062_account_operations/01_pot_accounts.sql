-- Pots are partner-backed accounts; closing waits for a provider-confirmed outcome.
ALTER TYPE public.pot_status ADD VALUE 'closing' BEFORE 'closed';

ALTER TABLE public.pots
  ADD COLUMN rib_last4 CHAR(4),
  ADD COLUMN closing_started_at TIMESTAMPTZ,

  -- Text comparisons support the enum label added in this transaction.
  DROP CONSTRAINT pots_active_provider_check,
  ADD CONSTRAINT pots_active_provider_check CHECK (
    status::text NOT IN ('active', 'closing') OR (
      provider_pot_reference IS NOT NULL AND
      opening_started_at IS NOT NULL
    )
  ),

  ADD CONSTRAINT pots_rib_suffix_check CHECK (
    rib_last4 IS NULL OR (
      rib_last4 ~ '^[0-9]{4}$' AND
      provider_pot_reference IS NOT NULL
    )
  ),

  ADD CONSTRAINT pots_closing_state_check CHECK (
    closing_started_at IS NULL OR (
      status::text IN ('closing', 'closed') AND
      isfinite(closing_started_at) AND
      closing_started_at >= created_at AND
      closing_started_at <= updated_at
    )
  );

COMMENT ON COLUMN public.pots.rib_last4 IS
  'Last four digits of the partner account identifier; recorded with a provider-confirmed activation.';

COMMENT ON COLUMN public.pots.closing_started_at IS
  'Claim time of the provider closure request; cleared only when the partner definitively refuses closure.';

CREATE OR REPLACE FUNCTION public.pots_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status::text <> 'opening'
      OR NEW.provider_pot_reference IS NOT NULL
      OR NEW.opening_started_at IS NOT NULL
      OR NEW.rib_last4 IS NOT NULL
      OR NEW.closing_started_at IS NOT NULL
      OR NEW.closed_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New pots must start with an unsent opening request'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := statement_timestamp();
    NEW.updated_at := NEW.created_at;

    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id,
    NEW.merchant_id,
    NEW.wallet_id,
    NEW.payment_provider_id,
    NEW.ledger_account_id,
    NEW.currency,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.merchant_id,
    OLD.wallet_id,
    OLD.payment_provider_id,
    OLD.ledger_account_id,
    OLD.currency,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Pot identity, ownership and ledger account are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status::text = 'closed' THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Closed pots are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status::text = 'opening' AND NEW.status::text IN ('active', 'failed')) OR
    (OLD.status::text = 'active' AND NEW.status::text = 'closing') OR
    (OLD.status::text = 'closing' AND NEW.status::text IN ('closed', 'active')) OR
    (OLD.status::text = 'failed' AND NEW.status::text = 'closed')
  ) THEN
    RAISE EXCEPTION 'Invalid pot status transition'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    statement_timestamp()
  );

  IF NEW.opening_started_at IS DISTINCT FROM OLD.opening_started_at THEN
    IF OLD.opening_started_at IS NOT NULL
      OR NEW.opening_started_at IS NULL
      OR OLD.status::text <> 'opening'
      OR NEW.status::text <> 'opening'
    THEN
      RAISE EXCEPTION 'Pot opening can only be claimed once'
        USING ERRCODE = '23514';
    END IF;

    NEW.opening_started_at := NEW.updated_at;
  END IF;

  IF OLD.provider_pot_reference IS NOT NULL
    AND NEW.provider_pot_reference IS DISTINCT FROM OLD.provider_pot_reference
  THEN
    RAISE EXCEPTION 'Pot provider reference is immutable once recorded'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.provider_pot_reference IS NULL
    AND NEW.provider_pot_reference IS NOT NULL
    AND (
      OLD.status::text <> 'opening' OR
      OLD.opening_started_at IS NULL
    )
  THEN
    RAISE EXCEPTION 'Pot provider results require a prior opening claim'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status::text = 'active' AND OLD.opening_started_at IS NULL THEN
    RAISE EXCEPTION 'Pot activation requires a prior opening claim'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.rib_last4 IS DISTINCT FROM OLD.rib_last4 AND NOT (
    OLD.rib_last4 IS NULL AND
    OLD.status::text = 'opening' AND
    NEW.status::text = 'active'
  ) THEN
    RAISE EXCEPTION 'Pot account identifier is recorded once with activation'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status::text = 'opening'
    AND NEW.status::text = 'active'
    AND NEW.rib_last4 IS NULL
  THEN
    RAISE EXCEPTION 'Pot activation requires the partner account identifier'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.closing_started_at IS DISTINCT FROM OLD.closing_started_at THEN
    IF OLD.status::text = 'closing'
      AND NEW.status::text = 'closing'
      AND OLD.closing_started_at IS NULL
      AND NEW.closing_started_at IS NOT NULL
    THEN
      NEW.closing_started_at := NEW.updated_at;
    ELSIF NOT (
      OLD.status::text = 'closing' AND
      NEW.status::text = 'active' AND
      NEW.closing_started_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Pot closure can only be claimed once'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF OLD.status::text = 'closing'
    AND NEW.status::text = 'closed'
    AND OLD.closing_started_at IS NULL
  THEN
    RAISE EXCEPTION 'Pot closure requires a recorded provider outcome'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status::text = 'closed' THEN
    NEW.closed_at := NEW.updated_at;
  ELSIF NEW.closed_at IS DISTINCT FROM OLD.closed_at THEN
    RAISE EXCEPTION 'Pot closure timestamp must match its status'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;
