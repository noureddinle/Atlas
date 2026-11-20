import {
  type AuthenticatedMutationHeaders,
  type CreateMerchantBody,
  IDEMPOTENCY_KEY_HEADER,
  type MerchantListResponse,
  type MerchantModeParams,
  type MerchantOnboardingResponse,
  type MerchantParams,
  type MerchantResponse,
  type MerchantTaxSettingsResponse,
  type PaginationQuery,
  type UpdateMerchantDraftBody,
  type UpdateMerchantProfileBody,
  type UpdateMerchantTaxSettingsBody,
} from "@atlas/contract";
import type { FastifyReply, FastifyRequest } from "fastify";
import { requireSessionPrincipal } from "../auth/identity/index.js";
import type { MerchantsService } from "./service.js";

export function createMerchantsHandlers(service: MerchantsService) {
  async function create(
    request: FastifyRequest<{
      Body: CreateMerchantBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
    reply: FastifyReply,
  ): Promise<MerchantResponse> {
    const identity = requireSessionPrincipal(request.auth);

    const response = await service.create(
      identity.user.id,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );

    reply.code(201);
    return response;
  }

  async function list(
    request: FastifyRequest<{
      Querystring: PaginationQuery;
    }>,
  ): Promise<MerchantListResponse> {
    const identity = requireSessionPrincipal(request.auth);

    return service.list(identity.user.id, request.query);
  }

  async function get(
    request: FastifyRequest<{ Params: MerchantParams }>,
  ): Promise<MerchantResponse> {
    const identity = requireSessionPrincipal(request.auth);

    return service.get(identity.user.id, request.params.merchantId);
  }

  async function getOnboarding(
    request: FastifyRequest<{ Params: MerchantModeParams }>,
  ): Promise<MerchantOnboardingResponse> {
    return service.getOnboarding(request.auth);
  }

  async function updateProfile(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: UpdateMerchantProfileBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<MerchantResponse> {
    const identity = requireSessionPrincipal(request.auth);

    return service.updateProfile(
      identity.user.id,
      request.params.merchantId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function updateDraft(
    request: FastifyRequest<{
      Params: MerchantParams;
      Body: UpdateMerchantDraftBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<MerchantResponse> {
    const identity = requireSessionPrincipal(request.auth);

    return service.updateDraft(
      identity.user.id,
      request.params.merchantId,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  async function getTaxSettings(
    request: FastifyRequest<{
      Params: MerchantModeParams;
    }>,
  ): Promise<MerchantTaxSettingsResponse> {
    return service.getTaxSettings(request.auth);
  }

  async function updateTaxSettings(
    request: FastifyRequest<{
      Params: MerchantModeParams;
      Body: UpdateMerchantTaxSettingsBody;
      Headers: AuthenticatedMutationHeaders;
    }>,
  ): Promise<MerchantTaxSettingsResponse> {
    return service.updateTaxSettings(
      request.auth,
      request.body,
      request.headers[IDEMPOTENCY_KEY_HEADER],
    );
  }

  return {
    create,
    list,
    get,
    getOnboarding,
    updateProfile,
    updateDraft,
    getTaxSettings,
    updateTaxSettings,
  };
}

export type MerchantsHandlers = ReturnType<typeof createMerchantsHandlers>;
