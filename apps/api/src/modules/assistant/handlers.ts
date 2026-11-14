import type {
  AssistantChatBody,
  AssistantChatResponse,
  AssistantJobParams,
  AssistantJobResponse,
  AssistantJobStreamEvent,
  AssistantToolCall,
  AssistantToolResult,
  AuthenticatedMutationHeaders,
  CreateAssistantJobBody,
  EmptyBody,
  VoiceTokenResponse,
} from "@software/contract";
import { IDEMPOTENCY_KEY_HEADER } from "@software/contract";
import { AppError } from "@software/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import { sendSseEvents } from "../../http/sse.js";
import type { AssistantService } from "./service.js";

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

export function createAssistantHandlers(service: AssistantService, shutdownSignal?: AbortSignal) {
  async function createJob(
    request: FastifyRequest<{
      Body: CreateAssistantJobBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<AssistantJobResponse> {
    const response = await service.createJob(
      request.auth,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
    reply
      .code(202)
      .header("Cache-Control", "no-store")
      .header(
        "Location",
        `/v1/merchants/${response.job.merchantId}/${response.job.mode}/assistant/jobs/${response.job.id}`,
      )
      .header("Retry-After", "2");
    return response;
  }

  async function getJob(
    request: FastifyRequest<{ Params: AssistantJobParams }>,
    reply: FastifyReply,
  ): Promise<AssistantJobResponse> {
    reply.header("Cache-Control", "no-store");
    return service.getJob(request.auth, request.params.assistantJobId);
  }
  async function chat(
    request: FastifyRequest<{ Body: AssistantChatBody }>,
    reply: FastifyReply,
  ): Promise<AssistantChatResponse> {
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
    request: FastifyRequest<{ Body: AssistantToolCall }>,
    reply: FastifyReply,
  ): Promise<AssistantToolResult> {
    try {
      return await service.executeTool(request.headers, request.body);
    } catch (error) {
      if (error instanceof AppError && error.code === "unauthorized") {
        reply.header("WWW-Authenticate", "Bearer");
      }

      throw error;
    }
  }

  async function streamJob(
    request: FastifyRequest<{ Params: AssistantJobParams }>,
    reply: FastifyReply,
  ): Promise<void> {
    return sendSseEvents<AssistantJobStreamEvent>(request, reply, {
      open: (signal) => service.streamJob(request.auth, request.params.assistantJobId, signal),
      failure: {
        type: "assistant.stream.error",
        data: { code: "stream_unavailable" },
      },
      shutdownSignal,
    });
  }

  return { chat, createVoiceToken, executeTool, createJob, getJob, streamJob };
}

export type AssistantHandlers = ReturnType<typeof createAssistantHandlers>;
