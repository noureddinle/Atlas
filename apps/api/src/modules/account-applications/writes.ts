import {
  type AccountApplicationResponse,
  AccountApplicationResponseSchema,
  accountApplicationsContract,
  type CreateAccountApplicationBody,
  type UpdateAccountApplicationBody,
} from "@atlas/contract";
import {
  type AccountApplicationTarget,
  appendOutboxEvent,
  createAccountApplication,
  type DatabaseClient,
  type DatabaseTransaction,
  findPaymentProviderByCode,
  lockMerchantById,
  submitAccountApplication,
  updateAccountApplication,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeApplicationWrite, requireApplicationActor } from "./access.js";
import { throwApplicationError } from "./errors.js";
import { toAccountApplicationDto } from "./mappers.js";
import {
  parseApplicationUuid,
  parseCreateApplication,
  parseUpdateApplication,
} from "./validation.js";

export interface AccountApplicationsWriteServiceOptions {
  db: DatabaseClient;
  /** Configured partner code; applications are unavailable without one. */
  partnerProviderCode?: string;
  enqueueProcessing(trx: DatabaseTransaction, target: AccountApplicationTarget): Promise<void>;
  enqueuePublication(trx: DatabaseTransaction): Promise<void>;
}

export function createAccountApplicationsWriteService({
  db,
  partnerProviderCode,
  enqueueProcessing,
  enqueuePublication,
}: AccountApplicationsWriteServiceOptions) {
  async function partnerProviderId(trx: DatabaseTransaction): Promise<number> {
    const provider =
      partnerProviderCode === undefined
        ? undefined
        : await findPaymentProviderByCode(trx, partnerProviderCode);

    if (!provider?.active) {
      throw new AppError("service_unavailable", "Business account applications are unavailable.");
    }

    return provider.id;
  }

  async function create(
    context: AuthContext | null,
    body: CreateAccountApplicationBody,
    key: string,
  ): Promise<AccountApplicationResponse> {
    const access = requireApplicationActor(context);
    const input = parseCreateApplication(body);
    const route = accountApplicationsContract.create;

    try {
      return await executeIdempotently<AccountApplicationResponse>({
        db,
        scope: { user_id: access.userId },
        key,
        method: route.method,
        path: route.url.replace(":merchantId", access.scope.merchant_id),
        body: input,
        responseCode: 201,
        responseSchema: AccountApplicationResponseSchema,
        authorize: (trx) => authorizeApplicationWrite(trx, access, "create"),
        execute: async (trx) => {
          const providerId = await partnerProviderId(trx);
          const merchant = await lockMerchantById(trx, access.scope.merchant_id);
          const activity = input.activity ?? merchant?.activity ?? undefined;
          const city = input.city ?? merchant?.city ?? undefined;

          if (activity === undefined || city === undefined) {
            throw new AppError(
              "validation_error",
              "Provide the business activity and city missing from the merchant profile.",
            );
          }

          const application = await createAccountApplication(trx, {
            ...access.scope,
            actor: access.actor,
            payment_provider_id: providerId,
            created_by: access.userId,
            activity,
            city,
            address_line: input.addressLine,
            expected_monthly_volume_minor: BigInt(input.expectedMonthlyVolumeMinor),
          });

          return { accountApplication: toAccountApplicationDto(application, null) };
        },
      });
    } catch (error) {
      throwApplicationError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    applicationId: string,
    body: UpdateAccountApplicationBody,
    key: string,
  ): Promise<AccountApplicationResponse> {
    const access = requireApplicationActor(context);
    const target = { ...access.scope, application_id: parseApplicationUuid(applicationId) };
    const input = parseUpdateApplication(body);
    const route = accountApplicationsContract.update;

    try {
      return await executeIdempotently<AccountApplicationResponse>({
        db,
        scope: { user_id: access.userId },
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":applicationId", target.application_id),
        body: input,
        responseCode: 200,
        responseSchema: AccountApplicationResponseSchema,
        authorize: (trx) => authorizeApplicationWrite(trx, access, "update"),
        execute: async (trx) => {
          const application = await updateAccountApplication(trx, {
            ...target,
            actor: access.actor,
            ...(input.activity === undefined ? {} : { activity: input.activity }),
            ...(input.addressLine === undefined ? {} : { address_line: input.addressLine }),
            ...(input.city === undefined ? {} : { city: input.city }),
            ...(input.expectedMonthlyVolumeMinor === undefined
              ? {}
              : { expected_monthly_volume_minor: BigInt(input.expectedMonthlyVolumeMinor) }),
          });

          return { accountApplication: toAccountApplicationDto(application, null) };
        },
      });
    } catch (error) {
      throwApplicationError(error);
    }
  }

  async function submit(
    context: AuthContext | null,
    applicationId: string,
    key: string,
  ): Promise<AccountApplicationResponse> {
    const access = requireApplicationActor(context);
    const target = { ...access.scope, application_id: parseApplicationUuid(applicationId) };
    const route = accountApplicationsContract.submit;

    try {
      return await executeIdempotently<AccountApplicationResponse>({
        db,
        scope: { user_id: access.userId },
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":applicationId", target.application_id),
        body: {},
        responseCode: 200,
        responseSchema: AccountApplicationResponseSchema,
        authorize: (trx) => authorizeApplicationWrite(trx, access, "submit"),
        execute: async (trx) => {
          // The partner must still be configured; no request is sent from the API.
          await partnerProviderId(trx);

          const application = await submitAccountApplication(trx, {
            ...target,
            actor: access.actor,
            submitted_by: access.userId,
          });
          const dto = toAccountApplicationDto(application, null);

          await appendOutboxEvent(trx, {
            merchant_id: application.merchant_id,
            type: "account_application.submitted",
            data: { accountApplication: dto },
          });
          await enqueueProcessing(trx, target);
          await enqueuePublication(trx);

          return { accountApplication: dto };
        },
      });
    } catch (error) {
      throwApplicationError(error);
    }
  }

  return { create, update, submit };
}
