import {
  type PaginationQuery,
  PaginationQuerySchema,
  type RecipientVerificationListResponse,
  type RecipientVerificationResponse,
  UuidSchema,
} from "@atlas/contract";
import {
  type DatabaseClient,
  findMerchantRecipientVerificationById,
  findRecipientById,
  listMerchantRecipientVerifications,
  type MerchantRecipientVerificationScope,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { requireActor } from "./access.js";
import { toRecipientVerificationDto } from "./mappers.js";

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
  recipientId: string,
): MerchantRecipientVerificationScope {
  const actor = requireActor(context);

  return {
    merchant_id: actor.merchantId,
    recipient_id: parseIdentifier(recipientId, "Invalid recipient identifier."),
  };
}

export function createVerificationsReadService({ db }: VerificationsReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    recipientId: string,
    query: PaginationQuery,
  ): Promise<RecipientVerificationListResponse> {
    const scope = readScope(context, recipientId);
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid pagination parameters.");
    }

    if (
      !(await findRecipientById(db, {
        merchant_id: scope.merchant_id,
        recipient_id: scope.recipient_id,
      }))
    ) {
      throw new AppError("not_found", "Recipient not found.");
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : parseIdentifier(parsed.data.cursor, "Invalid bank verification cursor.");

    if (
      cursor !== undefined &&
      !(await findMerchantRecipientVerificationById(db, {
        ...scope,
        verification_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid bank verification cursor.");
    }

    const page = await listMerchantRecipientVerifications(db, {
      ...scope,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_verification_id: cursor }),
    });

    return {
      items: page.items.map((verification) =>
        toRecipientVerificationDto(verification, verification.payment_provider_code),
      ),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    recipientId: string,
    verificationId: string,
  ): Promise<RecipientVerificationResponse> {
    const scope = readScope(context, recipientId);

    const verification = await findMerchantRecipientVerificationById(db, {
      ...scope,
      verification_id: parseIdentifier(verificationId, "Invalid bank verification identifier."),
    });

    if (!verification) {
      throw new AppError("not_found", "Bank verification not found.");
    }

    return {
      verification: toRecipientVerificationDto(verification, verification.payment_provider_code),
    };
  }

  return { list, get };
}

export type VerificationsReadService = ReturnType<typeof createVerificationsReadService>;
