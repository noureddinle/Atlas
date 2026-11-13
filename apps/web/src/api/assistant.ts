import { assistantContract, type MerchantModeParams, voiceContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody } from "./client.js";

export type AssistantChatInput = RouteBody<typeof assistantContract.chat>;
export type CreateAssistantJobInput = RouteBody<typeof assistantContract.createJob>;

/**
 * Direct chat through the public Fastify API. Action cards in the reply are
 * proposals only; executing one requires the normal authenticated endpoint
 * after explicit user confirmation.
 */
export function chatWithAssistant(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: AssistantChatInput,
  options: RequestOptions = {},
) {
  return client.request(assistantContract.chat, { auth, params: target, body, ...options });
}

/** Queues background work; answers 202 with the queued job. */
export function createAssistantJob(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreateAssistantJobInput,
  idempotencyKey: string,
) {
  return client.request(assistantContract.createJob, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

/** Only the requesting user can read a job. */
export function getAssistantJob(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  assistantJobId: string,
  options: RequestOptions = {},
) {
  return client.request(assistantContract.getJob, {
    auth,
    params: { ...target, assistantJobId },
    ...options,
  });
}

/**
 * Short-lived (60 s) voice token plus the server-chosen WebSocket URL. The
 * token is sent in the first socket frame, never in the URL, and is never cached.
 */
export function createVoiceToken(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  options: RequestOptions = {},
) {
  return client.request(voiceContract.createToken, {
    auth,
    params: target,
    body: {},
    ...options,
  });
}
