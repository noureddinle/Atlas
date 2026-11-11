import {
  type MerchantListResponse,
  type MerchantResponse,
  merchantsContract,
  type PaginationQuery,
  PaginationQuerySchema,
  UuidSchema,
} from "@software/contract";
import { type DatabaseClient, listUserMerchants } from "@software/db";
import { AppError } from "@software/shared";
import { requireMerchantAccess, requireVerifiedUser } from "../../middleware/index.js";
import { toMerchantDto } from "./mappers.js";
import { parseMerchantId } from "./validation.js";

export interface MerchantsReadServiceOptions {
  db: DatabaseClient;
}

export function createMerchantsReadService({ db }: MerchantsReadServiceOptions) {
  async function list(userId: string, query: PaginationQuery): Promise<MerchantListResponse> {
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid pagination parameters.");
    }

    const cursor =
      parsed.data.cursor === undefined ? undefined : UuidSchema.safeParse(parsed.data.cursor);

    if (cursor && !cursor.success) {
      throw new AppError("validation_error", "Invalid merchant cursor.");
    }

    await requireVerifiedUser(db, userId);

    const page = await listUserMerchants(db, {
      user_id: userId,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor?.success ? { after_merchant_id: cursor.data } : {}),
    });

    return {
      items: page.items.map((merchant) => ({
        merchant: toMerchantDto(merchant),
        role: merchant.membership_role,
      })),
      nextCursor: page.next_cursor,
    };
  }

  async function get(userId: string, merchantId: string): Promise<MerchantResponse> {
    const merchant = await requireMerchantAccess(
      db,
      userId,
      parseMerchantId(merchantId),
      merchantsContract.get.config.access.roles,
    );

    return { merchant: toMerchantDto(merchant) };
  }

  return { list, get };
}

export type MerchantsReadService = ReturnType<typeof createMerchantsReadService>;
