-- The application encrypts the provider redirect before storing it.
ALTER TABLE public.checkout_sessions
  ADD COLUMN payment_redirect_encrypted TEXT,
  ADD CONSTRAINT checkout_sessions_redirect_payment_check CHECK (
    payment_redirect_encrypted IS NULL OR
    (payment_id IS NOT NULL AND octet_length(payment_redirect_encrypted) BETWEEN 1 AND 524288)
  );

COMMENT ON COLUMN public.checkout_sessions.payment_redirect_encrypted IS
  'Encrypted hosted-payment redirect, authenticated to merchant, mode, checkout and payment. Never expose in default projections.';

CREATE FUNCTION public.checkout_sessions_preserve_redirect()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.payment_id IS DISTINCT FROM OLD.payment_id AND NEW.payment_redirect_encrypted IS NOT NULL THEN
    RAISE EXCEPTION 'A new checkout payment must clear the previous redirect'
      USING ERRCODE = '23514';
  END IF;
  IF OLD.payment_redirect_encrypted IS NOT NULL
    AND NEW.payment_id IS NOT DISTINCT FROM OLD.payment_id
    AND NEW.payment_redirect_encrypted IS DISTINCT FROM OLD.payment_redirect_encrypted THEN
    RAISE EXCEPTION 'A recorded checkout payment redirect is immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER checkout_sessions_preserve_redirect
BEFORE UPDATE OF payment_redirect_encrypted, payment_id ON public.checkout_sessions
FOR EACH ROW EXECUTE FUNCTION public.checkout_sessions_preserve_redirect();
