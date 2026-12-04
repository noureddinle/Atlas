import {
  type AuthenticatedMutationHeaders,
  type ConvertEarmarkToPotBody,
  type ConvertEarmarkToPotResponse,
  type CreateEarmarkBody,
  type EarmarkListResponse,
  type EarmarkParams,
  type EarmarkResponse,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListEarmarksQuery,
  type MerchantParams,
  type UpdateEarmarkBody,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { EarmarksService } from "./service.js";

export function createEarmarksHandlers(service: EarmarksService) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: CreateEarmarkBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<EarmarkResponse> {
    reply.header("Cache-Control", "no-store");
    const response = await service.create(
      request.auth ?? null,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
    reply.code(201);
    return response;
  }

  async function list(
    request: FastifyRequest<{
      Params: MerchantParams;
      Querystring: ListEarmarksQuery;
    }>,
    reply: FastifyReply,
  ): Promise<EarmarkListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.list(request.auth ?? null, request.query);
  }

  async function get(
    request: FastifyRequest<{ Params: EarmarkParams }>,
    reply: FastifyReply,
  ): Promise<EarmarkResponse> {
    reply.header("Cache-Control", "no-store");
    return service.get(request.auth ?? null, request.params.earmarkId);
  }

  async function update(
    request: FastifyRequest<{
      Params: EarmarkParams;
      Body: UpdateEarmarkBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<EarmarkResponse> {
    reply.header("Cache-Control", "no-store");
    return service.update(
      request.auth ?? null,
      request.params.earmarkId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function archive(
    request: FastifyRequest<{
      Params: EarmarkParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<EarmarkResponse> {
    reply.header("Cache-Control", "no-store");
    return service.archive(
      request.auth ?? null,
      request.params.earmarkId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function convertToPot(
    request: FastifyRequest<{
      Params: EarmarkParams;
      Body: ConvertEarmarkToPotBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<ConvertEarmarkToPotResponse> {
    reply.header("Cache-Control", "no-store");

    const response = await service.convertToPot(
      request.auth ?? null,
      request.params.earmarkId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  return { create, list, get, update, archive, convertToPot };
}

export type EarmarksHandlers = ReturnType<typeof createEarmarksHandlers>;
