import {
  PaginationQuerySchema,
  UuidSchema,
  paymentsContract,
  type PaginationQuery,
  type PaymentListResponse,
  type PaymentResponse,
} from "@software/contract";
import {
  findPaymentById,
  listMerchantPayments,
  type DatabaseClient,
} from "@software/db";
import { AppError } from "@software/shared";
import {
  authorizeMerchantRead,
  requireMerchantActor,
  type AuthContext,
} from "../../middleware/index.js";
import { toPaymentDto } from "./mappers.js";

export interface PaymentsReadServiceOptions {
  db: DatabaseClient;
}

function parsePaymentId(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", message);
  }

  return parsed.data.toLowerCase();
}

export function createPaymentsReadService({
  db,
}: PaymentsReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<PaymentListResponse> {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(
      db,
      access,
      paymentsContract.list.config.access,
    );

    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid pagination parameters.",
      );
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : parsePaymentId(parsed.data.cursor, "Invalid payment cursor.");

    if (
      cursor !== undefined &&
      !(await findPaymentById(db, {
        ...access.scope,
        payment_id: cursor,
      }))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid payment cursor.",
      );
    }

    const page = await listMerchantPayments(db, {
      ...access.scope,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_payment_id: cursor }),
    });

    return {
      items: page.items.map(toPaymentDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    paymentId: string,
  ): Promise<PaymentResponse> {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(
      db,
      access,
      paymentsContract.get.config.access,
    );

    const payment = await findPaymentById(db, {
      ...access.scope,
      payment_id: parsePaymentId(
        paymentId,
        "Invalid payment identifier.",
      ),
    });

    if (!payment) {
      throw new AppError("not_found", "Payment not found.");
    }

    return { payment: toPaymentDto(payment) };
  }

  return { list, get };
}

export type PaymentsReadService = ReturnType<
  typeof createPaymentsReadService
>;