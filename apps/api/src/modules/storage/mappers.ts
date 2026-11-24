import {
  type StorageFile as StorageFileDto,
  StorageFileSchema,
} from "@atlas/contract";
import type { StorageFile } from "@atlas/db";

export function toStorageFileDto(file: StorageFile): StorageFileDto {
  return StorageFileSchema.parse({
    id: file.id,
    merchantId: file.merchant_id,
    purpose: file.purpose,
    filename: file.filename,
    contentType: file.content_type,
    sizeBytes: Number(file.size_bytes),
    status: file.status,
    createdAt: file.created_at.toISOString(),
    updatedAt: file.updated_at.toISOString(),
  });
}