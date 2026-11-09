-- Apply through the migration runner in one transaction.
-- Nullable during rollout: historical sessions may have no known wallet.

ALTER TABLE public.checkout_sessions
  ADD COLUMN wallet_id UUID;

-- An attached payment is an authoritative source for an existing binding.
UPDATE public.checkout_sessions AS session
SET wallet_id = payment.wallet_id
FROM public.payments AS payment
WHERE session.payment_id = payment.id
  AND session.merchant_id = payment.merchant_id
  AND session.mode = payment.mode
  AND session.currency = payment.currency
  AND payment.wallet_id IS NOT NULL;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_checkout_wallet_key
  UNIQUE (id, merchant_id, mode, currency, wallet_id);

ALTER TABLE public.checkout_sessions
  ADD CONSTRAINT checkout_sessions_wallet_context_fk
    FOREIGN KEY (wallet_id, merchant_id, mode, currency)
    REFERENCES public.wallets (id, merchant_id, mode, currency),
  ADD CONSTRAINT checkout_sessions_payment_wallet_fk
    FOREIGN KEY (payment_id, merchant_id, mode, currency, wallet_id)
    REFERENCES public.payments (id, merchant_id, mode, currency, wallet_id);

CREATE FUNCTION public.checkout_sessions_preserve_wallet()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF OLD.wallet_id IS NOT NULL
     AND NEW.wallet_id IS DISTINCT FROM OLD.wallet_id THEN
    RAISE EXCEPTION 'Checkout wallet binding is immutable'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER checkout_sessions_preserve_wallet
BEFORE UPDATE OF wallet_id ON public.checkout_sessions
FOR EACH ROW
EXECUTE FUNCTION public.checkout_sessions_preserve_wallet();

COMMENT ON COLUMN public.checkout_sessions.wallet_id IS
  'Pinned destination wallet. Legacy unbound sessions must not submit payments.';