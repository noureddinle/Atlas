import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import type { AuditAction } from "../audit-logs/types.js";
import { serializeAuditActor } from "../audit-logs/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { merchantMayOperate } from "../shared/validation.js";
import { merchantCheckoutOriginColumns } from "./columns.js";
import { MerchantCheckoutOriginError } from "./errors.js";
import type {
  ChangeMerchantCheckoutOriginStatusInput,
  CreateMerchantCheckoutOriginInput,
  MerchantCheckoutOrigin,
} from "./types.js";
import {
  normalizeMerchantCheckoutOrigin,
  normalizeMerchantCheckoutOriginScope,
  normalizeMerchantCheckoutOriginUuid,
} from "./validation.js";

function auditContext(
  input: Pick<CreateMerchantCheckoutOriginInput, "actor" | "request_id">,
) {
  serializeAuditActor(input.actor);

  const requestId =
    input.request_id === undefined
      ? undefined
      : normalizeMerchantCheckoutOriginUuid(input.request_id);

  return {
    actor: input.actor,
    metadata: {
      ...(requestId === undefined ? {} : { request_id: requestId }),
    },
  };
}

async function auditOrigin(
  trx: Transaction<Database>,
  origin: MerchantCheckoutOrigin,
  action: Extract<AuditAction, `merchant_checkout_origin.${string}`>,
  context: ReturnType<typeof auditContext>,
): Promise<void> {
  await appendAuditLog(trx, {
    merchant_id: origin.merchant_id,
    actor: context.actor,
    action,
    target: { kind: "merchant_checkout_origin", id: origin.id },
    metadata: { ...context.metadata, mode: origin.mode },
  });
}

// The caller owns the transaction. Lock merchant before checkout origin.
export async function createMerchantCheckoutOrigin(
  trx: Transaction<Database>,
  input: CreateMerchantCheckoutOriginInput,
): Promise<MerchantCheckoutOrigin> {
  const scope = normalizeMerchantCheckoutOriginScope(input);
  const origin = normalizeMerchantCheckoutOrigin(input.origin, scope.mode);
  const context = auditContext(input);

  const merchant = await lockMerchantById(trx, scope.merchant_id);

  if (!merchant) {
    throw new MerchantCheckoutOriginError("merchant_not_found");
  }

  if (!merchantMayOperate(merchant, scope.mode)) {
    throw new MerchantCheckoutOriginError("merchant_not_eligible");
  }

  const created = await trx
    .insertInto("merchant_checkout_origins")
    .values({
      merchant_id: scope.merchant_id,
      mode: scope.mode,
      origin,
      active: true,
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .onConflict((conflict) =>
      conflict.columns(["merchant_id", "mode", "origin"]).doNothing(),
    )
    .returning(merchantCheckoutOriginColumns)
    .executeTakeFirst();

  if (!created) {
    throw new MerchantCheckoutOriginError("origin_conflict");
  }

  await auditOrigin(trx, created, "merchant_checkout_origin.created", context);

  return created;
}

export async function changeMerchantCheckoutOriginStatus(
  trx: Transaction<Database>,
  input: ChangeMerchantCheckoutOriginStatusInput,
): Promise<MerchantCheckoutOrigin> {
  const active = input.active;

  if (typeof active !== "boolean") {
    throw new RangeError("Checkout origin active status must be a boolean");
  }

  const scope = normalizeMerchantCheckoutOriginScope(input);
  const originId = normalizeMerchantCheckoutOriginUuid(input.checkout_origin_id);
  const context = auditContext(input);

  const merchant = await lockMerchantById(trx, scope.merchant_id);

  if (!merchant) {
    throw new MerchantCheckoutOriginError("merchant_not_found");
  }

  if (active && !merchantMayOperate(merchant, scope.mode)) {
    throw new MerchantCheckoutOriginError("merchant_not_eligible");
  }

  const current = await trx
    .selectFrom("merchant_checkout_origins")
    .select(merchantCheckoutOriginColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("id", "=", originId)
    .forUpdate()
    .executeTakeFirst();

  if (!current) {
    throw new MerchantCheckoutOriginError("origin_not_found");
  }

  if (current.active === active) {
    return current;
  }

  const updated = await trx
    .updateTable("merchant_checkout_origins")
    .set({
      active,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("id", "=", current.id)
    .returning(merchantCheckoutOriginColumns)
    .executeTakeFirstOrThrow();

  await auditOrigin(
    trx,
    updated,
    active
      ? "merchant_checkout_origin.reactivated"
      : "merchant_checkout_origin.deactivated",
    context,
  );

  return updated;
}