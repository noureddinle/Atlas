DROP INDEX IF EXISTS public.events_relay_idx;
DROP TRIGGER IF EXISTS events_relayed_at_guard ON public.events;
DROP FUNCTION IF EXISTS public.events_relayed_at_guard();
ALTER TABLE public.events DROP COLUMN IF EXISTS relayed_at;
