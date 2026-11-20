import {
  type PaginationQuery,
  PaginationQuerySchema,
  type PaymentEventListResponse,
  type PaymentListResponse,
  type PaymentResponse,
  paymentsContract,
  SequenceIdSchema,
  UuidSchema,
} from "@atlas/contract";
import {
  type DatabaseClient,
  findActiveUserSessionById,
  findPaymentById,
  listMerchantPayments,
  listPaymentEvents,
  type Payment,
  type PaymentTarget,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeMerchantRead, requireMerchantActor } from "../merchants/access/index.js";
import { requireAccess } from "./access.js";
import { toPaymentDto, toPaymentEventDto } from "./mappers.js";
import { MAX_INT64 } from "./validation.js";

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

function parsePagination(query: PaginationQuery) {
  const parsed = PaginationQuerySchema.safeParse(query);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid pagination parameters.");
  }

  return parsed.data;
}

function parseEventCursor(value: string): bigint {
  const parsed = SequenceIdSchema.safeParse(value);

  if (!parsed.success || BigInt(parsed.data) > MAX_INT64) {
    throw new AppError("validation_error", "Invalid payment event cursor.");
  }

  return BigInt(parsed.data);
}

export function createPaymentsReadService({ db }: PaymentsReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<PaymentListResponse> {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(db, access, paymentsContract.list.config.access);

    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid pagination parameters.");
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
      throw new AppError("validation_error", "Invalid payment cursor.");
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

  async function get(context: AuthContext | null, paymentId: string): Promise<PaymentResponse> {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(db, access, paymentsContract.get.config.access);

    const payment = await findPaymentById(db, {
      ...access.scope,
      payment_id: parsePaymentId(paymentId, "Invalid payment identifier."),
    });

    if (!payment) {
      throw new AppError("not_found", "Payment not found.");
    }

    return { payment: toPaymentDto(payment) };
  }

  return { list, get };
}

export type PaymentsReadService = ReturnType<typeof createPaymentsReadService>;

export function createPaymentEventsReadService({ db }: PaymentsReadServiceOptions) {
  async function loadPayment(target: PaymentTarget): Promise<Payment> {
    const payment = await findPaymentById(db, target);

    if (!payment) {
      throw new AppError("not_found", "Payment not found.");
    }

    return payment;
  }

  async function events(
    context: AuthContext | null,
    paymentId: string,
    query: PaginationQuery,
  ): Promise<PaymentEventListResponse> {
    const { scope } = requireAccess(context, "events");

    const target: PaymentTarget = {
      ...scope,
      payment_id: parsePaymentId(paymentId, "Invalid payment identifier."),
    };

    const input = parsePagination(query);

    const cursor = input.cursor === undefined ? undefined : parseEventCursor(input.cursor);

    await loadPayment(target);

    const page = await listPaymentEvents(db, {
      ...target,
      limit: Number(input.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_event_id: cursor }),
    });

    return {
      items: page.items.map(toPaymentEventDto),
      nextCursor: page.next_cursor?.toString() ?? null,
    };
  }

  return { events };
}

export type PaymentEventsReadService = ReturnType<typeof createPaymentEventsReadService>;

export function createPaymentStreamReadService({ db }: PaymentsReadServiceOptions) {
  const { get } = createPaymentsReadService({ db });

  async function getSnapshot(
    context: AuthContext | null,
    paymentId: string,
    signal: AbortSignal,
  ): Promise<PaymentResponse> {
    signal.throwIfAborted();

    const { principal } = requireMerchantActor(context);

    if (principal.kind === "session") {
      const session = await findActiveUserSessionById(db, principal.user.id, principal.session.id);

      signal.throwIfAborted();

      if (!session) {
        throw new AppError("unauthorized", "Authentication failed.");
      }
    }

    const snapshot = await get(context, paymentId);

    signal.throwIfAborted();

    return snapshot;
  }

  return { getSnapshot };
}

export type PaymentStreamReadService = ReturnType<typeof createPaymentStreamReadService>;
