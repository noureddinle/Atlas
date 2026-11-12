import type {
  AuthenticatedMutationHeaders,
  CreateSubscriptionBody,
  EmptyBody,
  ListSubscriptionsQuery,
  MerchantModeParams,
  SetSubscriptionCancellationBody,
  SubscriptionListResponse,
  SubscriptionParams,
  SubscriptionResponse,
  UpdateSubscriptionBody,
} from "@software/contract";
import { IDEMPOTENCY_KEY_HEADER } from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { SubscriptionsService } from "./service.js";

export function createSubscriptionsHandlers(
  service: SubscriptionsService,
) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreateSubscriptionBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<SubscriptionResponse> {
    const response = await service.create(
      request.auth,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  async function list(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Querystring: ListSubscriptionsQuery;
    }>,
  ): Promise<SubscriptionListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: SubscriptionParams;
    }>,
  ): Promise<SubscriptionResponse> {
    return service.get(
      request.auth,
      request.params.subscriptionId,
    );
  }

  async function update(
    request: FastifyRequest<{
      Params: SubscriptionParams;
      Body: UpdateSubscriptionBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<SubscriptionResponse> {
    return service.update(
      request.auth,
      request.params.subscriptionId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function cancel(
    request: FastifyRequest<{
      Params: SubscriptionParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<SubscriptionResponse> {
    return service.cancel(
      request.auth,
      request.params.subscriptionId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function setCancellation(
    request: FastifyRequest<{
      Params: SubscriptionParams;
      Body: SetSubscriptionCancellationBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<SubscriptionResponse> {
    return service.setCancellation(
      request.auth,
      request.params.subscriptionId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return {
    create,
    list,
    get,
    update,
    cancel,
    setCancellation,
  };
}

export type SubscriptionsHandlers = ReturnType<
  typeof createSubscriptionsHandlers
>;