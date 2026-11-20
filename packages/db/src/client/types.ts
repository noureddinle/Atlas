import type { Kysely, Transaction } from "kysely";
import type { DB } from "../generated/db.js";

export type Database = DB;
export type DatabaseClient = Kysely<Database>;
export type DatabaseTransaction = Transaction<Database>;
