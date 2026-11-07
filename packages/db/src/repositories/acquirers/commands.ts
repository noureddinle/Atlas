import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { acquirerColumns } from "./columns.js";
import type { Acquirer, ChangeAcquirerStatusInput, CreateAcquirerInput } from "./types.js";
import { assertAcquirerCode, assertAcquirerId, assertAcquirerName } from "./validation.js";

// Operator configuration only. Registering a code does not install a gateway
// adapter, establish a partner agreement or verify connectivity.
export function createAcquirer(
  trx: Transaction<Database>,
  input: CreateAcquirerInput,
): Promise<Acquirer | undefined> {
  assertAcquirerCode(input.code);
  assertAcquirerName(input.name);
  return trx
    .insertInto("acquirers")
    .values({ code: input.code, name: input.name, active: false })
    .onConflict((conflict) => conflict.column("code").doNothing())
    .returning(acquirerColumns)
    .executeTakeFirst();
}

export function renameAcquirer(
  trx: Transaction<Database>,
  acquirerId: number,
  name: string,
): Promise<Acquirer | undefined> {
  assertAcquirerId(acquirerId);
  assertAcquirerName(name);
  return trx
    .updateTable("acquirers")
    .set({ name })
    .where("id", "=", acquirerId)
    .returning(acquirerColumns)
    .executeTakeFirst();
}

export function changeAcquirerStatus(
  trx: Transaction<Database>,
  input: ChangeAcquirerStatusInput,
): Promise<Acquirer | undefined> {
  assertAcquirerId(input.acquirer_id);
  if (typeof input.active !== "boolean" || typeof input.expected_active !== "boolean")
    throw new RangeError("Acquirer status must be boolean");
  return trx
    .updateTable("acquirers")
    .set({ active: input.active })
    .where("id", "=", input.acquirer_id)
    .where("active", "=", input.expected_active)
    .returning(acquirerColumns)
    .executeTakeFirst();
}
