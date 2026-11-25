CREATE TABLE public.earmark_events (
  id BIGSERIAL PRIMARY KEY,
  merchant_id UUID NOT NULL,
  earmark_id UUID NOT NULL,

  event_type TEXT NOT NULL,
  actor TEXT NOT NULL,

  name TEXT NOT NULL,
  amount_minor BIGINT NOT NULL,
  target_amount_minor BIGINT,
  archived_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT earmark_events_scope_fk
    FOREIGN KEY (earmark_id, merchant_id)
    REFERENCES public.earmarks (id, merchant_id)
    ON DELETE RESTRICT,

  CONSTRAINT earmark_events_type_check
    CHECK (event_type IN ('created', 'updated', 'archived')),

  CONSTRAINT earmark_events_actor_check CHECK (
    octet_length(actor) BETWEEN 1 AND 200 AND
    actor !~ '[[:space:][:cntrl:]]'
  ),

  CONSTRAINT earmark_events_name_check CHECK (
    char_length(name) BETWEEN 1 AND 200 AND
    name ~ '[^[:space:]]' AND
    name !~ '[[:cntrl:]]'
  ),

  CONSTRAINT earmark_events_amount_check
    CHECK (amount_minor >= 0),

  CONSTRAINT earmark_events_target_amount_check
    CHECK (target_amount_minor IS NULL OR target_amount_minor > 0),

  CONSTRAINT earmark_events_archive_check CHECK (
    (event_type = 'archived') = (archived_at IS NOT NULL)
  ),

  CONSTRAINT earmark_events_timestamps_check CHECK (
    isfinite(created_at) AND
    (archived_at IS NULL OR isfinite(archived_at))
  )
);

CREATE INDEX earmark_events_history_idx
  ON public.earmark_events (merchant_id, earmark_id, id);

CREATE UNIQUE INDEX earmark_events_created_once_idx
  ON public.earmark_events (earmark_id)
  WHERE event_type = 'created';

CREATE UNIQUE INDEX earmark_events_archived_once_idx
  ON public.earmark_events (earmark_id)
  WHERE event_type = 'archived';

CREATE FUNCTION public.earmark_events_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Earmark history is append-only'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER earmark_events_no_update_delete
BEFORE UPDATE OR DELETE ON public.earmark_events
FOR EACH ROW
EXECUTE FUNCTION public.earmark_events_reject_mutation();

COMMENT ON TABLE public.earmark_events IS
  'Append-only earmark snapshots, written by repositories in the same transaction as each change.';

COMMENT ON COLUMN public.earmark_events.actor IS
  'Trusted actor serialized using the existing audit actor serializer.';