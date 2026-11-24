import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { storageFileColumns, storageFilePrivateColumns } from "./columns.js";
import type {
  ListStorageFilesInput,
  StorageFile,
  StorageFilePage,
  StorageFilePrivate,
  StorageFileScope,
  StorageFileTarget,
} from "./types.js";
import {
  normalizeStorageFileListInput,
  normalizeStorageFileTarget,
} from "./validation.js";

function scopedStorageFiles(db: Kysely<Database>, scope: StorageFileScope) {
  return db
    .selectFrom("storage_files")
    .where("storage_files.merchant_id", "=", scope.merchant_id);
}

export async function findStorageFileById(
  db: Kysely<Database>,
  input: StorageFileTarget,
): Promise<StorageFile | undefined> {
  const target = normalizeStorageFileTarget(input);

  return scopedStorageFiles(db, target)
    .select(storageFileColumns)
    .where("storage_files.id", "=", target.file_id)
    .executeTakeFirst();
}

export async function findStorageFilePrivateById(
  db: Kysely<Database>,
  input: StorageFileTarget,
): Promise<StorageFilePrivate | undefined> {
  const target = normalizeStorageFileTarget(input);

  return scopedStorageFiles(db, target)
    .select(storageFilePrivateColumns)
    .where("storage_files.id", "=", target.file_id)
    .executeTakeFirst();
}

export async function listStorageFiles(
  db: Kysely<Database>,
  input: ListStorageFilesInput,
): Promise<StorageFilePage> {
  const scope = normalizeStorageFileListInput(input);

  let query = scopedStorageFiles(db, scope).select(storageFileColumns);

  if (scope.created_by_user_id !== undefined) {
    query = query.where(
      "storage_files.created_by_user_id",
      "=",
      scope.created_by_user_id,
    );
  }

  if (scope.purpose !== undefined) {
    query = query.where("storage_files.purpose", "=", scope.purpose);
  }

  if (scope.status !== undefined) {
    query = query.where("storage_files.status", "=", scope.status);
  }

  const visibleToUserId = scope.visible_to_user_id;

  if (visibleToUserId !== undefined) {
    query = query.where((eb) =>
      eb.or([
        eb("storage_files.purpose", "!=", "voice"),
        eb("storage_files.created_by_user_id", "=", visibleToUserId),
      ]),
    );
  }

  if (scope.after_file_id !== undefined) {
    const cursor = query
      .clearSelect()
      .select(["storage_files.created_at", "storage_files.id"])
      .where("storage_files.id", "=", scope.after_file_id);

    query = query.where(
      sql<boolean>`(storage_files.created_at, storage_files.id) < (${cursor})`,
    );
  }

  const rows = await query
    .orderBy("storage_files.created_at", "desc")
    .orderBy("storage_files.id", "desc")
    .limit(scope.limit + 1)
    .execute();

  const items = rows.slice(0, scope.limit);

  return {
    items,
    next_cursor: rows.length > scope.limit ? (items.at(-1)?.id ?? null) : null,
  };
}