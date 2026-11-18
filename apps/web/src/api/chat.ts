import { chatContract, type MerchantModeParams, voiceContract } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteBody } from "./client";

export type ChatInput = RouteBody<typeof chatContract.chat>;
export type CreateChatRunInput = RouteBody<typeof chatContract.createRun>;

/**
 * Direct chat through the public Fastify API. Action cards in the reply are
 * proposals only; executing one requires the normal authenticated endpoint
 * after explicit user confirmation.
 */
export function sendChatMessage(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: ChatInput,
  options: RequestOptions = {},
) {
  return client.request(chatContract.chat, { auth, params: target, body, ...options });
}

/** Queues background work; answers 202 with the queued run. */
export function createChatRun(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  body: CreateChatRunInput,
  idempotencyKey: string,
) {
  return client.request(chatContract.createRun, {
    auth,
    params: target,
    body,
    idempotencyKey,
  });
}

/** Only the requesting user can read a run. */
export function getChatRun(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantModeParams,
  chatRunId: string,
  options: RequestOptions = {},
) {
  return client.request(chatContract.getRun, {
    auth,
    params: { ...target, chatRunId },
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
