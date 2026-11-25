export {
  archiveEarmark,
  createEarmark,
  releaseWalletEarmarks,
  updateEarmark,
} from "./commands.js";

export { EarmarkError } from "./errors.js";

export {
  findEarmarkById,
  findWalletEarmarkedAmount,
  listEarmarks,
  lockEarmarkById,
} from "./queries.js";

export type {
  ArchiveEarmarkInput,
  CreateEarmarkInput,
  Earmark,
  EarmarkPage,
  EarmarkScope,
  EarmarkTarget,
  EarmarkWalletTarget,
  ListEarmarksInput,
  ReleaseWalletEarmarksInput,
  UpdateEarmarkInput,
} from "./types.js";