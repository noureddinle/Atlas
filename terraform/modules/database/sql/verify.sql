-- Run with psql -X -v ON_ERROR_STOP=1 as atlas_migrations after grants.sql.
-- The probe table and sequence exist only inside this transaction.
BEGIN;
SET LOCAL ROLE atlas_migrations;
SET LOCAL search_path = public;
CREATE TABLE atlas_grant_probe (id bigserial PRIMARY KEY);

DO $$
DECLARE
  service text;
  unexpected text;
BEGIN
  FOREACH service IN ARRAY ARRAY['atlas_api', 'atlas_worker', 'atlas_webhooks'] LOOP
    IF pg_has_role(service, 'atlas_migrations', 'MEMBER')
       OR has_schema_privilege(service, 'public', 'CREATE')
       OR NOT pg_has_role(service, 'atlas_jobs', 'USAGE')
       OR NOT has_schema_privilege(service, 'pgboss', 'USAGE') THEN
      RAISE EXCEPTION 'Invalid schema or role access for %', service;
    END IF;

    IF has_table_privilege(service, 'atlas_grant_probe', 'SELECT, INSERT, UPDATE, DELETE')
       OR has_sequence_privilege(service, 'atlas_grant_probe_id_seq', 'USAGE, SELECT, UPDATE')
       OR has_function_privilege(service, 'claim_next_chat_run()', 'EXECUTE') THEN
      RAISE EXCEPTION 'Unexpected inherited or default privileges for %', service;
    END IF;
  END LOOP;

  SELECT relname INTO unexpected
  FROM pg_class
  WHERE relnamespace = 'public'::regnamespace
    AND relkind IN ('r', 'p', 'v', 'm')
    AND relname NOT IN ('events', 'merchants', 'webhook_endpoints', 'webhook_deliveries')
    AND (has_any_column_privilege('atlas_webhooks', oid, 'SELECT, INSERT, UPDATE')
         OR has_table_privilege('atlas_webhooks', oid, 'DELETE, TRUNCATE, TRIGGER'))
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Unexpected webhook access to %', unexpected;
  END IF;

  IF NOT has_column_privilege('atlas_webhooks', 'events', 'published_at', 'UPDATE')
     OR has_column_privilege('atlas_webhooks', 'events', 'relayed_at', 'UPDATE')
     OR has_column_privilege('atlas_webhooks', 'events', 'data', 'UPDATE')
     OR has_column_privilege('atlas_webhooks', 'merchants', 'status', 'UPDATE')
     OR NOT has_table_privilege('atlas_webhooks', 'webhook_deliveries', 'INSERT')
     OR NOT has_column_privilege('atlas_webhooks', 'webhook_deliveries', 'claim_token', 'UPDATE')
     OR NOT has_sequence_privilege('atlas_webhooks', 'webhook_deliveries_id_seq', 'USAGE') THEN
    RAISE EXCEPTION 'Invalid webhook publication or delivery privileges';
  END IF;

  IF NOT has_table_privilege('atlas_api', 'oauth_access_tokens', 'INSERT')
     OR has_table_privilege('atlas_api', 'reconciliation_runs', 'INSERT')
     OR NOT has_table_privilege('atlas_worker', 'reconciliation_runs', 'INSERT')
     OR NOT has_column_privilege('atlas_worker', 'events', 'relayed_at', 'UPDATE')
     OR has_column_privilege('atlas_worker', 'events', 'published_at', 'UPDATE')
     OR has_column_privilege('atlas_worker', 'users', 'password_hash', 'SELECT')
     OR has_column_privilege('atlas_worker', 'auth_sessions', 'token_hash', 'SELECT')
     OR has_any_column_privilege('atlas_worker', 'oauth_refresh_tokens', 'SELECT, INSERT, UPDATE') THEN
    RAISE EXCEPTION 'Invalid API or worker privileges';
  END IF;
END $$;

ROLLBACK;
