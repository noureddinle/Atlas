import {
  type AssistantChatResponse,
  type VoiceErrorEvent,
  VoiceServerEventSchema,
  voiceProtocol,
} from "@software/contract";
import { useCallback, useEffect, useRef, useState } from "react";
import { createVoiceToken } from "../../api/assistant.js";
import {
  type ApiRequestError,
  isApiRequestError,
  ScopeUnavailableError,
} from "../../api/errors.js";
import type { MerchantModeTarget } from "../../lib/scope.js";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider.js";
import {
  createPcm16Encoder,
  type MicrophoneCapture,
  splitPcmChunks,
  startMicrophoneCapture,
} from "./audio.js";

export type AssistantVoiceStatus = "idle" | "connecting" | "open" | "closed";

export type AssistantVoiceFailure =
  | { readonly kind: "token"; readonly error: ApiRequestError }
  | {
      readonly kind: "server";
      readonly code: VoiceErrorEvent["code"];
      readonly message: string;
      readonly turnId: string | null;
    }
  /** Abnormal close. 1008 means the token or origin was rejected. */
  | { readonly kind: "socket"; readonly closeCode: number }
  | { readonly kind: "protocol" }
  | { readonly kind: "microphone"; readonly name: string };

export interface AssistantVoiceState {
  readonly status: AssistantVoiceStatus;
  /** Turn currently accepting audio or awaiting its reply. */
  readonly turnId: string | null;
  readonly capturing: boolean;
  readonly transcript: string | null;
  /** Reply text accumulated from deltas for the latest turn. */
  readonly reply: string;
  /** Final reply with citations and proposal-only action cards. */
  readonly result: AssistantChatResponse | null;
  readonly failure: AssistantVoiceFailure | null;
}

export interface AssistantVoice extends AssistantVoiceState {
  connect(): Promise<void>;
  disconnect(): void;
  /** Starts a turn and returns its id, or null when the socket is not open or a turn is active. */
  startTurn(options?: { language?: string }): string | null;
  /** Sends mono 16 kHz s16le PCM for the active turn. Returns false once nothing more can be sent. */
  sendAudio(pcm: ArrayBuffer): boolean;
  commitTurn(): void;
  cancelTurn(): void;
  /** Streams the microphone into the active turn; commits automatically at the utterance limit. */
  startMicrophone(): Promise<void>;
  stopMicrophone(): void;
}

const initialState: AssistantVoiceState = {
  status: "idle",
  turnId: null,
  capturing: false,
  transcript: null,
  reply: "",
  result: null,
  failure: null,
};

const normalClosures = new Set([1000, 1001]);

function createTurnId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function parseServerEvent(data: unknown) {
  if (typeof data !== "string") return null;
  try {
    const parsed = VoiceServerEventSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Assistant voice over the existing protocol: a 60-second token from the
 * public API, the server-provided WebSocket URL, authentication in the first
 * JSON frame (never in the URL), JSON control events and binary PCM frames.
 * Disconnecting, a scope change or unmounting aborts the token request,
 * closes the socket, releases the microphone and ignores late events.
 */
export function useAssistantVoice(target: MerchantModeTarget | null | undefined): AssistantVoice {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  const [state, setState] = useState<AssistantVoiceState>(initialState);
  const generation = useRef(0);
  const socket = useRef<WebSocket | null>(null);
  const tokenRequest = useRef<AbortController | null>(null);
  const capture = useRef<MicrophoneCapture | null>(null);
  const turn = useRef<{ id: string; bytes: number } | null>(null);

  const stopMicrophone = useCallback(() => {
    capture.current?.stop();
    capture.current = null;
    setState((current) => (current.capturing ? { ...current, capturing: false } : current));
  }, []);

  const send = useCallback((message: string | ArrayBuffer) => {
    const open = socket.current;
    if (open?.readyState !== WebSocket.OPEN) return false;
    open.send(message);
    return true;
  }, []);

  const disconnect = useCallback(() => {
    generation.current += 1;
    tokenRequest.current?.abort();
    tokenRequest.current = null;
    capture.current?.stop();
    capture.current = null;
    turn.current = null;
    const closing = socket.current;
    socket.current = null;
    if (closing) {
      closing.onopen = null;
      closing.onmessage = null;
      closing.onerror = null;
      closing.onclose = null;
      if (closing.readyState === WebSocket.CONNECTING || closing.readyState === WebSocket.OPEN) {
        closing.close(1000);
      }
    }
    setState((current) => ({ ...current, status: "closed", turnId: null, capturing: false }));
  }, []);

  const handleMessage = useCallback(
    (data: unknown) => {
      const event = parseServerEvent(data);
      if (event === null) {
        setState((current) => ({ ...current, failure: { kind: "protocol" } }));
        return;
      }
      const active = turn.current?.id ?? null;
      if (event.type === "error") {
        const turnId = event.turn_id ?? null;
        if (turnId !== null && turnId === active) {
          turn.current = null;
          stopMicrophone();
        }
        setState((current) => ({
          ...current,
          turnId: turnId !== null && turnId === active ? null : current.turnId,
          failure: { kind: "server", code: event.code, message: event.message, turnId },
        }));
        return;
      }
      // Late events for a cancelled or superseded turn are ignored.
      if (event.turn_id !== active) return;
      switch (event.type) {
        case "started":
          setState((current) => ({ ...current, turnId: event.turn_id }));
          return;
        case "transcript":
          setState((current) => ({ ...current, transcript: event.text }));
          return;
        case "reply_delta":
          setState((current) => ({ ...current, reply: current.reply + event.text }));
          return;
        case "reply_done": {
          turn.current = null;
          const result = { reply: event.reply, citations: event.citations, actions: event.actions };
          setState((current) => ({ ...current, turnId: null, reply: event.reply, result }));
          return;
        }
        case "cancelled":
          turn.current = null;
          setState((current) => ({ ...current, turnId: null }));
          return;
      }
    },
    [stopMicrophone],
  );

  const connect = useCallback(async () => {
    if (socket.current || tokenRequest.current) return;
    const current = ++generation.current;
    const controller = new AbortController();
    tokenRequest.current = controller;
    setState({ ...initialState, status: "connecting" });
    let grant: { token: string; websocketUrl: string };
    try {
      if (scope === null) throw new ScopeUnavailableError();
      grant = await createVoiceToken(context.client, credentialFor(context, scope), scope, {
        signal: controller.signal,
      });
    } catch (error) {
      if (current !== generation.current) return;
      tokenRequest.current = null;
      if (!isApiRequestError(error)) throw error;
      setState({ ...initialState, failure: { kind: "token", error } });
      return;
    }
    if (current !== generation.current) return;
    tokenRequest.current = null;

    const opened = new WebSocket(grant.websocketUrl);
    opened.binaryType = "arraybuffer";
    socket.current = opened;
    opened.onopen = () => {
      if (current !== generation.current) return;
      opened.send(JSON.stringify({ type: "authenticate", token: grant.token }));
      opened.onopen = null;
      setState((state) => ({ ...state, status: "open" }));
    };
    opened.onmessage = (event: MessageEvent<unknown>) => {
      if (current === generation.current) handleMessage(event.data);
    };
    opened.onclose = (event) => {
      if (current !== generation.current) return;
      socket.current = null;
      turn.current = null;
      capture.current?.stop();
      capture.current = null;
      setState((state) => ({
        ...state,
        status: "closed",
        turnId: null,
        capturing: false,
        failure: normalClosures.has(event.code)
          ? state.failure
          : { kind: "socket", closeCode: event.code },
      }));
    };
  }, [context, scope, handleMessage]);

  const startTurn = useCallback(
    (options: { language?: string } = {}) => {
      if (turn.current !== null) return null;
      const id = createTurnId();
      const message =
        options.language === undefined
          ? { type: "start", turn_id: id }
          : { type: "start", turn_id: id, language: options.language };
      if (!send(JSON.stringify(message))) return null;
      turn.current = { id, bytes: 0 };
      setState((current) => ({
        ...current,
        turnId: id,
        transcript: null,
        reply: "",
        result: null,
        failure: null,
      }));
      return id;
    },
    [send],
  );

  const commitTurn = useCallback(() => {
    const active = turn.current;
    stopMicrophone();
    if (active) send(JSON.stringify({ type: "commit", turn_id: active.id }));
  }, [send, stopMicrophone]);

  const cancelTurn = useCallback(() => {
    const active = turn.current;
    stopMicrophone();
    turn.current = null;
    if (active) send(JSON.stringify({ type: "cancel", turn_id: active.id }));
    setState((current) => ({ ...current, turnId: null }));
  }, [send, stopMicrophone]);

  const sendAudio = useCallback(
    (pcm: ArrayBuffer) => {
      const active = turn.current;
      if (active === null) return false;
      for (const chunk of splitPcmChunks(pcm)) {
        if (active.bytes + chunk.byteLength > voiceProtocol.maxUtteranceBytes) return false;
        if (!send(chunk)) return false;
        active.bytes += chunk.byteLength;
      }
      return true;
    },
    [send],
  );

  const startMicrophone = useCallback(async () => {
    if (turn.current === null || capture.current !== null) return;
    const current = generation.current;
    let started: MicrophoneCapture;
    let encode: ((frame: Float32Array) => ArrayBuffer) | null = null;
    try {
      started = await startMicrophoneCapture((frame) => {
        if (encode && !sendAudio(encode(frame))) commitTurn();
      });
      encode = createPcm16Encoder(started.sampleRate);
    } catch (error) {
      const name = error instanceof Error ? error.name : "Error";
      setState((state) => ({ ...state, failure: { kind: "microphone", name } }));
      return;
    }
    // Disconnected or the turn ended while permission was pending.
    if (current !== generation.current || turn.current === null) {
      started.stop();
      return;
    }
    capture.current = started;
    setState((state) => ({ ...state, capturing: true }));
  }, [sendAudio, commitTurn]);

  useEffect(() => {
    if (scope === null) return undefined;
    // A new session, merchant or mode never reuses the previous scope's socket.
    return () => disconnect();
  }, [scope, disconnect]);

  return {
    ...state,
    connect,
    disconnect,
    startTurn,
    sendAudio,
    commitTurn,
    cancelTurn,
    startMicrophone,
    stopMicrophone,
  };
}
