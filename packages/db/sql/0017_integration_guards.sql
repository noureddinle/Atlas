-- Guards for the integration repositories (checkout, callback inbox,
-- webhook deliveries, HTTP idempotency). Additive only.

-- One payment completes at most one checkout session.
DO $$ BEGIN
  IF EXISTS (
    SELECT payment_id FROM public.checkout_sessions
    WHERE payment_id IS NOT NULL GROUP BY payment_id HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'A payment is attached to several checkout sessions; resolve before migrating'
      USING ERRCODE = '23505';
  END IF;
END $$;
CREATE UNIQUE INDEX checkout_sessions_payment_key
  ON public.checkout_sessions (payment_id) WHERE payment_id IS NOT NULL;

-- Callback processing retries with backoff instead of blocking the inbox.
ALTER TABLE public.acquirer_callbacks
  ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN next_attempt_at TIMESTAMPTZ,
  ADD CONSTRAINT acquirer_callbacks_attempts_nonnegative CHECK (attempts >= 0);
CREATE INDEX acquirer_callbacks_pending_idx
  ON public.acquirer_callbacks (next_attempt_at, id)
  WHERE processed_at IS NULL AND signature_valid;

-- Each claimed delivery attempt carries a token; only its holder records the outcome.
ALTER TABLE public.webhook_deliveries ADD COLUMN claim_token UUID;

-- Each in-flight idempotent request carries a token; only its holder completes or releases.
ALTER TABLE public.idempotency_keys ADD COLUMN lock_token UUID;
