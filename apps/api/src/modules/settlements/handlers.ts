import type {
  MerchantModeParams,
  PaginationQuery,
  SettlementLineListResponse,
  SettlementListResponse,
  SettlementParams,
  SettlementResponse,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { SettlementsService } from "./service.js";

export function createSettlementsHandlers(service: SettlementsService) {
  async function list(
    request: FastifyRequest<{ Params: MerchantModeParams; Querystring: PaginationQuery }>,
    reply: FastifyReply,
  ): Promise<SettlementListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.list(request.auth ?? null, request.query);
  }
  async function get(
    request: FastifyRequest<{ Params: SettlementParams }>,
    reply: FastifyReply,
  ): Promise<SettlementResponse> {
    reply.header("Cache-Control", "no-store");
    return service.get(request.auth ?? null, request.params.settlementId);
  }
  async function lines(
    request: FastifyRequest<{ Params: SettlementParams; Querystring: PaginationQuery }>,
    reply: FastifyReply,
  ): Promise<SettlementLineListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.lines(request.auth ?? null, request.params.settlementId, request.query);
  }
  return { list, get, lines };
}

export type SettlementsHandlers = ReturnType<typeof createSettlementsHandlers>;
