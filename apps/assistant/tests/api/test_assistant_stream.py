import asyncio
import json
from types import SimpleNamespace

import httpx
import pytest
from pydantic import SecretStr

from src.app import create_app
from src.assistant.contracts import AssistantResponse, ReplyComplete, ReplyDelta
from src.assistant.errors import AssistantAccessDenied, AssistantUnavailable
from src.config.settings import get_settings


SECRET = "synthetic-assistant-internal-secret-value"
BODY = {
    "scope": {
        "userId": "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
        "merchantId": "aaaaaaaa-aaaa-4aaa-8aaa-000000000002",
        "mode": "test",
        "toolToken": "synthetic-private-read-grant",
    },
    "message": "Synthetic private request",
    "locale": "ary",
    "history": [],
}
ANSWER = AssistantResponse(reply="سلام\nSynthetic answer", citations=[], actions=[])


class SyntheticEngine:
    def __init__(self, *, events=None, failure=None, wait_after_delta=False):
        self.events = (
            events
            if events is not None
            else [ReplyDelta(text="سلام\n"), ReplyComplete(response=ANSWER)]
        )
        self.failure = failure
        self.wait_after_delta = wait_after_delta
        self.calls = []
        self.closed = False

    async def stream_turn(self, **kwargs):
        self.calls.append(kwargs)
        try:
            for event in self.events:
                yield event
                if self.wait_after_delta:
                    await asyncio.Event().wait()
            if self.failure is not None:
                raise self.failure
        finally:
            self.closed = True


def application(engine):
    # ASGITransport deliberately avoids model-client startup; routing and middleware are real.
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: SimpleNamespace(
        service_secret=SecretStr(SECRET),
    )
    app.state.assistant = engine
    return app


async def request(engine, *, headers=None):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=application(engine)),
        base_url="http://assistant.test",
    ) as client:
        return await client.post(
            "/internal/chat/stream",
            json=BODY,
            headers=headers if headers is not None else {"X-Internal-Secret": SECRET},
        )


def events(response):
    result = []
    for block in response.text.replace("\r\n", "\n").split("\n\n"):
        data = next(
            (line[6:] for line in block.splitlines() if line.startswith("data: ")),
            None,
        )
        if data is None:
            continue
        event = json.loads(data)
        assert f"event: {event['type']}" in block.splitlines()
        result.append(event)
    return result


@pytest.mark.parametrize("workload", [None, "background"])
async def test_stream_envelopes_and_workload_routing(workload):
    engine = SyntheticEngine()
    headers = {"X-Internal-Secret": SECRET}
    if workload is not None:
        headers["X-Assistant-Workload"] = workload
    response = await request(engine, headers=headers)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert {"no-store", "no-transform"} <= {
        directive.strip() for directive in response.headers["cache-control"].split(",")
    }
    assert events(response) == [
        {"type": "assistant.reply.delta", "data": {"text": "سلام\n"}},
        {"type": "assistant.reply.complete", "data": ANSWER.model_dump()},
    ]
    assert engine.calls[0]["workload"] == (workload or "interactive")
    assert engine.calls[0]["locale"] == "ary"
    assert engine.closed
    assert BODY["message"] not in response.text
    assert BODY["scope"]["toolToken"] not in response.text


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"X-Internal-Secret": "wrong-synthetic-internal-secret-value"},
        [("X-Internal-Secret", SECRET), ("X-Internal-Secret", SECRET)],
    ],
)
async def test_rejects_unauthenticated_streams_before_generation(headers):
    engine = SyntheticEngine()
    response = await request(engine, headers=headers)
    assert response.status_code == 401
    assert not engine.calls
    assert "text/event-stream" not in response.headers["content-type"]


async def test_rejects_unknown_workloads_before_generation():
    engine = SyntheticEngine()
    response = await request(
        engine,
        headers={"X-Internal-Secret": SECRET, "X-Assistant-Workload": "unbounded"},
    )
    assert response.status_code == 422
    assert not engine.calls


@pytest.mark.parametrize(
    ("failure", "code"),
    [
        (AssistantAccessDenied(), "access_denied"),
        (AssistantUnavailable(), "assistant_unavailable"),
        (RuntimeError("Private model diagnostic"), "assistant_unavailable"),
        (None, "assistant_unavailable"),
    ],
)
async def test_stream_failures_and_early_eof_are_safe_terminal_events(failure, code):
    engine = SyntheticEngine(events=[], failure=failure)
    response = await request(engine)
    assert events(response) == [{"type": "assistant.reply.error", "data": {"code": code}}]
    assert "Private model diagnostic" not in response.text
    assert engine.closed


async def test_closes_generation_after_the_first_completion():
    engine = SyntheticEngine(
        events=[ReplyComplete(response=ANSWER), ReplyDelta(text="late")]
    )
    response = await request(engine)
    assert events(response) == [
        {"type": "assistant.reply.complete", "data": ANSWER.model_dump()}
    ]
    assert engine.closed


async def test_disconnect_closes_the_generation_iterator():
    engine = SyntheticEngine(wait_after_delta=True)
    app = application(engine)
    disconnected = asyncio.Event()
    body = json.dumps(BODY).encode()
    requested = False

    async def receive():
        nonlocal requested
        if not requested:
            requested = True
            return {"type": "http.request", "body": body, "more_body": False}
        await disconnected.wait()
        return {"type": "http.disconnect"}

    async def send(message):
        if (
            message["type"] == "http.response.body"
            and b"assistant.reply.delta" in message.get("body", b"")
        ):
            disconnected.set()

    await asyncio.wait_for(
        app(
            {
                "type": "http",
                "asgi": {"version": "3.0", "spec_version": "2.0"},
                "http_version": "1.1",
                "method": "POST",
                "scheme": "http",
                "path": "/internal/chat/stream",
                "raw_path": b"/internal/chat/stream",
                "query_string": b"",
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"x-internal-secret", SECRET.encode()),
                ],
                "client": ("127.0.0.1", 12345),
                "server": ("assistant.test", 80),
            },
            receive,
            send,
        ),
        timeout=2,
    )
    assert disconnected.is_set()
    assert engine.closed
