ALTER TABLE public.events ADD COLUMN relayed_at timestamptz;

COMMENT ON COLUMN public.events.relayed_at IS
  'When the event bus accepted this event; NULL = not relayed yet. Independent of published_at (webhook fan-out). Consumers de-duplicate on the event id.';

-- Events that existed before the bus are history, not backlog.
UPDATE public.events SET relayed_at = created_at WHERE relayed_at IS NULL;

-- Never move backwards: once relayed, stays relayed.
CREATE FUNCTION public.events_relayed_at_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.relayed_at IS NOT NULL AND NEW.relayed_at IS DISTINCT FROM OLD.relayed_at THEN
    RAISE EXCEPTION 'events.relayed_at cannot change once set'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER events_relayed_at_guard
BEFORE UPDATE OF relayed_at ON public.events
FOR EACH ROW EXECUTE FUNCTION public.events_relayed_at_guard();

CREATE INDEX events_relay_idx ON public.events (created_at, id) WHERE relayed_at IS NULL;

DROP INDEX IF EXISTS public.events_relay_idx;
DROP TRIGGER IF EXISTS events_relayed_at_guard ON public.events;
DROP FUNCTION IF EXISTS public.events_relayed_at_guard();
ALTER TABLE public.events DROP COLUMN IF EXISTS relayed_at;