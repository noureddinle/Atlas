import {
  type PaginationQuery,
  PaginationQuerySchema,
  type PaymentLinkListResponse,
  type PaymentLinkResponse,
  type PublicPaymentLinkResponse,
} from "@software/contract";
import {
  type DatabaseClient,
  findPaymentLinkById,
  findPublicPaymentLinkBySlug,
  listMerchantPaymentLinks,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { requireAccess } from "./access.js";
import { type PaymentLinkDtoMapper, toPublicPaymentLinkDto } from "./mappers.js";
import { loadPaymentLink } from "./resources.js";
import { parseLinkId, parseSlug } from "./validation.js";

export interface PaymentLinksReadServiceOptions {
  db: DatabaseClient;
  toDto: PaymentLinkDtoMapper;
}

export function createPaymentLinksReadService({ db, toDto }: PaymentLinksReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<PaymentLinkListResponse> {
    const { scope } = requireAccess(context, "list");
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid pagination parameters.");
    }

    const cursor = parsed.data.cursor === undefined ? undefined : parseLinkId(parsed.data.cursor);

    if (
      cursor !== undefined &&
      !(await findPaymentLinkById(db, {
        ...scope,
        payment_link_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid payment link cursor.");
    }

    const page = await listMerchantPaymentLinks(db, {
      ...scope,
      include_inactive: true,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_payment_link_id: cursor }),
    });

    return {
      items: page.items.map(toDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    paymentLinkId: string,
  ): Promise<PaymentLinkResponse> {
    const { scope } = requireAccess(context, "get");

    const link = await loadPaymentLink(db, {
      ...scope,
      payment_link_id: parseLinkId(paymentLinkId),
    });

    return { paymentLink: toDto(link) };
  }

  async function publicGet(slug: string): Promise<PublicPaymentLinkResponse> {
    const link = await findPublicPaymentLinkBySlug(db, parseSlug(slug));

    if (!link) {
      throw new AppError("not_found", "Payment link not found.");
    }

    return {
      paymentLink: toPublicPaymentLinkDto(link),
    };
  }

  return { list, get, publicGet };
}

export type PaymentLinksReadService = ReturnType<typeof createPaymentLinksReadService>;
