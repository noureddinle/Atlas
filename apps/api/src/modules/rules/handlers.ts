import {
  type AuthenticatedMutationHeaders,
  type EmptyBody,
  IDEMPOTENCY_KEY_HEADER,
  type ListMoneyRulesQuery,
  type MerchantParams,
  type MoneyRuleListResponse,
  type MoneyRuleParams,
  type MoneyRuleResponse,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { MoneyRulesService } from "./service.js";

export function createMoneyRulesHandlers(service: MoneyRulesService) {
  async function list(
    request: FastifyRequest<{ Params: MerchantParams; Querystring: ListMoneyRulesQuery }>,
    reply: FastifyReply,
  ): Promise<MoneyRuleListResponse> {
    reply.header("Cache-Control", "no-store");
    return service.list(request.auth ?? null, request.query);
  }

  async function get(
    request: FastifyRequest<{ Params: MoneyRuleParams }>,
    reply: FastifyReply,
  ): Promise<MoneyRuleResponse> {
    reply.header("Cache-Control", "no-store");
    return service.get(request.auth ?? null, request.params.ruleId);
  }

  async function disable(
    request: FastifyRequest<{
      Params: MoneyRuleParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<MoneyRuleResponse> {
    reply.header("Cache-Control", "no-store");
    return service.disable(
      request.auth ?? null,
      request.params.ruleId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return { list, get, disable };
}
