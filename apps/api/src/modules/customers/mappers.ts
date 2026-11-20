import {
  type CustomerDetails as CustomerDetailsDto,
  CustomerDetailsSchema,
  type Customer as CustomerDto,
  CustomerSchema,
} from "@atlas/contract";
import type { Customer } from "@atlas/db";

export function toCustomerDto(customer: Customer): CustomerDto {
  return CustomerSchema.parse({
    id: customer.id,
    merchantId: customer.merchant_id,
    mode: customer.mode,
    externalReference: customer.external_reference,
    metadata: customer.metadata,
    createdAt: customer.created_at.toISOString(),
    updatedAt: customer.updated_at.toISOString(),
    anonymizedAt: customer.anonymized_at?.toISOString() ?? null,
  });
}

export function toCustomerDetailsDto(
  customer: Customer,
  contacts: Pick<CustomerDetailsDto, "name" | "email" | "phone">,
): CustomerDetailsDto {
  return CustomerDetailsSchema.parse({
    ...toCustomerDto(customer),
    name: contacts.name,
    email: contacts.email,
    phone: contacts.phone,
  });
}
