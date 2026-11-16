import type {
  InvoiceBalanceResponse,
  InvoiceDetailsResponse,
  InvoiceItemListResponse,
  InvoiceListResponse,
  InvoicePaymentListResponse,
  InvoiceStreamSnapshot,
  ListInvoicePaymentsQuery,
  ListInvoicesQuery,
} from "@software/contract";
import {
  InvoiceStreamSnapshotSchema,
  invoicesContract,
  ListInvoicePaymentsQuerySchema,
  ListInvoicesQuerySchema,
} from "@software/contract";
import type { DatabaseClient, InvoiceScope, InvoiceTarget } from "@software/db";
import {
  findActiveUserSessionById,
  findInvoiceById,
  findInvoicePrivateById,
  getInvoiceBalance,
  listInvoiceItems,
  listInvoicePayments,
  listInvoices,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeMerchantRead, requireMerchantActor } from "../../middleware/index.js";
import type { InvoiceEncryption } from "./encryption.js";
import {
  toInvoiceBalanceDto,
  toInvoiceDetailsDto,
  toInvoiceDto,
  toInvoiceItemDto,
  toInvoicePaymentDto,
} from "./mappers.js";
import { parseInvoiceId } from "./validation.js";

export interface InvoicesReadServiceOptions {
  db: DatabaseClient;
  encryption: Pick<InvoiceEncryption, "decryptDetails">;
}

export function createInvoicesReadService({ db, encryption }: InvoicesReadServiceOptions) {
  async function authorizeRead(
    context: AuthContext | null,
    operation: "list" | "get" | "items" | "balance" | "payments",
  ): Promise<InvoiceScope> {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(db, access, invoicesContract[operation].config.access);

    return access.scope;
  }

  async function requireInvoice(target: InvoiceTarget): Promise<void> {
    if (!(await findInvoiceById(db, target))) {
      throw new AppError("not_found", "Invoice not found.");
    }
  }

  async function list(
    context: AuthContext | null,
    query: ListInvoicesQuery,
  ): Promise<InvoiceListResponse> {
    const scope = await authorizeRead(context, "list");
    const parsed = ListInvoicesQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid invoice filters.");
    }

    const input = parsed.data;
    const cursor = input.cursor?.toLowerCase();

    if (
      cursor !== undefined &&
      !(await findInvoiceById(db, {
        ...scope,
        invoice_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid invoice cursor.");
    }

    const page = await listInvoices(db, {
      ...scope,
      limit: Number(input.limit ?? "50"),
      ...(input.customerId === undefined ? {} : { customer_id: input.customerId.toLowerCase() }),
      ...(input.subscriptionId === undefined
        ? {}
        : { subscription_id: input.subscriptionId.toLowerCase() }),
      ...(input.status === undefined ? {} : { status: input.status }),
      ...(cursor === undefined ? {} : { after_invoice_id: cursor }),
    });

    return {
      items: page.items.map(toInvoiceDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    invoiceId: string,
  ): Promise<InvoiceDetailsResponse> {
    const scope = await authorizeRead(context, "get");

    const invoice = await findInvoicePrivateById(db, {
      ...scope,
      invoice_id: parseInvoiceId(invoiceId),
    });

    if (!invoice) {
      throw new AppError("not_found", "Invoice not found.");
    }

    const billingDetails = await encryption.decryptDetails(invoice);

    return {
      invoice: toInvoiceDetailsDto(invoice, billingDetails),
    };
  }

  async function items(
    context: AuthContext | null,
    invoiceId: string,
  ): Promise<InvoiceItemListResponse> {
    const scope = await authorizeRead(context, "items");
    const target: InvoiceTarget = {
      ...scope,
      invoice_id: parseInvoiceId(invoiceId),
    };

    await requireInvoice(target);

    const lines = await listInvoiceItems(db, target);

    return {
      items: lines.map(toInvoiceItemDto),
    };
  }

  async function balance(
    context: AuthContext | null,
    invoiceId: string,
  ): Promise<InvoiceBalanceResponse> {
    const scope = await authorizeRead(context, "balance");

    const invoiceBalance = await getInvoiceBalance(db, {
      ...scope,
      invoice_id: parseInvoiceId(invoiceId),
    });

    if (!invoiceBalance) {
      throw new AppError("not_found", "Invoice not found.");
    }

    return {
      balance: toInvoiceBalanceDto(invoiceBalance),
    };
  }

  async function payments(
    context: AuthContext | null,
    invoiceId: string,
    query: ListInvoicePaymentsQuery,
  ): Promise<InvoicePaymentListResponse> {
    const scope = await authorizeRead(context, "payments");
    const target: InvoiceTarget = {
      ...scope,
      invoice_id: parseInvoiceId(invoiceId),
    };
    const parsed = ListInvoicePaymentsQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid invoice payment pagination.");
    }

    await requireInvoice(target);

    const cursor = parsed.data.cursor?.toLowerCase();

    const page = await listInvoicePayments(db, {
      ...target,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_invoice_payment_id: cursor }),
    });

    return {
      items: page.items.map(toInvoicePaymentDto),
      nextCursor: page.next_cursor,
    };
  }

  return { list, get, items, balance, payments };
}

export type InvoicesReadService = ReturnType<typeof createInvoicesReadService>;

export function createInvoiceStreamReadService({ db }: Pick<InvoicesReadServiceOptions, "db">) {
  async function getSnapshot(
    context: AuthContext | null,
    invoiceId: string,
    signal: AbortSignal,
  ): Promise<InvoiceStreamSnapshot> {
    signal.throwIfAborted();

    const access = requireMerchantActor(context);
    const principal = access.principal;

    if (principal.kind !== "session") {
      throw new AppError("unauthorized", "Authentication failed.");
    }

    const target: InvoiceTarget = {
      ...access.scope,
      invoice_id: parseInvoiceId(invoiceId),
    };

    const snapshot = await db
      .transaction()
      .setIsolationLevel("repeatable read")
      .setAccessMode("read only")
      .execute(async (trx) => {
        signal.throwIfAborted();

        const session = await findActiveUserSessionById(
          trx,
          principal.user.id,
          principal.session.id,
        );

        signal.throwIfAborted();

        if (!session) {
          throw new AppError("unauthorized", "Authentication failed.");
        }

        await authorizeMerchantRead(trx, access, invoicesContract.stream.config.access);

        signal.throwIfAborted();

        const invoice = await findInvoiceById(trx, target);

        signal.throwIfAborted();

        if (!invoice) {
          throw new AppError("not_found", "Invoice not found.");
        }

        const balance = await getInvoiceBalance(trx, target);

        signal.throwIfAborted();

        if (!balance) {
          throw new AppError("not_found", "Invoice not found.");
        }

        return InvoiceStreamSnapshotSchema.parse({
          invoice: toInvoiceDto(invoice),
          balance: toInvoiceBalanceDto(balance),
        });
      });

    signal.throwIfAborted();

    return snapshot;
  }

  return { getSnapshot };
}

export type InvoiceStreamReadService = ReturnType<typeof createInvoiceStreamReadService>;
