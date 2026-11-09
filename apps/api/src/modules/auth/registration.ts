import { type RegisterBody, RegisterBodySchema } from "@software/contract";
import { createUser, withTransaction } from "@software/db";
import { AppError } from "@software/shared";
import type { AuthRuntime } from "./runtime.js";

export function createAuthRegistration(runtime: AuthRuntime) {
  async function register(body: RegisterBody): Promise<void> {
    const parsed = RegisterBodySchema.safeParse(body);
    if (!parsed.success) throw new AppError("validation_error", "Invalid registration details.");
    const input = parsed.data;
    await runtime.prepareEmail();
    // Hash for both new and existing addresses; never replace an existing password.
    const passwordHash = await runtime.passwords.hash(input.password);
    await withTransaction(runtime.db, async (trx) => {
      const user = await createUser(trx, {
        email: input.email,
        password_hash: passwordHash,
        full_name: input.fullName,
        ...(input.phone === undefined ? {} : { phone: input.phone }),
        ...(input.preferredLang === undefined ? {} : { preferred_lang: input.preferredLang }),
      });
      if (user) await runtime.scheduleToken(trx, user, "email_verification");
    });
  }
  return { register };
}
