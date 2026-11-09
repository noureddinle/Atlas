import {
  auditLogsContract,
  type MerchantAuditLogListResponse,
  MerchantParamsSchema,
  type PaginationQuery,
  PaginationQuerySchema,
  SequenceIdSchema,
} from "@software/contract";
import {
  type DatabaseClient,
  findMerchantAuditLogById,
  listMerchantAuditLogs,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { toMerchantAuditLogDto } from "./mappers.js";

const MAX_AUDIT_ID = 9223372036854775807n;

export interface AuditLogsServiceOptions {
  db: DatabaseClient;
}

function requireMerchantId(
  context: AuthContext | null,
): string {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  const { principal, merchant } = context;

  if (
    principal.kind !== "session" ||
    !merchant ||
    !auditLogsContract.list.config.access.roles.some(
      (role) => role === merchant.role,
    )
  ) {
    throw new AppError(
      "forbidden",
      "An owner or admin session is required to view audit logs.",
    );
  }

  const parsed = MerchantParamsSchema.safeParse({
    merchantId: merchant.merchantId,
  });

  if (!parsed.success) {
    throw new AppError(
      "forbidden",
      "Merchant access is required.",
    );
  }

  return parsed.data.merchantId.toLowerCase();
}

function parseCursor(
  value: string | undefined,
): bigint | undefined {
  if (value === undefined) {
    return undefined;
  }

  const parsed = SequenceIdSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid audit log cursor.",
    );
  }

  const cursor = BigInt(parsed.data);

  if (cursor > MAX_AUDIT_ID) {
    throw new AppError(
      "validation_error",
      "Invalid audit log cursor.",
    );
  }

  return cursor;
}

export function createAuditLogsService({
  db,
}: AuditLogsServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<MerchantAuditLogListResponse> {
    const merchantId = requireMerchantId(context);
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid pagination parameters.",
      );
    }

    const cursor = parseCursor(parsed.data.cursor);

    if (
      cursor !== undefined &&
      !(await findMerchantAuditLogById(
        db,
        merchantId,
        cursor,
      ))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid audit log cursor.",
      );
    }

    const page = await listMerchantAuditLogs(db, {
      merchant_id: merchantId,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined
        ? {}
        : { after_audit_id: cursor }),
    });

    return {
      items: page.items.map(toMerchantAuditLogDto),
      nextCursor: page.next_cursor?.toString() ?? null,
    };
  }

  return { list };
}

export type AuditLogsService = ReturnType<
  typeof createAuditLogsService
>;