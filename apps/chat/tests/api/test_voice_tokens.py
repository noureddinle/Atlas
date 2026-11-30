import base64
import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from starlette.websockets import WebSocketDisconnect

from src.app import create_app
from src.chat.contracts import ChatScope
from src.config.settings import get_settings
from src.voice.grants import VoiceGrantStore, VoiceGrantStoreFull
from src.voice.token import InvalidVoiceToken, VoiceTokenService


SECRET = "synthetic-chat-internal-secret-value"
SIGNING_KEY = SecretStr("synthetic-voice-signing-key-0123456789")
GRANT = "synthetic-private-read-grant"
ORIGIN = "http://localhost:3000"
SCOPE = ChatScope(
    userId="aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
    merchantId="aaaaaaaa-aaaa-4aaa-8aaa-000000000002",
    toolToken=GRANT,
)


class Clock:
    def __init__(self, now: float) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now


def service(store: VoiceGrantStore | None = None) -> VoiceTokenService:
    # An empty store is falsy (it has __len__), so test for None explicitly.
    grants = store if store is not None else VoiceGrantStore()
    return VoiceTokenService(signing_key=SIGNING_KEY, grants=grants)


def payload(token: str) -> dict:
    """Decode a JWT payload without the key, exactly as a browser could."""
    part = token.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))


# --- The token itself ------------------------------------------------------------------


def test_token_does_not_contain_the_read_grant():
    token, _ = service().issue(scope=SCOPE)
    claims = payload(token)
    assert "toolToken" not in claims
    assert GRANT not in token
    assert GRANT not in json.dumps(claims)


def test_token_redeems_once_and_restores_the_scope():
    tokens = service()
    token, _ = tokens.issue(scope=SCOPE, locale="ary")
    admission = tokens.redeem(token)
    assert admission.scope.tool_token.get_secret_value() == GRANT
    assert admission.scope.merchant_id == SCOPE.merchant_id
    assert admission.locale == "ary"


def test_token_cannot_be_replayed():
    tokens = service()
    token, _ = tokens.issue(scope=SCOPE)
    tokens.redeem(token)
    with pytest.raises(InvalidVoiceToken):
        tokens.redeem(token)


def test_token_from_another_process_or_restart_is_rejected():
    # Valid signature, but this store never saw the grant.
    token, _ = service().issue(scope=SCOPE)
    with pytest.raises(InvalidVoiceToken):
        service().redeem(token)


def test_tampered_or_old_style_tokens_are_rejected():
    tokens = service()
    token, _ = tokens.issue(scope=SCOPE)
    header, body, signature = token.split(".")
    forged = json.dumps({**payload(token), "merchantId": "aaaaaaaa-aaaa-4aaa-8aaa-000000000009"})
    forged_body = base64.urlsafe_b64encode(forged.encode()).decode().rstrip("=")
    with pytest.raises(InvalidVoiceToken):
        tokens.redeem(f"{header}.{forged_body}.{signature}")

    import jwt

    old_style = jwt.encode(
        {**payload(token), "toolToken": GRANT},
        SIGNING_KEY.get_secret_value(),
        algorithm="HS256",
        headers={"typ": "voice+jwt"},
    )
    with pytest.raises(InvalidVoiceToken):
        tokens.redeem(old_style)


# --- The grant store -------------------------------------------------------------------


def test_expired_grant_cannot_be_taken():
    clock = Clock(1_000)
    store = VoiceGrantStore(clock=clock)
    store.put(jti="a" * 32, scope=SCOPE, expires_at=1_060)
    clock.now = 1_060
    assert store.take("a" * 32) is None


def test_full_store_fails_closed_but_expired_entries_free_space():
    clock = Clock(1_000)
    store = VoiceGrantStore(max_entries=1, clock=clock)
    store.put(jti="a" * 32, scope=SCOPE, expires_at=1_060)
    with pytest.raises(VoiceGrantStoreFull):
        store.put(jti="b" * 32, scope=SCOPE, expires_at=1_060)
    clock.now = 1_061
    store.put(jti="b" * 32, scope=SCOPE, expires_at=1_120)
    assert len(store) == 1


# --- HTTP and WebSocket ----------------------------------------------------------------


def application(tokens: VoiceTokenService):
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: SimpleNamespace(
        service_secret=SecretStr(SECRET),
    )
    app.state.voice_settings = SimpleNamespace(
        allowed_origins=(ORIGIN,),
        auth_timeout_seconds=5,
        idle_timeout_seconds=60,
        send_timeout_seconds=5,
        max_session_seconds=900,
        websocket_url="ws://localhost:8000/voice/stream",
    )
    app.state.voice_service = SimpleNamespace()
    app.state.voice_tokens = tokens
    return app


def mint(client: TestClient) -> str:
    response = client.post(
        "/internal/voice-token",
        json={
            "scope": {
                "userId": SCOPE.user_id,
                "merchantId": SCOPE.merchant_id,
                "toolToken": GRANT,
            },
            "locale": "fr",
        },
        headers={"X-Internal-Secret": SECRET},
    )
    assert response.status_code == 201
    assert GRANT not in response.text
    return response.json()["token"]


def connect_and_probe(client: TestClient, token: str) -> dict:
    """Authenticate, then send an invalid control event; only an admitted socket answers."""
    with client.websocket_connect("/voice/stream", headers={"origin": ORIGIN}) as socket:
        socket.send_text(json.dumps({"type": "authenticate", "token": token}))
        socket.send_text(json.dumps({"type": "nonsense"}))
        return socket.receive_json()


def test_websocket_admits_a_token_once():
    client = TestClient(application(service()))
    token = mint(client)

    assert connect_and_probe(client, token)["code"] == "invalid_event"

    with pytest.raises(WebSocketDisconnect) as closed:
        connect_and_probe(client, token)
    assert closed.value.code == 1008


def test_voice_token_endpoint_returns_503_when_store_is_full():
    client = TestClient(application(service(VoiceGrantStore(max_entries=1))))
    mint(client)
    response = client.post(
        "/internal/voice-token",
        json={
            "scope": {
                "userId": SCOPE.user_id,
                "merchantId": SCOPE.merchant_id,
                "toolToken": GRANT,
            },
        },
        headers={"X-Internal-Secret": SECRET},
    )
    assert response.status_code == 503