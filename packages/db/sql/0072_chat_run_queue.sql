ALTER TABLE public.chat_runs
  ADD COLUMN next_attempt_at timestamptz NOT NULL DEFAULT statement_timestamp();

CREATE FUNCTION public.claim_next_chat_run()
RETURNS TABLE (chat_run_id uuid, merchant_id uuid, lease_token uuid)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
  WITH candidate AS (
    SELECT run.id
    FROM public.chat_runs AS run
    WHERE run.attempts < 3
      AND run.created_at >= statement_timestamp() - interval '1 day'
      AND (
        (run.status = 'queued' AND run.next_attempt_at <= statement_timestamp())
        OR
        (run.status = 'running' AND run.lease_expires_at <= statement_timestamp())
      )
    ORDER BY run.created_at, run.id
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.chat_runs AS run
  SET status = 'running',
      attempts = run.attempts + 1,
      started_at = statement_timestamp(),
      updated_at = statement_timestamp(),
      lease_token = gen_random_uuid(),
      lease_expires_at = statement_timestamp() + interval '5 minutes'
  FROM candidate
  WHERE run.id = candidate.id
  RETURNING run.id, run.merchant_id, run.lease_token;
$function$;

REVOKE ALL ON FUNCTION public.claim_next_chat_run() FROM PUBLIC;
