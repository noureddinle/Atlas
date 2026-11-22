import type {
  ListTransactionsQuery,
  MerchantModeParams,
  TransactionListResponse,
  TransactionParams,
  TransactionResponse,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { TransactionsService } from "./service.js";

export function createTransactionsHandlers(
  service: TransactionsService,
) {
  async function list(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Querystring: ListTransactionsQuery;
    }>,
    reply: FastifyReply,
  ): Promise<TransactionListResponse> {
    reply.header("Cache-Control", "no-store");

    return service.list(request.auth ?? null, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: TransactionParams;
    }>,
    reply: FastifyReply,
  ): Promise<TransactionResponse> {
    reply.header("Cache-Control", "no-store");

    return service.get(
      request.auth ?? null,
      request.params.kind,
      request.params.resourceId,
    );
  }

  return { list, get };
}

export type TransactionsHandlers = ReturnType<
  typeof createTransactionsHandlers
>;