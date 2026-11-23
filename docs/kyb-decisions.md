# Hosted KYB and KYC

This workflow is a learning exercise in hosted verification, asynchronous
processing, authenticated callbacks and versioned business decisions.

The API accepts verification requests, PostgreSQL stores the case and queue job
atomically, and the worker performs provider HTTP calls after committing its claim.
`packages/gateways` owns provider HTTP, hosted URLs, signatures and normalization.
`packages/contract/src/jobs/verifications` owns the ID-only job payloads.

## Business and personal verification

KYB checks a merchant business. KYC checks the authenticated person associated
with a merchant. A KYC case stores an immutable `subject_user_id`; another owner
or admin cannot read that person's link. KYC success never approves the business
or upgrades a wallet. Personal verification is modeled around an authenticated platform user.

Verification records use `provider_environment` (`sandbox` or `production`). It
is evidence provenance only: merchant financial data has no test/live partition.
The server chooses the provider and environment. Sandbox decisions are visible as
sandbox results and never update the merchant's production approval. Every
financial operation (API keys, provider accounts, payments, checkout, payment
links and payouts) requires an approved merchant, and existing payment provider
verifications and wallet/bank/limit guards continue to govern payment and payout
eligibility. This sandbox integration grants no production capability.

## Configuration

Default configuration is disabled, including in development. Missing VOVE keys
never silently produce a successful mock verification.

```dotenv
VERIFICATION_PROVIDER=vove
VOVE_ENVIRONMENT=Sandbox
# API and hosted URLs derive from the selected environment.
# Optional VOVE_API_URL and VOVE_WEB_URL overrides must match that environment.
# Set these privately in the runtime environment:
# VOVE_API_KEY
# VOVE_PUBLIC_KEY
# VOVE_WEBHOOK_SECRET
# Optional: VOVE_KYB_FLOW_ID, VOVE_KYC_FLOW_ID
```

`VERIFICATION_PROVIDER=mock` is an explicit test/development alternative. Its
default result is pending and its links use the reserved `.invalid` domain;
those links do not implement a verification UI. Tests inject outcomes explicitly.
`VERIFICATION_PROVIDER=disabled` exposes no working provider operations.

`VOVE_ENVIRONMENT` selects `Sandbox` (the default) or `Production`. Configuration
resolves the matching API and hosted origins and rejects mixed or arbitrary URL
overrides before constructing the adapter. Production uses `.com`; Sandbox uses
`.net`, matching the [VOVE environment documentation](https://docs.voveid.com/docs/setup-your-credentials).
The adapter receives this configuration and uses the selected environment in its
hosted links and persisted evidence provenance. Business rules do not select
provider endpoints.

Configure the same selected provider environment and its own credentials in API
and worker runtimes. Credentials and webhook secrets remain environment-specific;
switching environments does not convert existing evidence or approval. Do not put
keys or signing secrets in browser configuration or chat. The mock provider only
produces sandbox evidence and cannot be configured as a production provider.

The worker accepts `KYB_POLICY_JSON`, a JSON object conforming to `KybPolicySchema`:
`policyVersion`, `providerEnvironment`, `allowedCountries`, `prohibitedActivities`
and `lowRiskActivities`. Its environment must match the configured provider.
Supply partner-approved values explicitly for production. Missing production
policy holds business evidence for retry; it never uses development defaults.
KYC processing is independent of KYB policy configuration. Invalid configured
policy JSON fails worker composition without echoing its contents to logs.

## API and lifecycle

All merchant routes require a verified owner/admin session and normal cookie
CSRF protections. Like every merchant route, their paths contain no environment
segment; the provider environment comes from server configuration.

| Method | Route                                                                    | Behavior                                                                                                |
| ------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| POST   | `/v1/merchants/:merchantId/verifications/cases`                          | Body `{ "kind": "kyb" }` or `{ "kind": "kyc" }`; idempotency required; returns 202 and `verificationId` |
| GET    | `/v1/merchants/:merchantId/verifications/cases/:verificationId`          | Status and currently usable hosted URL, if available                                                    |
| GET    | `/v1/merchants/:merchantId/verifications/cases/:verificationId/stream`   | Authorized case snapshots through SSE; session and personal ownership checks remain required            |
| GET    | `/v1/merchants/:merchantId/verifications/kyb`                            | Latest configured-environment business result with safe reasons and `productionApproved`                |
| POST   | `/v1/merchants/:merchantId/verifications/cases/:verificationId/resubmit` | Empty body, idempotency required; queues supported link renewal                                         |
| POST   | `/webhooks/vove`                                                         | Public provider callback authenticated by its Svix signature                                            |

1. Start creates or reuses a case. Personal cases are keyed by merchant, person,
   kind and configured provider environment; business cases omit the person.
2. The first worker claim is committed before submitting to the provider. The
   opaque case UUID is also the provider `refId`.
3. The worker encrypts the hosted URL using the existing field encryptor, bound
   to case, merchant, person, kind, provider and provider environment.
4. The merchant observes the case through SSE or GET for the link and completes
   the provider's hosted page.
5. The callback verifies original bytes and persists a sanitized receipt plus a
   sync job in one transaction. No raw identity payload is persisted.
6. The worker fetches current provider evidence. It never decides from the
   notification's status. A live lease token and expected case version fence the
   final database transaction, which also acknowledges the exact receipt.
7. KYC `successful` becomes `verified`; `suspected` becomes `in_review`.
   KYB `COMPLETED` means evidence is ready for the business policy engine.

GET excludes expired hosted URLs. Link expiry does not revoke a prior approval.
Renewal uses a durable request UUID; processing the same request twice does not
issue two links. The worker's minute recovery job revisits recent pending cases
and unprocessed webhook receipts after failures. It does not perform scheduled
re-screening of approved merchants.

Case SSE uses `verification.case.snapshot` and `verification.case.stream.error`.
Each refresh rechecks the active session, current merchant membership, verified
user and personal KYC subject. Migration `0048` publishes scoped ID-only wakeups
for status and hosted-link changes; lease-only writes remain quiet. The API reuses
the shared listener, transport and 15-second fallback read. A disconnected client
does not cancel durable verification work. `completed`, `verified`, `rejected`
and `expired` snapshots close observation; reconnecting returns current state.
KYB `completed` describes the case, while the merchant KYB endpoint reports the
business assessment and current production approval. See [SSE](sse.md).

## Business decisions

The pure `decideKyb` function has no database, clock or network access. A business
can be approved, rejected, or held as `action_required`. Rejection takes priority;
otherwise all applicable correction/hold reasons are collected. Missing or
malformed evidence never approves. A hold is not necessarily merchant-fixable.

`kyb_decisions` is append-only, including database guards against UPDATE, DELETE
and TRUNCATE. Each assessment stores its facts, exact policy snapshot/hash,
ruleset and policy versions, source case version, actor and reasons. Identical
consecutive evaluations do not append duplicate decisions. The worker respects
an existing non-system decision; there is no merchant-accessible override.

| Internal reason              | Trigger                         | Public message              | Merchant-fixable                              |
| ---------------------------- | ------------------------------- | --------------------------- | --------------------------------------------- |
| company_not_found            | Company explicitly absent       | verification_rejected       | No                                            |
| company_inactive             | Company explicitly inactive     | verification_rejected       | No                                            |
| sanctions_confirmed          | Confirmed screening hit         | verification_rejected       | No                                            |
| prohibited_activity          | Configured prohibition          | verification_rejected       | No                                            |
| country_not_supported        | Known unsupported country       | verification_rejected       | No                                            |
| provider_rejected            | Provider rejected the case      | verification_rejected       | No                                            |
| missing_information          | Required fact unavailable       | verification_pending        | No                                            |
| name_mismatch                | Name does not match             | update_company_name         | Only if provider evidence confirms correction |
| registration_mismatch        | Registration does not match     | update_registration         | Only if confirmed                             |
| owner_missing                | Owners unidentified             | provide_owner_information   | Only if confirmed                             |
| owner_not_verified           | Owner KYC incomplete            | complete_owner_verification | Only if confirmed                             |
| document_invalid             | Documents invalid               | replace_document            | Only if confirmed                             |
| sanctions_possible_match     | Possible screening hit          | verification_pending        | No                                            |
| pep_match                    | Possible or confirmed PEP match | verification_pending        | No                                            |
| activity_needs_clarification | Activity outside low-risk list  | clarify_activity            | Only if confirmed                             |

Public keys have the `kyb.` prefix. Unconfirmed corrections fall back to
`kyb.verification_pending`; private reason codes never appear in API responses.
Resubmit requires a confirmed correction for business cases. Screening holds
cannot be cleared merely by repeatedly requesting hosted links.

Change rules by editing the pure evaluator, bumping `KYB_RULESET_VERSION`, and
adding behavior tests. Change policy inputs by bumping `policyVersion`; the exact
policy snapshot/hash is also preserved to detect accidentally reused versions.

## Learning focus

The workflow demonstrates how a provider-backed process can remain separate from
business authorization:

- Persist the verification case and enqueue its work atomically.
- Commit a processing claim before making an external request.
- Authenticate callback receipts, deduplicate deliveries and reload case state.
- Evaluate normalized facts through a pure, versioned decision engine.
- Keep personal ownership, merchant scope and provider environment explicit.
- Record decision evidence without turning a browser redirect into approval.

The decision model considers company identity/status, ownership, screening,
documents, activity and country. Missing evidence produces a held decision;
merchant assertions do not substitute for provider evidence.

Development exercises use the `MA`, `sandbox_prohibited` and `sandbox_low_risk`
policy inputs in the worker bootstrap. Policy snapshots, hashes and versions make
the evaluator's inputs inspectable. Environment-specific policy is injected at
composition, and sandbox evidence remains separate from production permissions.

Recovery works from stored case references and processing state. Uncertain
external instructions are not blindly repeated. These boundaries can be explored
with fictional cases and deterministic fixtures.

## Local checks

```bash
pnpm db:migrate
pnpm db:codegen
pnpm --filter @atlas/api --filter @atlas/worker build
DB_TEST_ADMIN_DATABASE_URL='postgresql://software:software_local_only@127.0.0.1:5432/postgres' \
  pnpm --filter @atlas/api exec vitest run tests/modules/verifications/cases/workflow.integration.test.ts
pnpm --filter @atlas/gateways exec vitest run tests/verifications/vove.test.ts
```

The integration suite creates and removes its own child database. No cloud
resources are required or deployed by these checks.

For an optional provider exercise, configure the sandbox environment, run API and
worker, and register the HTTPS `/webhooks/vove` callback with its signing secret.
Use fictional personal and business cases to inspect receipt authentication,
case transitions, decision evidence and duplicate-delivery handling. Check that
another merchant or user cannot read a personal hosted link. Keep private provider
payloads out of ordinary logs.
