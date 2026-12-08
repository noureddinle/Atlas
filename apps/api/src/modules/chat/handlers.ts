import type {
  AuthenticatedMutationHeaders,
  ChatActionRef,
  ChatBody,
  ChatResponse,
  ChatRunParams,
  ChatRunResponse,
  ChatRunStreamEvent,
  ChatToolCall,
  ChatToolResult,
  CreateChatRunBody,
  EmptyBody,
  EnableChatMoneyRuleResponse,
  VoiceTokenResponse,
} from "@atlas/contract";
import { IDEMPOTENCY_KEY_HEADER } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import { sendSseEvents } from "../../http/sse/index.js";
import type { ChatService } from "./service.js";

async function withRequestCancellation<T>(
  reply: FastifyReply,
  operation: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const { signal } = controller;

  function onClose() {
    if (!reply.raw.writableFinished) controller.abort();
  }

  function onAbort() {
    if (!reply.raw.writableFinished) reply.raw.destroy();
  }

  reply.raw.once("close", onClose);
  signal.addEventListener("abort", onAbort, { once: true });

  if (reply.raw.destroyed) controller.abort();
  if (signal.aborted) onAbort();

  try {
    return await operation(signal);
  } finally {
    reply.raw.off("close", onClose);
    signal.removeEventListener("abort", onAbort);
  }
}

export function createChatHandlers(service: ChatService, shutdownSignal?: AbortSignal) {
  async function createRun(
    request: FastifyRequest<{
      Body: CreateChatRunBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<ChatRunResponse> {
    const response = await service.createRun(
      request.auth,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
    reply
      .code(202)
      .header("Cache-Control", "no-store")
      .header("Location", `/v1/merchants/${response.run.merchantId}/chat/runs/${response.run.id}`)
      .header("Retry-After", "2");
    return response;
  }

  async function getRun(
    request: FastifyRequest<{ Params: ChatRunParams }>,
    reply: FastifyReply,
  ): Promise<ChatRunResponse> {
    reply.header("Cache-Control", "no-store");
    return service.getRun(request.auth, request.params.chatRunId);
  }
  async function chat(
    request: FastifyRequest<{ Body: ChatBody }>,
    reply: FastifyReply,
  ): Promise<ChatResponse> {
    return withRequestCancellation(reply, (signal) =>
      service.chat(request.auth, request.body, signal),
    );
  }

  async function createVoiceToken(
    request: FastifyRequest<{ Body: EmptyBody }>,
    reply: FastifyReply,
  ): Promise<VoiceTokenResponse> {
    const response = await withRequestCancellation(reply, (signal) =>
      service.createVoiceToken(request.auth, signal),
    );

    reply.code(201);
    return response;
  }

  async function executeTool(
    request: FastifyRequest<{ Body: ChatToolCall }>,
    reply: FastifyReply,
  ): Promise<ChatToolResult> {
    try {
      return await service.executeTool(request.headers, request.body);
    } catch (error) {
      if (error instanceof AppError && error.code === "unauthorized") {
        reply.header("WWW-Authenticate", "Bearer");
      }

      throw error;
    }
  }

  async function streamRun(
    request: FastifyRequest<{ Params: ChatRunParams }>,
    reply: FastifyReply,
  ): Promise<void> {
    return sendSseEvents<ChatRunStreamEvent>(request, reply, {
      open: (signal) => service.streamRun(request.auth, request.params.chatRunId, signal),
      failure: {
        type: "chat.stream.error",
        data: { code: "stream_unavailable" },
      },
      shutdownSignal,
    });
  }

  async function enableMoneyRule(
    request: FastifyRequest<{
      Body: ChatActionRef;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<EnableChatMoneyRuleResponse> {
    return service.enableMoneyRule(
      request.auth,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { chat, createVoiceToken, executeTool, createRun, getRun, streamRun, enableMoneyRule };
}

export type ChatHandlers = ReturnType<typeof createChatHandlers>;
