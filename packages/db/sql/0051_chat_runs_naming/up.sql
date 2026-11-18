-- Coordinated rename: stop API/worker writers before applying this migration.
-- IDs, ownership, encrypted bytes, leases, timestamps and queue rows are preserved.
LOCK TABLE public.assistant_jobs IN ACCESS EXCLUSIVE MODE;
DROP TRIGGER assistant_jobs_notify_resource_change ON public.assistant_jobs;
ALTER TABLE public.assistant_jobs RENAME TO chat_runs;

-- Constraint-backed indexes follow their constraint rename; rename remaining
-- standalone indexes afterwards, without rebuilding either kind.
DO $names$
DECLARE
  target RECORD;
BEGIN
  FOR target IN
    SELECT conname FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.chat_runs'::regclass
      AND starts_with(conname, 'assistant_jobs_')
  LOOP
    EXECUTE format('ALTER TABLE public.chat_runs RENAME CONSTRAINT %I TO %I',
      target.conname, replace(target.conname, 'assistant_jobs_', 'chat_runs_'));
  END LOOP;
  FOR target IN
    SELECT c.relname FROM pg_catalog.pg_index AS i
    JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid
    WHERE i.indrelid = 'public.chat_runs'::regclass
      AND starts_with(c.relname, 'assistant_jobs_')
  LOOP
    EXECUTE format('ALTER INDEX public.%I RENAME TO %I',
      target.relname, replace(target.relname, 'assistant_jobs_', 'chat_runs_'));
  END LOOP;
END;
$names$;

ALTER TABLE public.chat_runs DROP CONSTRAINT chat_runs_failure_code;
UPDATE public.chat_runs SET failure_code = 'chat_unavailable'
WHERE failure_code = 'assistant_unavailable';
ALTER TABLE public.chat_runs ADD CONSTRAINT chat_runs_failure_code
  CHECK (failure_code IN ('access_denied', 'chat_unavailable', 'internal_error'));

-- Keep the original semantic filter and publish the renamed resource kind.
CREATE TRIGGER chat_runs_notify_resource_change
AFTER UPDATE ON public.chat_runs
FOR EACH ROW
WHEN (
  ROW(OLD.status, OLD.attempts, OLD.result_encrypted, OLD.failure_code,
      OLD.started_at, OLD.completed_at)
  IS DISTINCT FROM
  ROW(NEW.status, NEW.attempts, NEW.result_encrypted, NEW.failure_code,
      NEW.started_at, NEW.completed_at)
)
EXECUTE FUNCTION public.notify_resource_change('chat_run');

COMMENT ON TABLE public.chat_runs IS
  'Private user-requested chat runs. Request/result are encrypted; the shared job queue carries IDs only.';
