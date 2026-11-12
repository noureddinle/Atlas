# Merchant assistant service

Python owns conversation handling, self-hosted inference, read-tool dispatch,
public-topic search, citations, proposal cards, and the voice transport.
Fastify remains the authority for merchant access and every business mutation.

## Run

Use Python 3.12. Configuration loads the repository `.env`, then
`apps/assistant/.env`; process environment variables take precedence. Set the same
`AI_SERVICE_SECRET` in Fastify and Python, configure the Fastify and inference
endpoints, and provide the voice settings from [.env.example](.env.example).
Set `VLLM_MODEL` and `WHISPER_MODEL` to the exact served model identifiers.

The local assistant, Gemma and Whisper stack is defined in
[compose.assistant.yaml](../../compose.assistant.yaml) at the repository root.

From `apps/assistant`:

```sh
uv run --frozen --no-dev python -m src
```

The entrypoint binds to `0.0.0.0`, honors `PORT` (default 8000), limits WebSocket
message size, and uses redacted logging. Inference uses the configured model
servers. Tavily search is optional.

## Structure

- `src/assistant/contracts.py`: internal scope and public response shapes.
- `src/assistant/records.py`: approved merchant data projections.
- `src/assistant/client.py`: scoped calls to the Fastify read interface.
- `src/assistant/tools/`: tool definitions, argument validation, turn-local
  evidence and proposals.
- `src/assistant/search_policy.py`: supported topics, fixed public queries,
  approved domains and locale mapping.
- `src/assistant/tavily.py`: authenticated Tavily HTTP requests and response
  parsing through the bounded JSON reader.
- `src/assistant/search.py`: citation validation, official-domain filtering,
  excerpt normalization and URL deduplication.
- `src/assistant/engine.py`: shared orchestration and streamed final answer.
- `src/api/assistant.py`: authenticated internal chat and voice-token endpoints.
- `src/voice/`: audio transport, scoped JWT authentication and session history.
- `src/config/settings.py`: service, inference and Fastify settings.
- `src/config/voice.py`: voice settings.
- `src/config/search.py`: Tavily credentials and search limits.
- `src/core/lifespan.py`: shared HTTP/inference clients and shutdown cleanup.

The lifespan and streaming methods are async generators, annotated as
`AsyncGenerator[YieldType, None]` for Python 3.12. The lifespan uses
`@asynccontextmanager`; streaming callers use `aclosing()` for explicit cleanup.
`AsyncExitStack` owns shared HTTP clients and closes them on shutdown or failed
startup.

The shared engine creates a fresh tool session per turn. User identifiers and
the read grant stay out of inference prompts. All returned merchant records
must match the authorized merchant and mode. HTTP credentials are supplied per
request; shared clients do not store a particular merchant's authorization.

Tool planning is completed before final text generation. Final text is streamed
to voice clients and accumulated into the existing JSON response for text chat.
Proposals and citations come from the tool session rather than model-produced
JSON. Cancellation closes in-flight response streams and drops incomplete turns
from voice history. This implementation handles speech input and streamed text
output; speech synthesis is outside the existing voice contract.

## Inference requirements

The vLLM server must support the configured Gemma model and function calling.
For Gemma 4, the official recipe uses `--enable-auto-tool-choice` and
`--tool-call-parser gemma4`. This client disables thinking for tool planning and
final generation. Model listing alone does not establish tool-call quality or
successful inference.

Both inference endpoints must provide `/v1/models` for readiness. `/health`
reports process health. `/ready` requires both model identifiers to be listed
and the configured Fastify `/health` endpoint to respond successfully. Readiness
does not exercise inference, tool authorization or public search. Tavily is an
optional dependency and does not gate readiness.

## Public search

Configure these variables in `apps/assistant/.env` or the process environment:

```dotenv
TAVILY_API_KEY=
TAVILY_SEARCH_DEPTH=basic
PUBLIC_SEARCH_TIMEOUT_SECONDS=10
PUBLIC_SEARCH_MAX_RESULTS=5
```

Search is omitted from the tool definitions when no `TAVILY_API_KEY` resolves
from the environment or loaded files. `TAVILY_SEARCH_DEPTH` accepts `basic` or
`advanced`. The timeout must be greater than zero and at most 30 seconds;
the result limit is 1–5. The runtime creates one shared search HTTP client when
a key is configured. The Tavily client calls `https://api.tavily.com/search`
with bearer authentication and redirects disabled.

The model chooses one fixed topic: payment security, refunds, payouts,
settlements, or merchant verification. Python constructs the query from a
constant table and maps Darija (`ary`) to Arabic (`ar`) for search. Search
receives only those public queries, language and search options; merchant data,
identifiers and private conversation text stay inside the service boundary.

Requests restrict results to the official domains in `search_policy.py`.
The search service also checks returned hosts against that policy and validates
HTTPS citation URLs. It removes duplicate URLs, skips empty or invalid results,
and bounds titles to 300 characters and excerpts to 1,800 characters. Provider
JSON responses are capped at 256 KiB. Tavily-generated answers and raw page
content are disabled; Gemma writes the reply using the retrieved excerpts.

Citation metadata contains accepted source URLs. Empty results remain empty;
provider failures become safe tool errors so the assistant can explain the
limitation. Retrieved excerpts remain untrusted evidence.

## Integration boundary

Fastify already implements the chat, voice-token and read-tool adapter in
[`apps/api/src/modules/assistant`](../api/src/modules/assistant/), configured by
[`bootstrap/assistant.ts`](../api/src/bootstrap/assistant.ts). It authenticates
the merchant user, issues scoped read grants, and rechecks authorization for
each tool call. Python accesses merchant data through that API.

See [INTEGRATION.md](INTEGRATION.md) for the request/response protocol and
confirmation flow. Voice tokens carry trusted user, merchant, mode and read
grant claims. Unscoped tokens are rejected.

The TypeScript `VoiceReplyDoneEventSchema` reuses the assistant response fields
and matches Python's final `reply`, `citations` and `actions` event metadata.
Proposal confirmation must use the ordinary refund/payout API flows and their
current authorization, fee and balance checks.

## Sources

- [Gemma 4 vLLM recipe](https://docs.vllm.ai/projects/recipes/en/stable/Google/Gemma4.html)
- [OpenAI Python SDK](https://developers.openai.com/api/reference/python)
- [HTTPX async clients](https://www.python-httpx.org/async/)
- [Tavily Search API](https://docs.tavily.com/documentation/api-reference/endpoint/search)
- [Python async context managers](https://docs.python.org/3.12/library/contextlib.html#contextlib.asynccontextmanager)
