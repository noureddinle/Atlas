import {
  type ListStorageFilesQuery,
  ListStorageFilesQuerySchema,
  type StorageFileDownloadResponse,
  StorageFileDownloadResponseSchema,
  type StorageFileListResponse,
  type StorageFileResponse,
  storageContract,
  UuidSchema,
} from "@atlas/contract";
import {
  type DatabaseClient,
  findActiveUserSessionById,
  findStorageFilePrivateById,
  listStorageFiles,
  type StorageFileScope,
} from "@atlas/db";
import type { ObjectStorage } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  requireMerchantActor,
} from "../merchants/access/index.js";
import { toStorageFileDto } from "./mappers.js";

export interface StorageReadServiceOptions {
  db: DatabaseClient;
  storage?: ObjectStorage;
}

const DOWNLOAD_URL_TTL_SECONDS = 5 * 60;

function parseStorageFileId(value: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success || parsed.data !== parsed.data.trim()) {
    throw new AppError("validation_error", "Invalid storage file identifier.");
  }

  return parsed.data.toLowerCase();
}

export function createStorageReadService({
  db,
  storage,
}: StorageReadServiceOptions) {
  async function authorizeRead(
    context: AuthContext | null,
    operation: "list" | "get" | "download",
  ) {
    const access = requireMerchantActor(context);

    if (access.principal.kind !== "session") {
      throw new AppError("forbidden", "A merchant user session is required.");
    }

    await authorizeMerchantRead(
      db,
      access,
      storageContract[operation].config.access,
    );

    const { user, session } = access.principal;

    if (!(await findActiveUserSessionById(db, user.id, session.id))) {
      throw new AppError("unauthorized", "Authentication failed.");
    }

    return { scope: access.scope, userId: user.id };
  }

  async function loadFile(
    scope: StorageFileScope,
    userId: string,
    fileId: string,
  ) {
    const file = await findStorageFilePrivateById(db, {
      ...scope,
      file_id: parseStorageFileId(fileId),
    });

    if (
      !file ||
      (file.purpose === "voice" && file.created_by_user_id !== userId)
    ) {
      throw new AppError("not_found", "File not found.");
    }

    return file;
  }

  async function list(
    context: AuthContext | null,
    query: ListStorageFilesQuery,
  ): Promise<StorageFileListResponse> {
    const { scope, userId } = await authorizeRead(context, "list");
    const parsed = ListStorageFilesQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid storage file filters.");
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : parseStorageFileId(parsed.data.cursor);

    const page = await listStorageFiles(db, {
      ...scope,
      visible_to_user_id: userId,
      limit: Number(parsed.data.limit ?? "50"),
      ...(parsed.data.purpose === undefined
        ? {}
        : { purpose: parsed.data.purpose }),
      ...(parsed.data.status === undefined
        ? {}
        : { status: parsed.data.status }),
      ...(cursor === undefined ? {} : { after_file_id: cursor }),
    });

    return {
      items: page.items.map(toStorageFileDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    fileId: string,
  ): Promise<StorageFileResponse> {
    const { scope, userId } = await authorizeRead(context, "get");
    const file = await loadFile(scope, userId, fileId);

    return { file: toStorageFileDto(file) };
  }

  async function download(
    context: AuthContext | null,
    fileId: string,
  ): Promise<StorageFileDownloadResponse> {
    const { scope, userId } = await authorizeRead(context, "download");
    const file = await loadFile(scope, userId, fileId);

    if (file.status !== "ready") {
      throw new AppError("conflict", "File is not available for download.");
    }

    if (!storage) {
      throw new AppError("service_unavailable", "File storage is unavailable.");
    }

    const signed = await storage.signDownload({
      key: file.object_key,
      expiresInSeconds: DOWNLOAD_URL_TTL_SECONDS,
    });

    return StorageFileDownloadResponseSchema.parse({
      url: signed.url,
      method: signed.method,
      headers: signed.headers,
      expiresAt: signed.expiresAt.toISOString(),
    });
  }

  return { list, get, download };
}

export type StorageReadService = ReturnType<typeof createStorageReadService>;