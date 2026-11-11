import {
  customersContract,
  ListCustomerPaymentsQuerySchema,
  ListCustomersQuerySchema,
  UuidSchema,
  type CustomerDetailsResponse,
  type CustomerListResponse,
  type ListCustomerPaymentsQuery,
  type ListCustomersQuery,
  type PaymentListResponse,
} from "@software/contract";
import {
  findCustomerById,
  findCustomerPrivateById,
  listCustomerPayments,
  listCustomers,
  type DatabaseClient,
} from "@software/db";
import { AppError } from "@software/shared";
import {
  authorizeMerchantRead,
  requireMerchantActor,
  type AuthContext,
} from "../../middleware/index.js";
import { toPaymentDto } from "../payments/mappers.js";
import type { CustomerEncryption } from "./encryption.js";
import { toCustomerDetailsDto, toCustomerDto } from "./mappers.js";

export interface CustomersReadServiceOptions {
  db: DatabaseClient;
  encryption: Pick<CustomerEncryption, "decryptFields">;
}

function parseCustomerId(value: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid customer identifier.",
    );
  }

  return parsed.data.toLowerCase();
}

export function createCustomersReadService({
  db,
  encryption,
}: CustomersReadServiceOptions) {
  async function authorizeRead(
    context: AuthContext | null,
    operation: "list" | "get" | "payments",
  ) {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(
      db,
      access,
      customersContract[operation].config.access,
    );

    return access.scope;
  }

  async function list(
    context: AuthContext | null,
    query: ListCustomersQuery,
  ): Promise<CustomerListResponse> {
    const scope = await authorizeRead(context, "list");
    const parsed = ListCustomersQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid customer filters.",
      );
    }

    const cursor = parsed.data.cursor?.toLowerCase();

    const page = await listCustomers(db, {
      ...scope,
      include_anonymized: parsed.data.includeAnonymized === "true",
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_customer_id: cursor }),
    });

    return {
      items: page.items.map(toCustomerDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    customerId: string,
  ): Promise<CustomerDetailsResponse> {
    const scope = await authorizeRead(context, "get");

    const customer = await findCustomerPrivateById(db, {
      ...scope,
      customer_id: parseCustomerId(customerId),
    });

    if (!customer) {
      throw new AppError("not_found", "Customer not found.");
    }

    const contacts = await encryption.decryptFields(customer);

    return {
      customer: toCustomerDetailsDto(customer, contacts),
    };
  }

  async function payments(
    context: AuthContext | null,
    customerId: string,
    query: ListCustomerPaymentsQuery,
  ): Promise<PaymentListResponse> {
    const scope = await authorizeRead(context, "payments");

    const target = {
      ...scope,
      customer_id: parseCustomerId(customerId),
    };

    const parsed = ListCustomerPaymentsQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid customer payment pagination.",
      );
    }

    if (!(await findCustomerById(db, target))) {
      throw new AppError("not_found", "Customer not found.");
    }

    const cursor = parsed.data.cursor?.toLowerCase();

    const page = await listCustomerPayments(db, {
      ...target,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_payment_id: cursor }),
    });

    return {
      items: page.items.map(toPaymentDto),
      nextCursor: page.next_cursor,
    };
  }

  return { list, get, payments };
}

export type CustomersReadService = ReturnType<
  typeof createCustomersReadService
>;