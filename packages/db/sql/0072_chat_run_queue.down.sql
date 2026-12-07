DROP FUNCTION public.claim_next_chat_run();

ALTER TABLE public.chat_runs
  DROP COLUMN next_attempt_at;