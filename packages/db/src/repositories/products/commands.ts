import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import {
  type AuditAction,
  appendAuditLog,
  serializeAuditActor,
} from "../audit-logs/index.js";
import { lockMerchantById } from "../merchants/index.js";
import { merchantMayOperate } from "../shared/validation.js";
import { productColumns } from "./columns.js";
import { ProductError } from "./errors.js";
import type {
  ChangeProductStatusInput,
  CreateProductInput,
  Product,
  ProductScope,
  ProductTarget,
  UpdateProductInput,
} from "./types.js";
import {
  normalizeProductName,
  normalizeProductScope,
  normalizeProductUuid,
  normalizeProductWriteFields,
} from "./validation.js";

function auditContext(
  input: Pick<CreateProductInput, "actor" | "request_id">,
) {
  serializeAuditActor(input.actor);

  return {
    actor: input.actor,
    metadata: {
      ...(input.request_id === undefined
        ? {}
        : { request_id: normalizeProductUuid(input.request_id) }),
    },
  };
}

async function auditProduct(
  trx: Transaction<Database>,
  product: Product,
  action: Extract<AuditAction, `product.${string}`>,
  context: ReturnType<typeof auditContext>,
): Promise<void> {
  await appendAuditLog(trx, {
    merchant_id: product.merchant_id,
    actor: context.actor,
    action,
    target: { kind: "product", id: product.id },
    metadata: { ...context.metadata, mode: product.mode },
  });
}

async function lockMerchant(
  trx: Transaction<Database>,
  scope: ProductScope,
  requireEligible: boolean,
): Promise<void> {
  const merchant = await lockMerchantById(trx, scope.merchant_id);

  if (!merchant) {
    throw new ProductError("merchant_not_found");
  }

  if (requireEligible && !merchantMayOperate(merchant, scope.mode)) {
    throw new ProductError("merchant_not_eligible");
  }
}

async function lockProduct(
  trx: Transaction<Database>,
  input: ProductTarget,
): Promise<Product> {
  const product = await trx
    .selectFrom("products")
    .select(productColumns)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .where("id", "=", input.product_id)
    .forUpdate()
    .executeTakeFirst();

  if (!product) {
    throw new ProductError("product_not_found");
  }

  return product;
}

// The caller owns the transaction. Always lock merchant before product.
export async function createProduct(
  trx: Transaction<Database>,
  input: CreateProductInput,
): Promise<Product> {
  const scope = normalizeProductScope(input);
  const fields = normalizeProductWriteFields(input);
  const name = normalizeProductName(input.name);
  const context = auditContext(input);

  await lockMerchant(trx, scope, true);

  const product = await trx
    .insertInto("products")
    .values({
      ...scope,
      name,
      description: fields.description ?? null,
      image_url: fields.image_url ?? null,
      active: true,
      metadata: fields.metadata ?? {},
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .returning(productColumns)
    .executeTakeFirstOrThrow();

  await auditProduct(trx, product, "product.created", context);

  return product;
}

export async function updateProduct(
  trx: Transaction<Database>,
  input: UpdateProductInput,
): Promise<Product> {
  const scope = normalizeProductScope(input);
  const productId = normalizeProductUuid(input.product_id);
  const fields = normalizeProductWriteFields(input);
  const context = auditContext(input);

  if (Object.keys(fields).length === 0) {
    throw new RangeError("Product update requires at least one field");
  }

  await lockMerchant(trx, scope, true);
  await lockProduct(trx, { ...scope, product_id: productId });

  const product = await trx
    .updateTable("products")
    .set({
      ...fields,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("id", "=", productId)
    .returning(productColumns)
    .executeTakeFirstOrThrow();

  await auditProduct(trx, product, "product.updated", context);

  return product;
}

export async function changeProductStatus(
  trx: Transaction<Database>,
  input: ChangeProductStatusInput,
): Promise<Product> {
  if (typeof input.active !== "boolean") {
    throw new RangeError("Product active status must be a boolean");
  }

  const scope = normalizeProductScope(input);
  const productId = normalizeProductUuid(input.product_id);
  const context = auditContext(input);

  // Archiving remains available when the merchant is no longer eligible.
  await lockMerchant(trx, scope, input.active);

  const current = await lockProduct(trx, {
    ...scope,
    product_id: productId,
  });

  if (current.active === input.active) {
    return current;
  }

  const product = await trx
    .updateTable("products")
    .set({
      active: input.active,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("id", "=", productId)
    .returning(productColumns)
    .executeTakeFirstOrThrow();

  await auditProduct(
    trx,
    product,
    input.active ? "product.reactivated" : "product.deactivated",
    context,
  );

  return product;
}