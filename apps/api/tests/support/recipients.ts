import { randomBytes, randomUUID } from "node:crypto";
import {
  confirmRecipient,
  type DatabaseTransaction,
  issueRecipientConfirmationChallenge,
} from "@atlas/db";

/** Activates a fixture recipient through the real single-use confirmation path. */
export async function confirmFixtureRecipient(
  trx: DatabaseTransaction,
  target: { merchant_id: string; recipient_id: string },
): Promise<void> {
  const user = await trx
    .insertInto("users")
    .values({
      email: `recipient-${randomUUID()}@fixture.invalid`,
      full_name: "Synthetic approver",
      password_hash: "synthetic",
      email_verified_at: new Date(),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const approval = {
    ...target,
    actor: { kind: "user" as const, id: user.id },
    user_id: user.id,
    token_hash: randomBytes(32),
  };

  await issueRecipientConfirmationChallenge(trx, { ...approval, ttl_seconds: 600 });
  await confirmRecipient(trx, approval);
}
