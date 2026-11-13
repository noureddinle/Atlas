// @vitest-environment happy-dom
import { voiceProtocol } from "@software/contract";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPcm16Encoder,
  splitPcmChunks,
  useAssistantVoice,
} from "../../src/hooks/assistant/index.js";
import { ids, tokens } from "../support/fixtures.js";
import { createFakeFetch, Deferred, json } from "../support/http.js";
import { createTestRuntime, signIn, wrapperFor } from "../support/runtime.js";

const target = { merchantId: ids.merchantA, mode: "test" } as const;
const voiceToken = "voice-token-0123456789";
const websocketUrl = "wss://voice.example.test/voice/stream";

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  binaryType = "blob";
  readonly sent: (string | ArrayBuffer)[] = [];
  closeCode: number | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  send(data: string | ArrayBuffer) {
    this.sent.push(data);
  }

  close(code = 1000) {
    this.closeCode = code;
    this.readyState = FakeWebSocket.CLOSED;
  }

  serverOpen() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }

  serverSend(event: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }

  json() {
    return this.sent.filter((frame) => typeof frame === "string").map((frame) => JSON.parse(frame));
  }
}

function voiceRuntime(tokenResponse: () => Promise<Response> | Response) {
  const { fetch, requests } = createFakeFetch(() => tokenResponse());
  const runtime = createTestRuntime(fetch);
  signIn(runtime, ids.sessionOne, tokens.one);
  return { runtime, requests };
}

const grant = () =>
  json(201, { token: voiceToken, expiresAt: "2026-11-13T10:01:00.000Z", websocketUrl });

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeWebSocket);
});
afterEach(() => vi.unstubAllGlobals());

describe("assistant voice", () => {
  it("authenticates in the first frame, never in the socket URL", async () => {
    const { runtime, requests } = voiceRuntime(grant);
    const { result } = renderHook(() => useAssistantVoice(target), {
      wrapper: wrapperFor(runtime),
    });

    await act(() => result.current.connect());
    const socket = FakeWebSocket.instances[0];
    act(() => socket?.serverOpen());

    expect(requests[0]?.url.pathname).toBe(
      `/v1/merchants/${ids.merchantA}/test/assistant/voice-token`,
    );
    expect(requests[0]?.headers.get("authorization")).toBe(`Bearer ${tokens.one}`);
    expect(socket?.url).toBe(websocketUrl);
    expect(socket?.json()[0]).toEqual({ type: "authenticate", token: voiceToken });
    expect(result.current.status).toBe("open");
    expect(JSON.stringify(result.current)).not.toContain(voiceToken);
  });

  it("streams one turn, splits audio frames and ignores late events from other turns", async () => {
    const { runtime } = voiceRuntime(grant);
    const { result } = renderHook(() => useAssistantVoice(target), {
      wrapper: wrapperFor(runtime),
    });
    await act(() => result.current.connect());
    const socket = FakeWebSocket.instances[0];
    act(() => socket?.serverOpen());

    let turnId: string | null = null;
    act(() => {
      turnId = result.current.startTurn({ language: "fr" });
    });
    expect(socket?.json()[1]).toEqual({ type: "start", turn_id: turnId, language: "fr" });

    act(() => {
      result.current.sendAudio(new ArrayBuffer(voiceProtocol.maxChunkBytes + 100));
      result.current.commitTurn();
    });
    const binary = socket?.sent.filter((frame) => frame instanceof ArrayBuffer) ?? [];
    expect(binary.map((frame) => (frame instanceof ArrayBuffer ? frame.byteLength : 0))).toEqual([
      voiceProtocol.maxChunkBytes,
      100,
    ]);
    expect(socket?.json()[2]).toEqual({ type: "commit", turn_id: turnId });

    act(() => {
      socket?.serverSend({ type: "transcript", turn_id: turnId, text: "Mes ventes ?" });
      socket?.serverSend({ type: "reply_delta", turn_id: "other-turn", text: "stale" });
      socket?.serverSend({ type: "reply_delta", turn_id: turnId, text: "Vous avez " });
      socket?.serverSend({
        type: "reply_done",
        turn_id: turnId,
        reply: "Vous avez 3 ventes.",
        citations: [],
        actions: [],
      });
    });

    expect(result.current.transcript).toBe("Mes ventes ?");
    expect(result.current.result).toEqual({
      reply: "Vous avez 3 ventes.",
      citations: [],
      actions: [],
    });
    expect(result.current.turnId).toBeNull();
  });

  it("closes the socket on unmount and when the session ends", async () => {
    const { runtime } = voiceRuntime(grant);
    const first = renderHook(() => useAssistantVoice(target), { wrapper: wrapperFor(runtime) });
    await act(() => first.result.current.connect());
    first.unmount();
    expect(FakeWebSocket.instances[0]?.closeCode).toBe(1000);

    const second = renderHook(() => useAssistantVoice(target), { wrapper: wrapperFor(runtime) });
    await act(() => second.result.current.connect());
    act(() => FakeWebSocket.instances[1]?.serverOpen());
    act(() => {
      runtime.sessions.end(ids.sessionOne, "logout");
    });
    expect(FakeWebSocket.instances[1]?.closeCode).toBe(1000);
    expect(FakeWebSocket.instances[1]?.onmessage).toBeNull();
  });

  it("aborts a pending token request on disconnect and never opens a socket", async () => {
    const pending = new Deferred<Response>();
    const { runtime, requests } = voiceRuntime(() => pending.promise);
    const { result } = renderHook(() => useAssistantVoice(target), {
      wrapper: wrapperFor(runtime),
    });

    let connecting: Promise<void> = Promise.resolve();
    act(() => {
      connecting = result.current.connect();
    });
    await waitFor(() => expect(requests).toHaveLength(1));
    act(() => result.current.disconnect());
    pending.resolve(grant());
    await act(() => connecting);

    expect(requests[0]?.init.signal?.aborted).toBe(true);
    expect(FakeWebSocket.instances).toHaveLength(0);
  });
});

describe("PCM encoding", () => {
  it("downsamples 48 kHz floats to 16 kHz little-endian int16", () => {
    const encode = createPcm16Encoder(48_000);
    const pcm = new DataView(encode(new Float32Array(4_800).fill(0.5)));

    expect(pcm.byteLength).toBe(1_600 * voiceProtocol.sampleWidthBytes);
    expect(pcm.getInt16(0, true)).toBe(Math.trunc(0.5 * 0x7fff));
    expect(new DataView(encode(new Float32Array(3).fill(-1))).getInt16(0, true)).toBe(-0x8000);
  });

  it("carries partial windows across frames", () => {
    const encode = createPcm16Encoder(44_100);
    const total = [encode(new Float32Array(4_411)), encode(new Float32Array(4_409))].reduce(
      (bytes, chunk) => bytes + chunk.byteLength,
      0,
    );
    expect(total / voiceProtocol.sampleWidthBytes).toBe(3_200);
  });

  it("splits on sample boundaries within the per-message limit", () => {
    const sizes = splitPcmChunks(new ArrayBuffer(10), 5).map((chunk) => chunk.byteLength);
    expect(sizes).toEqual([4, 4, 2]);
  });
});
