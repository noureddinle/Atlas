-- Coordinated rename: stop API/worker writers before applying this migration.
-- IDs, ownership, encrypted bytes, leases, timestamps and queue rows are preserved.
LOCK TABLE public.chat_runs IN ACCESS EXCLUSIVE MODE;
DROP TRIGGER chat_runs_notify_resource_change ON public.chat_runs;
ALTER TABLE public.chat_runs RENAME TO assistant_jobs;

-- Constraint-backed indexes follow their constraint rename; rename remaining
-- standalone indexes afterwards, without rebuilding either kind.
DO $names$
DECLARE
  target RECORD;
BEGIN
  FOR target IN
    SELECT conname FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.assistant_jobs'::regclass
      AND starts_with(conname, 'chat_runs_')
  LOOP
    EXECUTE format('ALTER TABLE public.assistant_jobs RENAME CONSTRAINT %I TO %I',
      target.conname, replace(target.conname, 'chat_runs_', 'assistant_jobs_'));
  END LOOP;
  FOR target IN
    SELECT c.relname FROM pg_catalog.pg_index AS i
    JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid
    WHERE i.indrelid = 'public.assistant_jobs'::regclass
      AND starts_with(c.relname, 'chat_runs_')
  LOOP
    EXECUTE format('ALTER INDEX public.%I RENAME TO %I',
      target.relname, replace(target.relname, 'chat_runs_', 'assistant_jobs_'));
  END LOOP;
END;
$names$;

ALTER TABLE public.assistant_jobs DROP CONSTRAINT assistant_jobs_failure_code;
UPDATE public.assistant_jobs SET failure_code = 'assistant_unavailable'
WHERE failure_code = 'chat_unavailable';
ALTER TABLE public.assistant_jobs ADD CONSTRAINT assistant_jobs_failure_code
  CHECK (failure_code IN ('access_denied', 'assistant_unavailable', 'internal_error'));

-- Keep the original semantic filter and publish the renamed resource kind.
CREATE TRIGGER assistant_jobs_notify_resource_change
AFTER UPDATE ON public.assistant_jobs
FOR EACH ROW
WHEN (
  ROW(OLD.status, OLD.attempts, OLD.result_encrypted, OLD.failure_code,
      OLD.started_at, OLD.completed_at)
  IS DISTINCT FROM
  ROW(NEW.status, NEW.attempts, NEW.result_encrypted, NEW.failure_code,
      NEW.started_at, NEW.completed_at)
)
EXECUTE FUNCTION public.notify_resource_change('assistant_job');

COMMENT ON TABLE public.assistant_jobs IS
  'Private user-requested chat runs. Request/result are encrypted; the shared job queue carries IDs only.';
