export {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantActor,
  type MerchantOperationPolicy,
  requireMerchantActor,
} from "./access.js";
export { lockMerchantAccess, requireMerchantAccess } from "./membership.js";
export { parseMerchantScope } from "./scope.js";
