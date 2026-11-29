ALTER TABLE public.pots
  ADD COLUMN closure_attempt_id UUID;

COMMENT ON COLUMN public.pots.closure_attempt_id IS
  'Identity of the latest closure attempt. NULL preserves the original provider retry key for closures already in flight.';

CREATE FUNCTION public.pots_guard_closure_attempt()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.closure_attempt_id IS NOT NULL THEN
      RAISE EXCEPTION 'A new pot cannot have a closure attempt'
        USING ERRCODE = '23514';
    END IF;
  ELSIF OLD.status::text = 'active' AND NEW.status::text = 'closing' THEN
    -- New attempts get a new identity; claims and recovery keep that identity.
    NEW.closure_attempt_id := gen_random_uuid();
  ELSIF NEW.closure_attempt_id IS DISTINCT FROM OLD.closure_attempt_id THEN
    RAISE EXCEPTION 'Closure identity can only change when requesting a new closure'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER pots_guard_closure_attempt
BEFORE INSERT OR UPDATE ON public.pots
FOR EACH ROW
EXECUTE FUNCTION public.pots_guard_closure_attempt();
