import { randomUUID } from "node:crypto";
import {
  type CreateCustomerBody,
  CreateCustomerBodySchema,
  type CustomerResponse,
  CustomerResponseSchema,
  customersContract,
  type UpdateCustomerBody,
  UpdateCustomerBodySchema,
  UuidSchema,
} from "@atlas/contract";
import {
  anonymizeCustomer,
  CustomerError,
  type CustomerTarget,
  createCustomer,
  type DatabaseClient,
  findCustomerById,
  updateCustomer,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeMerchantWrite, requireMerchantActor } from "../merchants/access/index.js";
import type { CustomerEncryption } from "./encryption.js";
import { toCustomerDto } from "./mappers.js";

export interface CustomersWriteServiceOptions {
  db: DatabaseClient;
  encryption: Pick<CustomerEncryption, "encryptFields">;
}

function parseCustomerId(value: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid customer identifier.");
  }

  return parsed.data.toLowerCase();
}

function throwCustomerError(error: unknown): never {
  if (error instanceof CustomerError) {
    switch (error.code) {
      case "merchant_not_found":
      case "customer_not_found":
        throw new AppError("not_found", "Customer not found.");

      case "customer_conflict":
        throw new AppError("conflict", "Customer ID or email is already in use.");

      case "customer_anonymized":
        throw new AppError("conflict", "An anonymized customer cannot be updated.");
    }
  }

  throw error;
}

export function createCustomersWriteService({ db, encryption }: CustomersWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateCustomerBody,
    key: string,
  ): Promise<CustomerResponse> {
    const access = requireMerchantActor(context);
    const parsed = CreateCustomerBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid customer details.");
    }

    const input = parsed.data;
    const route = customersContract.create;

    try {
      return await executeIdempotently<CustomerResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", access.scope.merchant_id),
        body: input,
        responseCode: 201,
        responseSchema: CustomerResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const target: CustomerTarget = {
            ...access.scope,
            customer_id: randomUUID(),
          };
          const fields = await encryption.encryptFields(target, input);

          const customer = await createCustomer(trx, {
            ...access.scope,
            actor: access.actor,
            id: target.customer_id,
            ...fields,
            external_reference: input.externalReference ?? null,
            metadata: input.metadata ?? {},
          });

          return { customer: toCustomerDto(customer) };
        },
      });
    } catch (error) {
      throwCustomerError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    customerId: string,
    body: UpdateCustomerBody,
    key: string,
  ): Promise<CustomerResponse> {
    const access = requireMerchantActor(context);

    const target: CustomerTarget = {
      ...access.scope,
      customer_id: parseCustomerId(customerId),
    };

    const parsed = UpdateCustomerBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid customer update.");
    }

    const input = parsed.data;
    const route = customersContract.update;

    try {
      return await executeIdempotently<CustomerResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":customerId", target.customer_id),
        body: input,
        responseCode: 200,
        responseSchema: CustomerResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          // Ciphertext written into an existing row uses that row's stored version.
          const current = await findCustomerById(trx, target);

          if (!current) throw new CustomerError("customer_not_found");

          const fields = await encryption.encryptFields(target, input);

          const customer = await updateCustomer(trx, {
            ...target,
            actor: access.actor,
            ...fields,
            ...(input.externalReference === undefined
              ? {}
              : { external_reference: input.externalReference }),
            ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
          });

          return { customer: toCustomerDto(customer) };
        },
      });
    } catch (error) {
      throwCustomerError(error);
    }
  }

  async function anonymize(
    context: AuthContext | null,
    customerId: string,
    key: string,
  ): Promise<CustomerResponse> {
    const access = requireMerchantActor(context);

    const target: CustomerTarget = {
      ...access.scope,
      customer_id: parseCustomerId(customerId),
    };

    const route = customersContract.anonymize;

    try {
      return await executeIdempotently<CustomerResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":customerId", target.customer_id),
        body: {},
        responseCode: 200,
        responseSchema: CustomerResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const customer = await anonymizeCustomer(trx, {
            ...target,
            actor: access.actor,
          });

          return { customer: toCustomerDto(customer) };
        },
      });
    } catch (error) {
      throwCustomerError(error);
    }
  }

  return { create, update, anonymize };
}

export type CustomersWriteService = ReturnType<typeof createCustomersWriteService>;
