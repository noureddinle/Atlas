import {
  type AccountVerificationListResponse,
  type AccountVerificationResponse,
  type PaginationQuery,
  PaginationQuerySchema,
  UuidSchema,
} from "@software/contract";
import {
  type DatabaseClient,
  findAccountById,
  findMerchantAccountVerificationById,
  listMerchantAccountVerifications,
  type MerchantAccountVerificationScope,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { requireActor } from "./access.js";
import { toAccountVerificationDto } from "./mappers.js";

export interface VerificationsReadServiceOptions {
  db: DatabaseClient;
}

function parseIdentifier(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", message);
  }

  return parsed.data.toLowerCase();
}

function readScope(
  context: AuthContext | null,
  accountId: string,
): MerchantAccountVerificationScope {
  const actor = requireActor(context);

  return {
    merchant_id: actor.merchantId,
    mode: actor.mode,
    account_id: parseIdentifier(accountId, "Invalid bank account identifier."),
  };
}

export function createVerificationsReadService({ db }: VerificationsReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    accountId: string,
    query: PaginationQuery,
  ): Promise<AccountVerificationListResponse> {
    const scope = readScope(context, accountId);
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid pagination parameters.");
    }

    if (!(await findAccountById(db, scope))) {
      throw new AppError("not_found", "Bank account not found.");
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : parseIdentifier(parsed.data.cursor, "Invalid bank verification cursor.");

    if (
      cursor !== undefined &&
      !(await findMerchantAccountVerificationById(db, {
        ...scope,
        verification_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid bank verification cursor.");
    }

    const page = await listMerchantAccountVerifications(db, {
      ...scope,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_verification_id: cursor }),
    });

    return {
      items: page.items.map((verification) =>
        toAccountVerificationDto(verification, verification.payment_provider_code),
      ),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    accountId: string,
    verificationId: string,
  ): Promise<AccountVerificationResponse> {
    const scope = readScope(context, accountId);

    const verification = await findMerchantAccountVerificationById(db, {
      ...scope,
      verification_id: parseIdentifier(verificationId, "Invalid bank verification identifier."),
    });

    if (!verification) {
      throw new AppError("not_found", "Bank verification not found.");
    }

    return {
      verification: toAccountVerificationDto(verification, verification.payment_provider_code),
    };
  }

  return { list, get };
}

export type VerificationsReadService = ReturnType<typeof createVerificationsReadService>;
