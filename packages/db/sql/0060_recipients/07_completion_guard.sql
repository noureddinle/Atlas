CREATE FUNCTION public.recipient_challenges_check_confirmation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  confirmation public.recipient_confirmation_challenges%ROWTYPE;
  recipient public.accounts%ROWTYPE;
BEGIN
  -- Check the final state after all statements in the transaction.
  SELECT * INTO confirmation
  FROM public.recipient_confirmation_challenges
  WHERE id = NEW.id
    AND consumed_at IS NOT NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Consumed recipient challenge is unavailable'
      USING ERRCODE = '23514';
  END IF;

  SELECT * INTO recipient
  FROM public.accounts AS a
  WHERE a.id = confirmation.recipient_id
    AND a.merchant_id = confirmation.merchant_id
  FOR NO KEY UPDATE;

  IF NOT FOUND
    OR ROW(
      recipient.recipient_confirmation_id,
      recipient.recipient_confirmed_by,
      recipient.recipient_confirmed_at
    ) IS DISTINCT FROM ROW(
      confirmation.id,
      confirmation.user_id,
      confirmation.consumed_at
    )
    OR confirmation.recipient_hash IS DISTINCT FROM
      public.recipient_confirmation_hash(recipient)
  THEN
    RAISE EXCEPTION 'Consumed challenge must confirm its recipient in the same transaction'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$function$;

CREATE CONSTRAINT TRIGGER recipient_challenges_require_confirmation
AFTER INSERT OR UPDATE ON public.recipient_confirmation_challenges
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
WHEN (NEW.consumed_at IS NOT NULL)
EXECUTE FUNCTION public.recipient_challenges_check_confirmation();