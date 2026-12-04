import {
  auditLogsContract,
  type MerchantAuditLogListResponse,
  type PaginationQuery,
  PaginationQuerySchema,
  SequenceIdSchema,
} from "@atlas/contract";
import { type DatabaseClient, findMerchantAuditLogById, listMerchantAuditLogs } from "@atlas/db";
import { AppError, MAX_INT64 } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { requireMerchantSessionPolicy } from "../merchants/access/index.js";
import { toMerchantAuditLogDto } from "./mappers.js";

export interface AuditLogsReadServiceOptions {
  db: DatabaseClient;
}

function requireMerchantId(context: AuthContext | null): string {
  return requireMerchantSessionPolicy(
    context,
    auditLogsContract.list.config.access,
    "An owner or admin session is required to view audit logs.",
  ).scope.merchant_id;
}

function parseCursor(value: string | undefined): bigint | undefined {
  if (value === undefined) {
    return undefined;
  }

  const parsed = SequenceIdSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid audit log cursor.");
  }

  const cursor = BigInt(parsed.data);

  if (cursor > MAX_INT64) {
    throw new AppError("validation_error", "Invalid audit log cursor.");
  }

  return cursor;
}

export function createAuditLogsReadService({ db }: AuditLogsReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<MerchantAuditLogListResponse> {
    const merchantId = requireMerchantId(context);
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid pagination parameters.");
    }

    const cursor = parseCursor(parsed.data.cursor);

    if (cursor !== undefined && !(await findMerchantAuditLogById(db, merchantId, cursor))) {
      throw new AppError("validation_error", "Invalid audit log cursor.");
    }

    const page = await listMerchantAuditLogs(db, {
      merchant_id: merchantId,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_audit_id: cursor }),
    });

    return {
      items: page.items.map(toMerchantAuditLogDto),
      nextCursor: page.next_cursor?.toString() ?? null,
    };
  }

  return { list };
}

export type AuditLogsReadService = ReturnType<typeof createAuditLogsReadService>;
