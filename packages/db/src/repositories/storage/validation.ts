import {
  StorageFileContentTypeSchema,
  StorageFileNameSchema,
  StorageFilePurposeSchema,
  StorageFileStatusSchema,
  UuidSchema,
} from "@atlas/contract";
import { serializeAuditActor } from "../audit-logs/index.js";
import { pageLimit } from "../shared/validation.js";
import type {
  CompleteStorageFileInput,
  CreateStorageFileInput,
  ListStorageFilesInput,
  StorageFileScope,
  StorageFileTarget,
} from "./types.js";

export function normalizeStorageFileUuid(value: string): string {
  if (!UuidSchema.safeParse(value).success || value !== value.trim()) {
    throw new RangeError("Storage file identifiers must be UUIDs");
  }
  return value.toLowerCase();
}

export function normalizeStorageFileScope(input: StorageFileScope): StorageFileScope {
  return { merchant_id: normalizeStorageFileUuid(input.merchant_id) };
}

export function normalizeStorageFileTarget(input: StorageFileTarget): StorageFileTarget {
  return { ...normalizeStorageFileScope(input), file_id: normalizeStorageFileUuid(input.file_id) };
}

export function normalizeStorageFileListInput(input: ListStorageFilesInput) {
  const scope = normalizeStorageFileScope(input);

  if (input.purpose !== undefined && !StorageFilePurposeSchema.safeParse(input.purpose).success) {
    throw new RangeError("Invalid storage file purpose filter");
  }
  if (input.status !== undefined && !StorageFileStatusSchema.safeParse(input.status).success) {
    throw new RangeError("Invalid storage file status filter");
  }
  if (input.limit !== undefined && typeof input.limit !== "number") {
    throw new RangeError("Storage file page limit must be a number");
  }

  return {
    ...scope,
    limit: pageLimit(input.limit, "Storage files"),
    ...(input.created_by_user_id === undefined
      ? {}
      : { created_by_user_id: normalizeStorageFileUuid(input.created_by_user_id) }),
    ...(input.purpose === undefined ? {} : { purpose: input.purpose }),
    ...(input.status === undefined ? {} : { status: input.status }),
    ...(input.after_file_id === undefined
      ? {}
      : { after_file_id: normalizeStorageFileUuid(input.after_file_id) }),
    ...(input.visible_to_user_id === undefined
      ? {}
      : { visible_to_user_id: normalizeStorageFileUuid(input.visible_to_user_id) }),
  };
}

function normalizeAudit(input: Pick<CreateStorageFileInput, "actor" | "request_id">) {
  serializeAuditActor(input.actor);

  return {
    actor: input.actor,
    ...(input.request_id === undefined
      ? {}
      : { request_id: normalizeStorageFileUuid(input.request_id) }),
  };
}

export function normalizeStorageFileMutationInput(
  input: StorageFileTarget & Pick<CreateStorageFileInput, "actor" | "request_id">,
) {
  return { ...normalizeStorageFileTarget(input), ...normalizeAudit(input) };
}

export function normalizeCreateStorageFileInput(input: CreateStorageFileInput) {
  const scope = normalizeStorageFileScope(input);
  const audit = normalizeAudit(input);

  if (!StorageFilePurposeSchema.safeParse(input.purpose).success) {
    throw new RangeError("Invalid storage file purpose");
  }
  if (!StorageFileNameSchema.safeParse(input.filename).success) {
    throw new RangeError("Invalid storage filename");
  }
  if (!StorageFileContentTypeSchema.safeParse(input.content_type).success) {
    throw new RangeError("Invalid storage content type");
  }
  if (
    typeof input.object_key !== "string" ||
    input.object_key !== input.object_key.trim() ||
    !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,1023}$/.test(input.object_key) ||
    input.object_key.split("/").some((part) => part === "" || part === "." || part === "..")
  ) {
    throw new RangeError("Invalid storage object key");
  }
  if (
    typeof input.size_bytes !== "bigint" ||
    input.size_bytes < 1n ||
    input.size_bytes > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    throw new RangeError("Storage file size must be a positive bigint within the safe JSON range");
  }

  const createdBy =
    input.created_by_user_id === null ? null : normalizeStorageFileUuid(input.created_by_user_id);

  if (createdBy === null && input.purpose !== "invoice") {
    throw new RangeError("Voice and document uploads require a creating user");
  }

  return {
    ...scope,
    ...audit,
    id: normalizeStorageFileUuid(input.id),
    created_by_user_id: createdBy,
    purpose: input.purpose,
    object_key: input.object_key,
    filename: input.filename,
    content_type: input.content_type,
    size_bytes: input.size_bytes,
  };
}

export function normalizeCompleteStorageFileInput(input: CompleteStorageFileInput) {
  const target = normalizeStorageFileMutationInput(input);

  if (
    typeof input.etag !== "string" ||
    input.etag.length === 0 ||
    input.etag !== input.etag.trim() ||
    Buffer.byteLength(input.etag, "utf8") > 256 ||
    /\p{Cc}/u.test(input.etag)
  ) {
    throw new RangeError("Invalid storage file ETag");
  }

  return { ...target, etag: input.etag };
}
