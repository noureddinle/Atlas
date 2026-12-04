import type { DeleteStorageObjectPayload } from "@atlas/contract";
import type { JobHandler, ObjectStorage } from "@atlas/infra";

export interface StorageDeletionHandlerOptions {
  storage: Pick<ObjectStorage, "delete">;
}

export function createStorageDeletionHandler({
  storage,
}: StorageDeletionHandlerOptions): JobHandler<DeleteStorageObjectPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();

    await storage.delete({
      key: payload.objectKey,
      signal: context.signal,
    });

    context.signal.throwIfAborted();

    context.logger.info(
      {
        merchantId: payload.merchantId,
        fileId: payload.fileId,
      },
      "Storage object deleted",
    );
  };
}
