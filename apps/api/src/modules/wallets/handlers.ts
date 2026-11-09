import type {
  MerchantModeParams,
  PaginationQuery,
  WalletBalanceResponse,
  WalletLimitsResponse,
  WalletListResponse,
  WalletParams,
  WalletResponse,
} from "@software/contract";
import type { FastifyRequest } from "fastify";
import type { WalletsService } from "./service.js";

export function createWalletsHandlers(
  service: WalletsService,
) {
  async function list(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Querystring: PaginationQuery;
    }>,
  ): Promise<WalletListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{ Params: WalletParams }>,
  ): Promise<WalletResponse> {
    return service.get(
      request.auth,
      request.params.walletId,
    );
  }

  async function balance(
    request: FastifyRequest<{ Params: WalletParams }>,
  ): Promise<WalletBalanceResponse> {
    return service.balance(
      request.auth,
      request.params.walletId,
    );
  }

  async function limits(
    request: FastifyRequest<{ Params: WalletParams }>,
  ): Promise<WalletLimitsResponse> {
    return service.limits(
      request.auth,
      request.params.walletId,
    );
  }

  return { list, get, balance, limits };
}

export type WalletsHandlers = ReturnType<
  typeof createWalletsHandlers
>;