ALTER TABLE public.events
    ADD COLUMN source_occurred_at timestamptz,
    ADD CONSTRAINT events_source_occurred_at_check CHECK (
        source_occurred_at IS NULL OR isfinite(source_occurred_at)
    );

COMMENT ON COLUMN public.events.source_occurred_at IS
    'Verified source occurrence time when supplied by the originating system. NULL means the source time is unknown.';