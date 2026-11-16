# Hosted KYB and KYC

The API accepts verification requests, PostgreSQL stores the case and queue job
atomically, and the worker performs provider HTTP calls after committing its claim.
`packages/gateways` owns provider HTTP, hosted URLs, signatures and normalization.
`packages/contract/src/jobs/verifications` owns the ID-only job payloads.

## Business and personal verification

KYB checks a merchant business. KYC checks the authenticated person associated
with a merchant. A KYC case stores an immutable `subject_user_id`; another owner
or admin cannot read that person's link. KYC success never approves the business
or upgrades a wallet. Legal representatives without a platform user account are
not yet supported by this subject model.

Verification records use `provider_environment`, not payment `mode`. The server
chooses the provider and environment. Sandbox decisions are visible as sandbox
results and never update the merchant's production approval. Existing payment
provider verifications and wallet/bank/limit guards continue to govern payment
and payout eligibility. This sandbox integration grants no production capability.

## Configuration

Default configuration is disabled, including in development. Missing VOVE keys
never silently produce a successful mock verification.

```dotenv
VERIFICATION_PROVIDER=vove
VOVE_ENVIRONMENT=Sandbox
VOVE_API_URL=https://api.voveid.net
VOVE_WEB_URL=https://web.voveid.net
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

Production VOVE origins and `VOVE_ENVIRONMENT=Production` are rejected. Configure
the same sandbox provider credentials in API and worker environments. Do not put
keys or signing secrets in browser configuration or chat.

## API and lifecycle

All merchant routes require a verified owner/admin session and normal cookie
CSRF protections. They omit payment mode from the URL.

| Method | Route | Behavior |
| --- | --- | --- |
| POST | `/v1/merchants/:merchantId/verifications/cases` | Body `{ "kind": "kyb" }` or `{ "kind": "kyc" }`; idempotency required; returns 202 and `verificationId` |
| GET | `/v1/merchants/:merchantId/verifications/cases/:verificationId` | Status and currently usable hosted URL, if available |
| GET | `/v1/merchants/:merchantId/verifications/kyb` | Latest configured-environment business result with safe reasons and `productionApproved` |
| POST | `/v1/merchants/:merchantId/verifications/cases/:verificationId/resubmit` | Empty body, idempotency required; queues supported link renewal |
| POST | `/webhooks/vove` | Public provider callback authenticated by its Svix signature |

1. Start creates or reuses a case. Personal cases are keyed by merchant, person,
   kind and configured provider environment; business cases omit the person.
2. The first worker claim is committed before submitting to the provider. The
   opaque case UUID is also the provider `refId`.
3. The worker encrypts the hosted URL using the existing field encryptor, bound
   to case, merchant, person, kind, provider and provider environment.
4. The merchant polls GET for the link and completes the provider's hosted page.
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

| Internal reason | Trigger | Public message | Merchant-fixable |
| --- | --- | --- | --- |
| company_not_found | Company explicitly absent | verification_rejected | No |
| company_inactive | Company explicitly inactive | verification_rejected | No |
| sanctions_confirmed | Confirmed screening hit | verification_rejected | No |
| prohibited_activity | Configured prohibition | verification_rejected | No |
| country_not_supported | Known unsupported country | verification_rejected | No |
| provider_rejected | Provider rejected the case | verification_rejected | No |
| missing_information | Required fact unavailable | verification_pending | No |
| name_mismatch | Name does not match | update_company_name | Only if provider evidence confirms correction |
| registration_mismatch | Registration does not match | update_registration | Only if confirmed |
| owner_missing | Owners unidentified | provide_owner_information | Only if confirmed |
| owner_not_verified | Owner KYC incomplete | complete_owner_verification | Only if confirmed |
| document_invalid | Documents invalid | replace_document | Only if confirmed |
| sanctions_possible_match | Possible screening hit | verification_pending | No |
| pep_match | Possible or confirmed PEP match | verification_pending | No |
| activity_needs_clarification | Activity outside low-risk list | clarify_activity | Only if confirmed |

Public keys have the `kyb.` prefix. Unconfirmed corrections fall back to
`kyb.verification_pending`; private reason codes never appear in API responses.
Resubmit requires a confirmed correction for business cases. Screening holds
cannot be cleared merely by repeatedly requesting hosted links.

Change rules by editing the pure evaluator, bumping `KYB_RULESET_VERSION`, and
adding behavior tests. Change policy inputs by bumping `policyVersion`; the exact
policy snapshot/hash is also preserved to detect accidentally reused versions.

## Confirmed limitations before real sandbox acceptance

The provider's overview and webhook documentation were accessible during this
implementation. Detailed session/case documentation was not reliably accessible.
The adapter uses the create/get paths and token defaults supplied in the task;
HTTP fixtures validate those assumptions, not a real VOVE account.

No actual business-result fixture exists in this checkout. Consequently **all 11
KYB facts remain null in the VOVE adapter**: companyFound, companyActive,
nameMatches, registrationMatches, ownersIdentified, ownersVerified, sanctionsHit,
pepHit, documentsValid, activityCategory and country. A completed real VOVE KYB
case therefore stays held. Do not populate these from merchant assertions or
invent provider fields. Confirm a fictional sandbox response and implement its
mapping in the VOVE adapter, with fixture tests, before claiming auto-approval.

Placeholder policy values are `MA`, `sandbox_prohibited`, and `sandbox_low_risk`
in the worker's `kyb/policy.ts`. Replace them with partner-approved classifications
before production work. No starter limits are invented or applied by this module.

The VOVE adapter cannot recover a lost KYB hosted token and **does not replay a
business create POST** after an uncertain submission. Automatic KYB renewal is
disabled until its documented token-renewal mechanism is confirmed. KYC renewal
uses a new `/v2/sessions` request with the same case reference; confirm that flow
and its expiry against the configured sandbox account. A failed first submission
whose token was never saved remains recovery-pending instead of inventing one.

No platform-reviewer authorization model exists, so no manual approval endpoint
was created. Human-review tooling, recurring re-screening, transaction monitoring,
higher tiers and production permission activation are outside this sandbox work.

## Local checks and VOVE dashboard acceptance

```bash
pnpm db:migrate
pnpm db:codegen
pnpm --filter @software/api --filter @software/worker build
DB_TEST_ADMIN_DATABASE_URL='postgresql://software:software_local_only@127.0.0.1:5432/postgres' \
  pnpm --filter @software/api exec vitest run tests/modules/verifications/cases/workflow.integration.test.ts
pnpm --filter @software/gateways exec vitest run tests/verifications/vove.test.ts
```

The integration suite creates and removes its own child database. No cloud
resources are required or deployed by these checks.

For manual sandbox acceptance, run API and worker, expose the API using your HTTPS
tunnel, and configure `<tunnel>/webhooks/vove` in the VOVE Sandbox dashboard with
its sandbox signing secret. Start a KYC case, finish it using fictional data,
confirm the signed receipt and fetched result, replay the receipt, and check that
no second business action occurs. Check that another merchant/user cannot read
the link. Test KYC renewal after expiry. Repeat for a fictional business; expect
a held result until confirmed business facts are mapped. Inspect VOVE's delivery
log for unknown fields or statuses; never copy unredacted results into logs.
