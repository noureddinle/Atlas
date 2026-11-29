import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { membershipColumns, qualifiedMembershipColumns } from "./columns.js";
import type {
  ListMerchantMembersInput,
  Membership,
  MembershipDetails,
  MembershipPage,
} from "./types.js";

export function findMerchantMember(
  db: Kysely<Database>,
  merchantId: string,
  userId: string,
): Promise<Membership | undefined> {
  return db
    .selectFrom("merchant_members")
    .select(membershipColumns)
    .where("merchant_id", "=", merchantId)
    .where("user_id", "=", userId)
    .executeTakeFirst();
}

export async function listMerchantMembers(
  db: Kysely<Database>,
  input: ListMerchantMembersInput,
): Promise<MembershipPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Membership page limit must be between 1 and 100");
  }

  let query = db
    .selectFrom("merchant_members")
    .innerJoin("users", "users.id", "merchant_members.user_id")
    .select(qualifiedMembershipColumns)
    .select(["users.email", "users.full_name", "users.disabled_at"])
    .where("merchant_members.merchant_id", "=", input.merchant_id)
    .orderBy("merchant_members.created_at", "desc")
    .orderBy("merchant_members.user_id", "desc")
    .limit(limit + 1);

  if (input.after_user_id !== undefined) {
    query = query.where(sql<boolean>`
      (merchant_members.created_at, merchant_members.user_id) < (
        SELECT cursor.created_at, cursor.user_id
        FROM public.merchant_members AS cursor
        WHERE cursor.merchant_id = ${input.merchant_id}::uuid
          AND cursor.user_id = ${input.after_user_id}::uuid
      )
    `);
  }

  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return {
    items,
    next_cursor: rows.length > limit ? (items[items.length - 1]?.user_id ?? null) : null,
  };
}

export function findMerchantMemberDetails(
  db: Kysely<Database>,
  merchantId: string,
  userId: string,
): Promise<MembershipDetails | undefined> {
  return db
    .selectFrom("merchant_members")
    .innerJoin("users", "users.id", "merchant_members.user_id")
    .select(qualifiedMembershipColumns)
    .select(["users.email", "users.full_name", "users.disabled_at"])
    .where("merchant_members.merchant_id", "=", merchantId)
    .where("merchant_members.user_id", "=", userId)
    .executeTakeFirst();
}

/** Contact addresses for merchant notifications that must reach every enabled owner. */
export async function listMerchantOwnerEmails(
  db: Kysely<Database>,
  merchantId: string,
): Promise<string[]> {
  const rows = await db
    .selectFrom("merchant_members")
    .innerJoin("users", "users.id", "merchant_members.user_id")
    .select("users.email")
    .where("merchant_members.merchant_id", "=", merchantId)
    .where("merchant_members.role", "=", "owner")
    .where("users.disabled_at", "is", null)
    .orderBy("users.email")
    .execute();

  return rows.map((row) => row.email);
}
