# Merchant assistant service

Python owns conversation handling, self-hosted inference, read-tool dispatch,
public-topic search, citations, proposal cards, and the voice transport.
Fastify remains the authority for merchant access and every business mutation.

## Run

Keep the existing `AI_SERVICE_SECRET` and voice configuration in `.env`.
Copy the new settings from `.env.example` into your service environment.
Set `VLLM_MODEL` and `WHISPER_MODEL` to the exact served model identifiers.

From `apps/llm`:

```sh
uv run --no-dev python -m src
```

The entrypoint binds to `0.0.0.0`, honors `PORT` (default 8000), limits WebSocket
message size, and uses the existing redacted logging. No mock inference path is
implemented. Existing dependency versions and the existing lockfile are retained.

## Structure

- `src/assistant/contracts.py`: internal scope and public response shapes.
- `src/assistant/records.py`: approved merchant data projections.
- `src/assistant/api_client.py`: scoped calls to the Fastify read interface.
- `src/assistant/tools.py`: bounded read tools, observed evidence and proposals.
- `src/assistant/search.py`: public-topic SearXNG adapter.
- `src/assistant/engine.py`: shared orchestration and streamed final answer.
- `src/api/assistant.py`: authenticated internal chat and voice-token endpoints.
- `src/voice/`: audio transport, scoped JWT authentication and session history.
- `src/core/lifespan.py`: shared HTTP/inference clients and shutdown cleanup.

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
does not validate merchant permissions, the future tool adapter, or public search.

## Public search

Set `PUBLIC_SEARCH_BASE_URL` to a private SearXNG instance to enable the search
tool. Enable JSON in that instance's `search.formats`. Without this URL, search
is omitted from the tool definitions and no synthetic results are produced.

The model chooses one fixed topic: payment security, refunds, payouts,
settlements, or merchant verification. Python constructs the query from a
constant table and a supported locale. Search never receives merchant data,
identifiers or private conversation text. Results are bounded excerpts from
approved official domains, not fetched full-page evidence. The returned citation
array contains the URLs actually retrieved; empty results remain empty.

## Integration boundary

See [INTEGRATION.md](INTEGRATION.md) for the exact calls Fastify must implement
later. That adapter and the TypeScript voice-contract update are not included
in this Python-only change. Existing unscoped voice tokens are rejected.

## Sources

- [Gemma 4 vLLM recipe](https://docs.vllm.ai/projects/recipes/en/stable/Google/Gemma4.html)
- [OpenAI Python SDK](https://developers.openai.com/api/reference/python)
- [HTTPX async clients](https://www.python-httpx.org/async/)
- [SearXNG Search API](https://docs.searxng.org/dev/search_api.html)
