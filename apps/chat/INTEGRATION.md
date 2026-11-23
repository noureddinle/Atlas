# Fastify and Python chat integration

This document describes the implemented chat, voice-token and read-tool adapter
in `apps/api/src/modules/chat`, configured by `bootstrap/chat/`.
The shared TypeScript voice schema includes Python's completed reply and
metadata, using the chat response fields described below.

## Text chat: Fastify to Python

After authenticating the user and authorizing the merchant, call
`POST /internal/chat` on the Python service with `X-Internal-Secret` set to
`AI_SERVICE_SECRET`.

```json
{
  "scope": {
    "userId": "11111111-1111-4111-8111-111111111111",
    "merchantId": "22222222-2222-4222-8222-222222222222",
    "toolToken": "<server-issued-read-only-grant>"
  },
  "message": "What is my available balance?",
  "locale": "en",
  "history": []
}
```

Only the authenticated Fastify service supplies `scope`. Ignore corresponding
fields in browser input. Each merchant has a single financial dataset, so the
scope has no environment field; the contract is strict and rejects unknown
fields. `locale` defaults to `en`; history contains at most
eight user/assistant messages of at most 4000 characters. The current message
also has a 4000-character limit.

The 200 response matches the public chat contract exactly:

```json
{ "reply": "...", "citations": [], "actions": [] }
```

Fastify returns this through the existing
`POST /v1/merchants/:merchantId/chat/messages` contract. Internal failures
use the existing safe error envelope. Denied or expired tool access returns 403;
inference failure or turn timeout returns 503.

## Read grants

Mint a dedicated, expiring grant bound to the authenticated user/session,
merchant and approved read operations. Never forward the user's ordinary
session bearer or a merchant API key with write permissions. The opaque grant
is a credential: Python stores it in `SecretStr` and does not include it in
prompts, ordinary responses or logs.

Fastify must verify the grant and recheck session validity, current membership,
email verification, role and merchant on every tool request. Read access
uses approved projections from existing domain read services and Fastify's
shared database connection. Python has no direct database access. Authorization
checks remain owned by Fastify.

The grant lifetime must cover its intended operation. A voice admission token
lasts only 60 seconds; its underlying read grant needs a separate bounded
lifetime for the authorized voice session. Expired/revoked grants are rejected,
never silently refreshed by Python.

## Merchant reads: Python to Fastify

Python calls:

```http
POST /internal/chat/tools
Authorization: Bearer <read-only-grant>
Content-Type: application/json
```

```json
{
  "name": "get_wallet_balance",
  "arguments": { "walletId": "33333333-3333-4333-8333-333333333333" }
}
```

Respond with status 200 and exactly:

```json
{ "name": "get_wallet_balance", "result": { "wallet": {}, "balance": {} } }
```

The empty objects above illustrate the envelope only. Actual objects must match
the schemas in `src/chat/records.py` and the existing public DTOs below.
Money is always a decimal integer string. Responses are capped at 256 KiB.
Pagination limits arrive as integers from 1 through 50, defaulting to 20;
convert the limit to a string when calling existing query-based API services.

| Name                       | Arguments           | Result                            |
| -------------------------- | ------------------- | --------------------------------- |
| `list_wallets`             | `{limit?, cursor?}` | Existing `WalletListResponse`     |
| `get_wallet_balance`       | `{walletId}`        | Existing `WalletBalanceResponse`  |
| `list_payments`            | `{limit?, cursor?}` | Existing `PaymentListResponse`    |
| `get_payment`              | `{paymentId}`       | Existing `PaymentResponse`        |
| `list_payouts`             | `{limit?, cursor?}` | Existing `PayoutListResponse`     |
| `get_payout`               | `{payoutId}`        | Existing `PayoutResponse`         |
| `list_settlements`         | `{limit?, cursor?}` | Existing `SettlementListResponse` |
| `get_settlement`           | `{settlementId}`    | Existing `SettlementResponse`     |
| `list_payout_destinations` | `{}`                | The restricted projection below   |

The payout-destination projection grounds proposals:

```json
{
  "merchantId": "22222222-2222-4222-8222-222222222222",
  "items": [
    {
      "accountId": "44444444-4444-4444-8444-444444444444",
      "label": "Main payout destination",
      "currency": "MAD",
      "verified": true
    }
  ]
}
```

Return at most 50 destinations. Derive `verified` from current partner-backed
verification metadata. Do not return RIBs, bank credentials, verification
references, hashes, encrypted data or documents. This metadata projection does
not verify a new bank account or initiate verification.

Return 401/403 for invalid/revoked/forbidden grants. Python stops the turn.
A 404 becomes a bounded `not_found` tool result. Other failures or invalid
response schemas become safe tool errors; missing balances never become zero.

## Voice-token minting: Fastify to Python

After the same merchant authorization and grant issuance, call
`POST /internal/voice-token` with `X-Internal-Secret` and:

```json
{
  "scope": {
    "userId": "11111111-1111-4111-8111-111111111111",
    "merchantId": "22222222-2222-4222-8222-222222222222",
    "toolToken": "<server-issued-read-only-grant>"
  },
  "locale": "en"
}
```

The 201 response is exactly `{token, expiresAt, websocketUrl}`, matching the
existing public voice-token contract. Forward that response through
`POST /v1/merchants/:merchantId/chat/voice-token`. Configure
`VOICE_WEBSOCKET_URL` explicitly; production requires WSS.

The Python-issued `voice+jwt` includes signed user, merchant, locale and
read-grant claims. It uses the existing issuer, audience, HS256 algorithm and
60-second admission TTL. Tokens without scope fail verification, as do tokens
with the earlier `voice+jwt` type or with unknown claims. The token is an
admission credential, not the session-duration timer; the existing idle and
maximum-session limits still govern an established socket.

## Voice events

The path `/voice/stream`, first authentication message, binary PCM transport,
`turn_id` names and existing start/commit/cancel flow are retained.

The final event now contains the same result as text chat:

```json
{
  "type": "reply_done",
  "turn_id": "turn_1",
  "reply": "...",
  "citations": [],
  "actions": []
}
```

`VoiceReplyDoneEventSchema` in `packages/contract/src/voice/schemas.ts` reuses
`ChatResponseSchema` fields for this strict event shape.
`reply_delta` events remain incremental text; the final event is authoritative
for the completed reply and metadata. Errors/cancellation do not commit history.

## Background requests

Background chat requests are orchestrated by Fastify and the TypeScript
pg-boss worker. The worker invokes `/internal/chat/stream` with a
fresh user/merchant read grant for each execution attempt. FastAPI performs
the same bounded, read-only inference/tool flow as direct chat. Durable state,
encrypted input/results, retries and result polling belong to the TypeScript side.
See [the chat guide](../../docs/chat.md).

## Confirmation cards

`propose_refund` and `propose_payout` run locally in Python and only construct
cards. They never call an API mutation. They require evidence read during the
current turn: refundable payment state, or active wallet balance plus a verified
payout destination. Amount comparisons use integer centimes.

Cards retain the existing public field names and `requiresConfirmation: true`.
Current fees, balances, remaining refundable amounts, destination eligibility,
permissions and idempotency must be checked again by the normal API when the
user confirms. The model cannot authorize the confirmation.
