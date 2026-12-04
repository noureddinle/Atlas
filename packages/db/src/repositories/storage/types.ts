import type { StorageFilePurpose, StorageFileStatus } from "@atlas/contract";
import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { AuditActor } from "../audit-logs/index.js";
import type { storageFileColumns, storageFilePrivateColumns } from "./columns.js";

type StorageFileRow = Selectable<Database["storage_files"]>;

export type StorageFile = Pick<StorageFileRow, (typeof storageFileColumns)[number]>;

export type StorageFilePrivate = Pick<StorageFileRow, (typeof storageFilePrivateColumns)[number]>;

export interface StorageFileScope {
  merchant_id: string;
}

export interface StorageFileTarget extends StorageFileScope {
  file_id: string;
}

export interface ListStorageFilesInput extends StorageFileScope {
  created_by_user_id?: string;
  purpose?: StorageFilePurpose;
  status?: StorageFileStatus;
  limit?: number;
  after_file_id?: string;
  visible_to_user_id?: string;
}

export interface StorageFilePage {
  items: StorageFile[];
  next_cursor: string | null;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface CreateStorageFileInput extends StorageFileScope, Audited {
  id: string;
  created_by_user_id: string | null;
  purpose: StorageFilePurpose;
  object_key: string;
  filename: string;
  content_type: string;
  size_bytes: bigint;
}

export interface CompleteStorageFileInput extends StorageFileTarget, Audited {
  etag: string;
}

export interface FailStorageFileInput extends StorageFileTarget, Audited {}

export interface DeleteStorageFileInput extends StorageFileTarget, Audited {}
