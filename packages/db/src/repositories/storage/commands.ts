import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { type AuditAction, appendAuditLog } from "../audit-logs/index.js";
import { lockMerchantById } from "../merchants/index.js";
import { merchantMayOperate } from "../shared/validation.js";
import { storageFileColumns } from "./columns.js";
import { StorageFileError } from "./errors.js";
import type {
  CompleteStorageFileInput,
  CreateStorageFileInput,
  DeleteStorageFileInput,
  FailStorageFileInput,
  StorageFile,
  StorageFileScope,
  StorageFileTarget,
} from "./types.js";
import {
  normalizeCompleteStorageFileInput,
  normalizeCreateStorageFileInput,
  normalizeStorageFileMutationInput,
} from "./validation.js";

async function auditStorageFile(
  trx: Transaction<Database>,
  file: StorageFile,
  action: Extract<AuditAction, `storage_file.${string}`>,
  input: Pick<CreateStorageFileInput, "actor" | "request_id">,
): Promise<void> {
  await appendAuditLog(trx, {
    merchant_id: file.merchant_id,
    actor: input.actor,
    action,
    target: { kind: "storage_file", id: file.id },
    metadata: {
      ...(input.request_id === undefined
        ? {}
        : { request_id: input.request_id }),
    },
  });
}

async function lockMerchant(
  trx: Transaction<Database>,
  scope: StorageFileScope,
  requireEligible: boolean,
): Promise<void> {
  const merchant = await lockMerchantById(trx, scope.merchant_id);

  if (!merchant) {
    throw new StorageFileError("merchant_not_found");
  }

  if (requireEligible && !merchantMayOperate(merchant)) {
    throw new StorageFileError("merchant_not_eligible");
  }
}

async function lockStorageFile(
  trx: Transaction<Database>,
  target: StorageFileTarget,
): Promise<{ file: StorageFile; etag: string | null }> {
  const row = await trx
    .selectFrom("storage_files")
    .select(storageFileColumns)
    .select("etag")
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.file_id)
    .forUpdate()
    .executeTakeFirst();

  if (!row) {
    throw new StorageFileError("storage_file_not_found");
  }

  const { etag, ...file } = row;

  return { file, etag };
}

export async function createStorageFile(
  trx: Transaction<Database>,
  input: CreateStorageFileInput,
): Promise<StorageFile> {
  const normalized = normalizeCreateStorageFileInput(input);

  await lockMerchant(trx, normalized, true);

  const file = await trx
    .insertInto("storage_files")
    .values({
      id: normalized.id,
      merchant_id: normalized.merchant_id,
      created_by_user_id: normalized.created_by_user_id,
      purpose: normalized.purpose,
      object_key: normalized.object_key,
      filename: normalized.filename,
      content_type: normalized.content_type,
      size_bytes: normalized.size_bytes,
      status: "pending",
      etag: null,
    })
    .returning(storageFileColumns)
    .executeTakeFirstOrThrow();

  await auditStorageFile(trx, file, "storage_file.created", normalized);

  return file;
}

export async function completeStorageFile(
  trx: Transaction<Database>,
  input: CompleteStorageFileInput,
): Promise<StorageFile> {
  const normalized = normalizeCompleteStorageFileInput(input);

  await lockMerchant(trx, normalized, true);

  const { file: current, etag } = await lockStorageFile(trx, normalized);

  if (current.status === "ready" && etag === normalized.etag) {
    return current;
  }

  if (current.status !== "pending") {
    throw new StorageFileError("storage_file_not_pending");
  }

  const file = await trx
    .updateTable("storage_files")
    .set({
      status: "ready",
      etag: normalized.etag,
    })
    .where("merchant_id", "=", normalized.merchant_id)
    .where("id", "=", normalized.file_id)
    .where("status", "=", "pending")
    .returning(storageFileColumns)
    .executeTakeFirstOrThrow();

  await auditStorageFile(trx, file, "storage_file.ready", normalized);

  return file;
}

export async function failStorageFile(
  trx: Transaction<Database>,
  input: FailStorageFileInput,
): Promise<StorageFile> {
  const normalized = normalizeStorageFileMutationInput(input);

  await lockMerchant(trx, normalized, false);

  const { file: current } = await lockStorageFile(trx, normalized);

  if (current.status === "failed") {
    return current;
  }

  if (current.status !== "pending") {
    throw new StorageFileError("storage_file_not_pending");
  }

  const file = await trx
    .updateTable("storage_files")
    .set({
      status: "failed",
      etag: null,
    })
    .where("merchant_id", "=", normalized.merchant_id)
    .where("id", "=", normalized.file_id)
    .where("status", "=", "pending")
    .returning(storageFileColumns)
    .executeTakeFirstOrThrow();

  await auditStorageFile(trx, file, "storage_file.failed", normalized);

  return file;
}

export async function deleteStorageFile(
  trx: Transaction<Database>,
  input: DeleteStorageFileInput,
): Promise<StorageFile> {
  const normalized = normalizeStorageFileMutationInput(input);

  await lockMerchant(trx, normalized, false);
  await lockStorageFile(trx, normalized);

  const file = await trx
    .deleteFrom("storage_files")
    .where("merchant_id", "=", normalized.merchant_id)
    .where("id", "=", normalized.file_id)
    .returning(storageFileColumns)
    .executeTakeFirstOrThrow();

  await auditStorageFile(trx, file, "storage_file.deleted", normalized);

  return file;
}