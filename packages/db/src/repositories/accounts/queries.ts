import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { billingScope, billingUuid } from "../shared/billing.js";
import { pageLimit } from "../shared/validation.js";
import { findAccountRoute } from "./routes.js";
import type { Account, AccountPage, AccountTarget, ListAccountsInput } from "./types.js";

function mainAccounts(db: Kysely<Database>, merchantId: string) {
  return db
    .selectFrom("wallets")
    .leftJoin("main_account_openings", "main_account_openings.wallet_id", "wallets.id")
    .select([
      "wallets.id",
      "wallets.merchant_id",
      "wallets.currency",
      "wallets.status",
      "wallets.created_at",
      "wallets.updated_at",
      "main_account_openings.id as main_account_opening_id",
      "main_account_openings.rib_last4",
    ])
    .where("wallets.merchant_id", "=", merchantId);
}

function potAccounts(db: Kysely<Database>, merchantId: string) {
  return db
    .selectFrom("pots")
    .leftJoin("main_account_openings", "main_account_openings.wallet_id", "pots.wallet_id")
    .select([
      "pots.id",
      "pots.merchant_id",
      "pots.wallet_id",
      "pots.currency",
      "pots.name",
      "pots.status",
      "pots.target_amount_minor",
      "pots.rib_last4",
      "pots.closed_at",
      "pots.created_at",
      "pots.updated_at",
      "main_account_openings.id as main_account_opening_id",
    ])
    .where("pots.merchant_id", "=", merchantId);
}

type MainRow = Awaited<ReturnType<ReturnType<typeof mainAccounts>["executeTakeFirstOrThrow"]>>;
type PotRow = Awaited<ReturnType<ReturnType<typeof potAccounts>["executeTakeFirstOrThrow"]>>;

function fromMain(row: MainRow): Account {
  return {
    id: row.id,
    kind: "main",
    merchant_id: row.merchant_id,
    wallet_id: row.id,
    main_account_opening_id: row.main_account_opening_id,
    currency: row.currency,
    name: null,
    status: row.status,
    target_amount_minor: null,
    rib_last4: row.rib_last4,
    closed_at: null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function fromPot(row: PotRow): Account {
  return {
    id: row.id,
    kind: "pot",
    merchant_id: row.merchant_id,
    wallet_id: row.wallet_id,
    main_account_opening_id: row.main_account_opening_id,
    currency: row.currency,
    name: row.name,
    status: row.status,
    target_amount_minor: row.target_amount_minor,
    rib_last4: row.rib_last4,
    closed_at: row.closed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function findAccount(
  db: Kysely<Database>,
  input: AccountTarget,
): Promise<Account | undefined> {
  const route = await findAccountRoute(db, input);
  if (!route) return undefined;

  if (route.pot_id === null) {
    const row = await mainAccounts(db, input.merchant_id.toLowerCase())
      .where("wallets.id", "=", route.wallet_id)
      .executeTakeFirst();
    return row && fromMain(row);
  }

  const row = await potAccounts(db, input.merchant_id.toLowerCase())
    .where("pots.id", "=", route.pot_id)
    .executeTakeFirst();
  return row && fromPot(row);
}

/** Main and pot accounts newest identifier first, with keyset pagination. */
export async function listAccounts(
  db: Kysely<Database>,
  input: ListAccountsInput,
): Promise<AccountPage> {
  const scope = billingScope(input);
  const limit = pageLimit(input.limit, "Accounts");
  const after =
    input.after_account_id === undefined ? undefined : billingUuid(input.after_account_id);

  if (input.kind !== undefined && input.kind !== "main" && input.kind !== "pot") {
    throw new RangeError("Unknown account kind");
  }

  let mains = mainAccounts(db, scope.merchant_id)
    .orderBy("wallets.id", "desc")
    .limit(limit + 1);
  let pots = potAccounts(db, scope.merchant_id)
    .orderBy("pots.id", "desc")
    .limit(limit + 1);

  if (after !== undefined) {
    mains = mains.where("wallets.id", "<", after);
    pots = pots.where("pots.id", "<", after);
  }

  const [mainRows, potRows] = await Promise.all([
    input.kind === "pot" ? [] : mains.execute(),
    input.kind === "main" ? [] : pots.execute(),
  ]);

  const rows = [...mainRows.map(fromMain), ...potRows.map(fromPot)].sort((a, b) =>
    a.id < b.id ? 1 : a.id > b.id ? -1 : 0,
  );
  const items = rows.slice(0, limit);

  return {
    items,
    next_cursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null,
  };
}
