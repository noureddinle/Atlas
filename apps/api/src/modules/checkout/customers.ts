import { randomUUID } from "node:crypto";
import {
  createCustomer,
  findOrCreateCustomerByEmail,
  type CreateCustomerInput,
  type DatabaseTransaction,
  type PrepareCheckoutPaymentInput,
} from "@software/db";
import type { CustomerEncryption } from "../customers/encryption.js";

export interface ResolveCheckoutCustomerInput
  extends Pick<
    CreateCustomerInput,
    "merchant_id" | "mode" | "actor" | "request_id"
  > {
  customer: NonNullable<PrepareCheckoutPaymentInput["customer"]>;
}

export interface CheckoutCustomerResolverOptions {
  encryption: Pick<CustomerEncryption, "encryptFields">;
}

export function createCheckoutCustomerResolver({
  encryption,
}: CheckoutCustomerResolverOptions) {
  return async function resolveCheckoutCustomer(
    trx: DatabaseTransaction,
    input: ResolveCheckoutCustomerInput,
  ): Promise<string | null> {
    const { customer } = input;

    if (
      customer.name === undefined &&
      customer.email === undefined &&
      customer.phone === undefined
    ) {
      return null;
    }

    const id = randomUUID();

    const fields = await encryption.encryptFields(
      {
        merchant_id: input.merchant_id,
        mode: input.mode,
        customer_id: id,
      },
      customer,
    );

    const candidate: CreateCustomerInput = {
      merchant_id: input.merchant_id,
      mode: input.mode,
      actor: input.actor,
      ...(input.request_id === undefined
        ? {}
        : { request_id: input.request_id }),
      id,
      ...fields,
    };

    if (fields.email != null) {
      const result = await findOrCreateCustomerByEmail(trx, {
        ...candidate,
        email: fields.email,
      });

      return result.customer.id;
    }

    const created = await createCustomer(trx, candidate);
    return created.id;
  };
}

export type CheckoutCustomerResolver = ReturnType<
  typeof createCheckoutCustomerResolver
>;