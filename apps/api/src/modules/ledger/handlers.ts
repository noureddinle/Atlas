import type {
  LedgerTransactionListResponse,
  LedgerTransactionParams,
  LedgerTransactionResponse,
  MerchantModeParams,
  PaginationQuery,
  WalletLedgerEntryListResponse,
  WalletParams,
} from "@software/contract";
import type { FastifyRequest } from "fastify";
import type { LedgerService } from "./service.js";

export function createLedgerHandlers(
  service: LedgerService,
) {
  async function list(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Querystring: PaginationQuery;
    }>,
  ): Promise<LedgerTransactionListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: LedgerTransactionParams;
    }>,
  ): Promise<LedgerTransactionResponse> {
    return service.get(
      request.auth,
      request.params.transactionId,
    );
  }

  async function walletEntries(
    request: FastifyRequest<{
      Params: WalletParams;
      Querystring: PaginationQuery;
    }>,
  ): Promise<WalletLedgerEntryListResponse> {
    return service.walletEntries(
      request.auth,
      request.params.walletId,
      request.query,
    );
  }

  return { list, get, walletEntries };
}

export type LedgerHandlers = ReturnType<
  typeof createLedgerHandlers
>;