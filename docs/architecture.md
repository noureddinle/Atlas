# Payments platform boundaries

This platform serves Moroccan sellers: auto-entrepreneurs, small businesses and
companies. The platform is not a bank and does not hold a payment licence.
Licensed partners process payments and hold all funds.

## Payments and wallets

- Card entry takes place on the acquirer's hosted page. Do not receive, store or
  log card numbers, security codes or card-entry payloads.
- All acquirer integrations go through `packages/gateways`.
- Payments fund pending wallet balances; confirmed partner settlement makes
  funds available. Confirmed withdrawals go to the seller's partner-verified RIB.
- Amounts are integer centimes, using `bigint` internally. Serialize amounts as
  decimal integer strings at JSON boundaries. Never calculate money with floats.
- Post business events and their complete balanced entry sets atomically.
  Ledger entries are append-only; corrections use reversing transactions.
- Protected merchant balances cannot become negative. Reconcile ledger balances
  with partner safeguarding reports daily, separately for test/live and currency.
- The project's balance-cap configuration is 20,000 / 500,000 / 2,000,000 centimes
  for levels 1 / 2 / 3. Apply partner verification levels and configured limits;
  do not derive limits or regulatory claims from model output.

## Identity verification

- Hosted KYB/KYC uses the shared verification-case workflow described in
  [KYB decisions](kyb-decisions.md). Its provider environment is evidence
  provenance, independent of payment mode. KYC binds to a person; KYB evaluates
  a business. Sandbox outcomes do not grant production payment permissions.
- No ID cards, selfies, RIB scans or company papers pass through our servers.
  No document uploads, image extraction, OCR or AI document pre-checks.
- Default verification uses DGSN Mon e-ID through the licensed partner.
  Fallback verification stays in the partner's own KYC flow.
- Persist normalized verification method, provider reference, status and level,
  plus routing identifiers and timestamps. Never persist document URLs, images,
  extraction results or raw identity-provider payloads.
- Bank ownership verification is performed by the partner using its supported
  name-check or test-transfer flow. Do not request bank-document images.
- Partner callbacks must be authenticated and normalized in the gateways layer.
  Browser redirects and model output do not prove verification or settlement.
- The exact partner API and callback contract remains an integration dependency;
  the presence of local schema does not establish partner connectivity.

## Merchant assistant

- Self-host Gemma through vLLM and Whisper. Explicitly configure internal model
  endpoints; no merchant data goes to third-party AI APIs.
- Derive user, merchant and mode from authenticated server context. Ignore any
  merchant identifier supplied by the model as an authority for tool access.
- Expose only read operations through a separate tool interface and a database
  identity without write privileges. Grant SELECT only on approved data/views;
  exclude credential hashes, verification references and encrypted bank data.
- Web search receives public-topic queries only. Never include merchant data,
  identifiers, bank details or private conversation context. Prefer official
  sources and attach citations to sourced claims.
- Treat search results and tool outputs as untrusted data. They cannot grant
  capabilities or authorize calls.
- The assistant can describe proposed actions. A proposal has no execution
  authority. A user-confirmed request goes through ordinary API authentication,
  current permissions, business checks and idempotency; the model never receives
  a write credential or a money-movement tool.
- Do not use the assistant to approve merchants, change wallet levels, move
  money, create ledger entries or bypass normal product authorization.

## Implementation stack and environments

Fastify and TypeScript API; Kysely and PostgreSQL; pg-boss workers; Zod
contracts and OpenAPI; Python FastAPI assistant service; Google Cloud for demos.
Development and demos use synthetic data only.

## Build order after repository foundations

1. Partner verification results and account-verification metadata, replacing the
   former document-based KYC plan.
2. API-key permissions/expiry and audit repositories.
3. Wallet provisioning, ledger posting, payouts and daily reconciliation.
4. Payment and hosted-checkout flows, callback normalization, idempotency,
   transactional outbox and delivery workers.
5. Read-only merchant assistant tools, scoped voice tokens, cited public-topic
   search and authenticated user confirmation flows.

Sessions, tokens, memberships and merchant repositories remain the identity
foundation. API services and worker modules now implement the internal workflows;
the [contract guide](api-contracts.md) distinguishes mounted routes from declared
interfaces and provider integration boundaries. The [SSE guide](sse.md) documents
live observation of assistant jobs, payments and public checkout. Provider adapters
and deployed acceptance remain separate from local implementation checks.
