import {
  type AuthenticatedMutationHeaders,
  type BankVerificationCollectionParams,
  type BankVerificationListResponse,
  type BankVerificationParams,
  type BankVerificationResponse,
  IDEMPOTENCY_KEY_HEADER,
  type PaginationQuery,
  type StartBankVerificationBody,
} from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { VerificationsService } from "./service.js";

export function createVerificationsHandlers(
  service: VerificationsService,
) {
  async function start(
    request: FastifyRequest<{
      Params: BankVerificationCollectionParams;
      Body: StartBankVerificationBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<BankVerificationResponse> {
    const response = await service.start(
      request.auth,
      request.params.bankAccountId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  async function list(
    request: FastifyRequest<{
      Params: BankVerificationCollectionParams;
      Querystring: PaginationQuery;
    }>,
  ): Promise<BankVerificationListResponse> {
    return service.list(
      request.auth,
      request.params.bankAccountId,
      request.query,
    );
  }

  async function get(
    request: FastifyRequest<{
      Params: BankVerificationParams;
    }>,
  ): Promise<BankVerificationResponse> {
    return service.get(
      request.auth,
      request.params.bankAccountId,
      request.params.verificationId,
    );
  }

  return { start, list, get };
}

export type VerificationsHandlers = ReturnType<
  typeof createVerificationsHandlers
>;