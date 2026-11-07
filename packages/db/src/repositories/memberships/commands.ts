import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { membershipColumns } from "./columns.js";
import { MembershipConflictError } from "./errors.js";
import { findMerchantMember } from "./queries.js";
import type {
  AddMerchantMemberInput,
  ChangeMerchantMemberRoleInput,
  Membership,
  RemoveMerchantMemberInput,
} from "./types.js";

async function hasOwner(
  trx: Transaction<Database>,
  merchantId: string,
  exceptUserId?: string,
): Promise<boolean> {
  let query = trx
    .selectFrom("merchant_members")
    .select("user_id")
    .where("merchant_id", "=", merchantId)
    .where("role", "=", "owner");
  if (exceptUserId !== undefined) query = query.where("user_id", "!=", exceptUserId);
  return (await query.executeTakeFirst()) !== undefined;
}

// Services enforce the actor's permissions. Every membership mutation locks
// the merchant first so concurrent owner changes cannot remove the last owner.
export async function addMerchantMember(
  trx: Transaction<Database>,
  input: AddMerchantMemberInput,
): Promise<Membership | undefined> {
  if (!(await lockMerchantById(trx, input.merchant_id))) return undefined;

  const existing = await findMerchantMember(trx, input.merchant_id, input.user_id);
  if (existing) return undefined;
  if (input.role !== "owner" && !(await hasOwner(trx, input.merchant_id))) {
    throw new MembershipConflictError("owner_required");
  }

  return trx
    .insertInto("merchant_members")
    .values({
      merchant_id: input.merchant_id,
      user_id: input.user_id,
      role: input.role,
      created_at: sql<Date>`statement_timestamp()`,
    })
    .onConflict((conflict) => conflict.columns(["merchant_id", "user_id"]).doNothing())
    .returning(membershipColumns)
    .executeTakeFirst();
}

export async function changeMerchantMemberRole(
  trx: Transaction<Database>,
  input: ChangeMerchantMemberRoleInput,
): Promise<Membership | undefined> {
  if (!(await lockMerchantById(trx, input.merchant_id))) return undefined;

  const member = await findMerchantMember(trx, input.merchant_id, input.user_id);
  if (!member || member.role !== input.expected_role) return undefined;
  if (member.role === input.role) return member;

  if (
    member.role === "owner" &&
    input.role !== "owner" &&
    !(await hasOwner(trx, input.merchant_id, input.user_id))
  ) {
    throw new MembershipConflictError("last_owner");
  }

  return trx
    .updateTable("merchant_members")
    .set({ role: input.role })
    .where("merchant_id", "=", input.merchant_id)
    .where("user_id", "=", input.user_id)
    .where("role", "=", input.expected_role)
    .returning(membershipColumns)
    .executeTakeFirst();
}

export async function removeMerchantMember(
  trx: Transaction<Database>,
  input: RemoveMerchantMemberInput,
): Promise<Membership | undefined> {
  if (!(await lockMerchantById(trx, input.merchant_id))) return undefined;

  const member = await findMerchantMember(trx, input.merchant_id, input.user_id);
  if (!member || member.role !== input.expected_role) return undefined;

  if (member.role === "owner" && !(await hasOwner(trx, input.merchant_id, input.user_id))) {
    throw new MembershipConflictError("last_owner");
  }

  return trx
    .deleteFrom("merchant_members")
    .where("merchant_id", "=", input.merchant_id)
    .where("user_id", "=", input.user_id)
    .where("role", "=", input.expected_role)
    .returning(membershipColumns)
    .executeTakeFirst();
}
