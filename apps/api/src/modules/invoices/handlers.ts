import type {
  AuthenticatedMutationHeaders,
  CreateInvoiceBody,
  EmptyBody,
  InvoiceBalanceResponse,
  InvoiceDetailsResponse,
  InvoiceItemListResponse,
  InvoiceListResponse,
  InvoiceParams,
  InvoicePaymentListResponse,
  InvoiceResponse,
  InvoiceStreamEvent,
  ListInvoicePaymentsQuery,
  ListInvoicesQuery,
  MerchantModeParams,
  ReplaceInvoiceItemsBody,
  UpdateInvoiceDraftBody,
  UpdateInvoiceMetadataBody,
} from "@software/contract";
import { IDEMPOTENCY_KEY_HEADER } from "@software/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import { sendSseEvents } from "../../http/index.js";
import type { InvoicesService } from "./service.js";

export function createInvoicesHandlers(service: InvoicesService, shutdownSignal?: AbortSignal) {
  async function create(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: CreateInvoiceBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<InvoiceResponse> {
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
      Querystring: ListInvoicesQuery;
    }>,
  ): Promise<InvoiceListResponse> {
    return service.list(request.auth, request.query);
  }

  async function get(
    request: FastifyRequest<{
      Params: InvoiceParams;
    }>,
  ): Promise<InvoiceDetailsResponse> {
    return service.get(request.auth, request.params.invoiceId);
  }

  async function update(
    request: FastifyRequest<{
      Params: InvoiceParams;
      Body: UpdateInvoiceDraftBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<InvoiceResponse> {
    return service.update(
      request.auth,
      request.params.invoiceId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function updateMetadata(
    request: FastifyRequest<{
      Params: InvoiceParams;
      Body: UpdateInvoiceMetadataBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<InvoiceResponse> {
    return service.updateMetadata(
      request.auth,
      request.params.invoiceId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function items(
    request: FastifyRequest<{
      Params: InvoiceParams;
    }>,
  ): Promise<InvoiceItemListResponse> {
    return service.items(request.auth, request.params.invoiceId);
  }

  async function replaceItems(
    request: FastifyRequest<{
      Params: InvoiceParams;
      Body: ReplaceInvoiceItemsBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<InvoiceResponse> {
    return service.replaceItems(
      request.auth,
      request.params.invoiceId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function finalize(
    request: FastifyRequest<{
      Params: InvoiceParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<InvoiceResponse> {
    return service.finalize(
      request.auth,
      request.params.invoiceId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function voidInvoice(
    request: FastifyRequest<{
      Params: InvoiceParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<InvoiceResponse> {
    return service.void(
      request.auth,
      request.params.invoiceId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function markUncollectible(
    request: FastifyRequest<{
      Params: InvoiceParams;
      Body: EmptyBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<InvoiceResponse> {
    return service.markUncollectible(
      request.auth,
      request.params.invoiceId,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function balance(
    request: FastifyRequest<{
      Params: InvoiceParams;
    }>,
  ): Promise<InvoiceBalanceResponse> {
    return service.balance(request.auth, request.params.invoiceId);
  }

  async function payments(
    request: FastifyRequest<{
      Params: InvoiceParams;
      Querystring: ListInvoicePaymentsQuery;
    }>,
  ): Promise<InvoicePaymentListResponse> {
    return service.payments(request.auth, request.params.invoiceId, request.query);
  }

  async function stream(
    request: FastifyRequest<{ Params: InvoiceParams }>,
    reply: FastifyReply,
  ): Promise<void> {
    return sendSseEvents<InvoiceStreamEvent>(request, reply, {
      open: (signal) => service.stream(request.auth ?? null, request.params.invoiceId, signal),
      failure: {
        type: "invoice.stream.error",
        data: { code: "stream_unavailable" },
      },
      shutdownSignal,
    });
  }

  return {
    create,
    list,
    get,
    update,
    updateMetadata,
    items,
    replaceItems,
    finalize,
    void: voidInvoice,
    markUncollectible,
    balance,
    payments,
    stream,
  };
}

export type InvoicesHandlers = ReturnType<typeof createInvoicesHandlers>;
