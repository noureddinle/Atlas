import { randomUUID } from "node:crypto";
import {
  type CreateCustomerInput,
  createCustomer,
  type DatabaseTransaction,
  findOrCreateCustomerByEmail,
  type PrepareCheckoutPaymentInput,
} from "@atlas/db";
import type { CustomerEncryption } from "../customers/index.js";

export interface ResolveCheckoutCustomerInput
  extends Pick<CreateCustomerInput, "merchant_id" | "actor" | "request_id"> {
  customer: NonNullable<PrepareCheckoutPaymentInput["customer"]>;
}

export interface CheckoutCustomerResolverOptions {
  encryption: Pick<CustomerEncryption, "encryptFields">;
}

export function createCheckoutCustomerResolver({ encryption }: CheckoutCustomerResolverOptions) {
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

    // The candidate row is inserted with the default encryption version.
    const fields = await encryption.encryptFields(
      {
        merchant_id: input.merchant_id,
        customer_id: id,
      },
      customer,
    );

    const candidate: CreateCustomerInput = {
      merchant_id: input.merchant_id,
      actor: input.actor,
      ...(input.request_id === undefined ? {} : { request_id: input.request_id }),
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

export type CheckoutCustomerResolver = ReturnType<typeof createCheckoutCustomerResolver>;
