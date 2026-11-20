import {
  type MerchantListResponse,
  type MerchantResponse,
  type MerchantTaxSettingsResponse,
  merchantsContract,
  type PaginationQuery,
  PaginationQuerySchema,
  UuidSchema,
} from "@atlas/contract";

import { type DatabaseClient, findMerchantTaxSettings, listUserMerchants } from "@atlas/db";

import { AppError } from "@atlas/shared";

import { type AuthContext, requireVerifiedUser } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  requireMerchantAccess,
  requireMerchantActor,
} from "./access/index.js";

import { toMerchantDto, toMerchantTaxSettingsDto } from "./mappers.js";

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

  async function getTaxSettings(context: AuthContext | null): Promise<MerchantTaxSettingsResponse> {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(db, access, merchantsContract.getTaxSettings.config.access);

    const settings = await findMerchantTaxSettings(db, access.scope);

    return {
      taxSettings: toMerchantTaxSettingsDto(
        settings ?? {
          ...access.scope,
          default_tax_rate_id: null,
        },
      ),
    };
  }

  return { list, get, getTaxSettings };
}

export type MerchantsReadService = ReturnType<typeof createMerchantsReadService>;
