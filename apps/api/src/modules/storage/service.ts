import {
  createStorageReadService,
  type StorageReadServiceOptions,
} from "./reads.js";
import {
  createStorageWriteService,
  type StorageWriteServiceOptions,
} from "./writes.js";

export type StorageServiceOptions =
  StorageReadServiceOptions & StorageWriteServiceOptions;

export function createStorageService(options: StorageServiceOptions) {
  const reads = createStorageReadService(options);
  const writes = createStorageWriteService(options);

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    complete: writes.complete,
    download: reads.download,
    remove: writes.remove,
  };
}

export type StorageService = ReturnType<typeof createStorageService>;