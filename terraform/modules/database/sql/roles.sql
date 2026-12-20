-- Run once as the RDS administrator before the first Atlas migration.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE ROLE atlas_migrations LOGIN;
CREATE ROLE atlas_api LOGIN;
CREATE ROLE atlas_worker LOGIN;
CREATE ROLE atlas_webhooks LOGIN;
CREATE ROLE atlas_jobs NOLOGIN;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO atlas_migrations;
GRANT USAGE ON SCHEMA public TO atlas_api, atlas_worker, atlas_webhooks;

-- pg-boss connects as atlas_jobs. Transactional enqueues also use the
-- inherited queue privileges on the application's own connection.
GRANT atlas_migrations, atlas_jobs TO atlas_admin;
GRANT atlas_jobs TO atlas_api, atlas_worker, atlas_webhooks;
CREATE SCHEMA pgboss AUTHORIZATION atlas_jobs;

COMMIT;
