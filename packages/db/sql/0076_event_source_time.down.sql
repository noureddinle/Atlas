ALTER TABLE public.events
  DROP CONSTRAINT events_source_occurred_at_check,
  DROP COLUMN source_occurred_at;