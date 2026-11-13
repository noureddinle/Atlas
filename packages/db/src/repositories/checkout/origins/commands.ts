import { sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { type AuditAction, appendAuditLog, serializeAuditActor } from "../../audit-logs/index.js";
import { lockMerchantById } from "../../merchants/index.js";
import { merchantMayOperate } from "../../shared/validation.js";
import { checkoutOriginColumns } from "./columns.js";
import { CheckoutOriginError } from "./errors.js";
import type {
  ChangeCheckoutOriginStatusInput,
  CheckoutOrigin,
  CreateCheckoutOriginInput,
} from "./types.js";
import {
  normalizeCheckoutOrigin,
  normalizeCheckoutOriginScope,
  normalizeCheckoutOriginUuid,
} from "./validation.js";

function auditContext(input: Pick<CreateCheckoutOriginInput, "actor" | "request_id">) {
  serializeAuditActor(input.actor);

  const requestId =
    input.request_id === undefined ? undefined : normalizeCheckoutOriginUuid(input.request_id);

  return {
    actor: input.actor,
    metadata: {
      ...(requestId === undefined ? {} : { request_id: requestId }),
    },
  };
}

async function auditOrigin(
  trx: Transaction<Database>,
  origin: CheckoutOrigin,
  action: Extract<AuditAction, `checkout_origin.${string}`>,
  context: ReturnType<typeof auditContext>,
): Promise<void> {
  await appendAuditLog(trx, {
    merchant_id: origin.merchant_id,
    actor: context.actor,
    action,
    target: { kind: "checkout_origin", id: origin.id },
    metadata: { ...context.metadata, mode: origin.mode },
  });
}

// The caller owns the transaction. Lock merchant before checkout origin.
export async function createCheckoutOrigin(
  trx: Transaction<Database>,
  input: CreateCheckoutOriginInput,
): Promise<CheckoutOrigin> {
  const scope = normalizeCheckoutOriginScope(input);
  const origin = normalizeCheckoutOrigin(input.origin, scope.mode);
  const context = auditContext(input);

  const merchant = await lockMerchantById(trx, scope.merchant_id);

  if (!merchant) {
    throw new CheckoutOriginError("merchant_not_found");
  }

  if (!merchantMayOperate(merchant, scope.mode)) {
    throw new CheckoutOriginError("merchant_not_eligible");
  }

  const created = await trx
    .insertInto("checkout_origins")
    .values({
      merchant_id: scope.merchant_id,
      mode: scope.mode,
      origin,
      active: true,
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .onConflict((conflict) => conflict.columns(["merchant_id", "mode", "origin"]).doNothing())
    .returning(checkoutOriginColumns)
    .executeTakeFirst();

  if (!created) {
    throw new CheckoutOriginError("origin_conflict");
  }

  await auditOrigin(trx, created, "checkout_origin.created", context);

  return created;
}

export async function changeCheckoutOriginStatus(
  trx: Transaction<Database>,
  input: ChangeCheckoutOriginStatusInput,
): Promise<CheckoutOrigin> {
  const active = input.active;

  if (typeof active !== "boolean") {
    throw new RangeError("Checkout origin active status must be a boolean");
  }

  const scope = normalizeCheckoutOriginScope(input);
  const originId = normalizeCheckoutOriginUuid(input.checkout_origin_id);
  const context = auditContext(input);

  const merchant = await lockMerchantById(trx, scope.merchant_id);

  if (!merchant) {
    throw new CheckoutOriginError("merchant_not_found");
  }

  if (active && !merchantMayOperate(merchant, scope.mode)) {
    throw new CheckoutOriginError("merchant_not_eligible");
  }

  const current = await trx
    .selectFrom("checkout_origins")
    .select(checkoutOriginColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("id", "=", originId)
    .forUpdate()
    .executeTakeFirst();

  if (!current) {
    throw new CheckoutOriginError("origin_not_found");
  }

  if (current.active === active) {
    return current;
  }

  const updated = await trx
    .updateTable("checkout_origins")
    .set({
      active,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("id", "=", current.id)
    .returning(checkoutOriginColumns)
    .executeTakeFirstOrThrow();

  await auditOrigin(
    trx,
    updated,
    active ? "checkout_origin.reactivated" : "checkout_origin.deactivated",
    context,
  );

  return updated;
}
