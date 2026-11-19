import type {
  AuthenticatedMutationHeaders,
  CreateSubscriptionBody,
  EmptyBody,
  InvoiceListResponse,
  ListSubscriptionInvoicesQuery,
  ListSubscriptionsQuery,
  MerchantModeParams,
  SetSubscriptionCancellationBody,
  SubscriptionListResponse,
  SubscriptionParams,
  SubscriptionResponse,
  SubscriptionStreamEvent,
  UpdateSubscriptionBody,
} from "@atlas/contract";
import { IDEMPOTENCY_KEY_HEADER } from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import { sendSseEvents } from "../../http/index.js";
import type { SubscriptionsService } from "./service.js";

export function createSubscriptionsHandlers(
  service: SubscriptionsService,
  shutdownSignal?: AbortSignal,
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
    return service.get(request.auth, request.params.subscriptionId);
  }

  async function invoices(
    request: FastifyRequest<{
      Params: SubscriptionParams;
      Querystring: ListSubscriptionInvoicesQuery;
    }>,
  ): Promise<InvoiceListResponse> {
    return service.invoices(request.auth, request.params.subscriptionId, request.query);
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

  async function stream(
    request: FastifyRequest<{ Params: SubscriptionParams }>,
    reply: FastifyReply,
  ): Promise<void> {
    return sendSseEvents<SubscriptionStreamEvent>(request, reply, {
      open: (signal) => service.stream(request.auth ?? null, request.params.subscriptionId, signal),
      failure: {
        type: "subscription.stream.error",
        data: { code: "stream_unavailable" },
      },
      shutdownSignal,
    });
  }

  return {
    create,
    list,
    get,
    invoices,
    update,
    cancel,
    setCancellation,
    stream,
  };
}

export type SubscriptionsHandlers = ReturnType<typeof createSubscriptionsHandlers>;
