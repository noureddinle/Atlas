import type {
  ListTransactionsQuery,
  MerchantModeParams,
  TransactionListResponse,
  TransactionParams,
  TransactionResponse,
  TransactionsStreamEvent,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import { sendSseEvents } from "../../http/sse/index.js";
import type { TransactionsService } from "./service.js";

export function createTransactionsHandlers(
  service: TransactionsService,
  shutdownSignal?: AbortSignal,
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

  async function stream(
    request: FastifyRequest<{
      Params: MerchantModeParams;
    }>,
    reply: FastifyReply,
  ): Promise<void> {
    return sendSseEvents<TransactionsStreamEvent>(request, reply, {
      open: (signal) => service.stream(request.auth ?? null, signal),
      failure: {
        type: "transactions.stream.error",
        data: { code: "stream_unavailable" },
      },
      shutdownSignal,
    });
  }

  return { list, get, stream };
}

export type TransactionsHandlers = ReturnType<
  typeof createTransactionsHandlers
>;