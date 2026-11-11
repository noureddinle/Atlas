export {
  findCustomerByEmailIndex,
  findCustomerById,
  findCustomerPrivateById,
  listCustomerPayments,
  listCustomers,
  listCustomersByPhoneIndex,
} from "./queries.js";

export type {
  Customer,
  CustomerPage,
  CustomerPrivate,
  CustomerScope,
  CustomerTarget,
  FindCustomerByEmailIndexInput,
  ListCustomerPaymentsInput,
  ListCustomersByPhoneIndexInput,
  ListCustomersInput,
  AnonymizeCustomerInput,
  CreateCustomerInput,
  EncryptedCustomerContact,
  FindOrCreateCustomerByEmailInput,
  FindOrCreateCustomerResult,
  UpdateCustomerInput,
} from "./types.js";
export {
  anonymizeCustomer,
  createCustomer,
  findOrCreateCustomerByEmail,
  updateCustomer,
} from "./commands.js";

export { CustomerError } from "./errors.js";