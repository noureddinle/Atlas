import {
  type BankVerificationListResponse,
  type BankVerificationResponse,
  type PaginationQuery,
  PaginationQuerySchema,
  UuidSchema,
} from "@software/contract";
import {
  type DatabaseClient,
  findBankAccountById,
  findMerchantBankVerificationById,
  listMerchantBankVerifications,
  type MerchantBankVerificationScope,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { requireActor } from "./access.js";
import { toBankVerificationDto } from "./mappers.js";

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
  bankAccountId: string,
): MerchantBankVerificationScope {
  const actor = requireActor(context);

  return {
    merchant_id: actor.merchantId,
    mode: actor.mode,
    bank_account_id: parseIdentifier(bankAccountId, "Invalid bank account identifier."),
  };
}

export function createVerificationsReadService({ db }: VerificationsReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    bankAccountId: string,
    query: PaginationQuery,
  ): Promise<BankVerificationListResponse> {
    const scope = readScope(context, bankAccountId);
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid pagination parameters.");
    }

    if (!(await findBankAccountById(db, scope))) {
      throw new AppError("not_found", "Bank account not found.");
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : parseIdentifier(parsed.data.cursor, "Invalid bank verification cursor.");

    if (
      cursor !== undefined &&
      !(await findMerchantBankVerificationById(db, {
        ...scope,
        verification_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid bank verification cursor.");
    }

    const page = await listMerchantBankVerifications(db, {
      ...scope,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_verification_id: cursor }),
    });

    return {
      items: page.items.map((verification) =>
        toBankVerificationDto(verification, verification.payment_provider_code),
      ),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    bankAccountId: string,
    verificationId: string,
  ): Promise<BankVerificationResponse> {
    const scope = readScope(context, bankAccountId);

    const verification = await findMerchantBankVerificationById(db, {
      ...scope,
      verification_id: parseIdentifier(verificationId, "Invalid bank verification identifier."),
    });

    if (!verification) {
      throw new AppError("not_found", "Bank verification not found.");
    }

    return {
      verification: toBankVerificationDto(verification, verification.payment_provider_code),
    };
  }

  return { list, get };
}

export type VerificationsReadService = ReturnType<typeof createVerificationsReadService>;
