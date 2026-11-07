import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";

export type Acquirer = Selectable<Database["acquirers"]>;

export type CreateAcquirerInput = Pick<Acquirer, "code" | "name">;

export interface ChangeAcquirerStatusInput {
  acquirer_id: number;
  expected_active: boolean;
  active: boolean;
}

export interface ListAcquirersInput {
  include_inactive?: boolean;
  limit?: number;
  after_acquirer_id?: number;
}

export interface AcquirerPage {
  items: Acquirer[];
  next_cursor: number | null;
}
