import { randomUUID } from "node:crypto";
import {
  type CreateRecipientBody,
  type RecipientResponse,
  RecipientResponseSchema,
  recipientsContract,
} from "@atlas/contract";
import type { FieldEncryptor } from "@atlas/crypto";
import { createRecipient, type DatabaseClient } from "@atlas/db";
import { executeIdempotently } from "../../../idempotency/index.js";
import type { AuthContext } from "../../auth/identity/index.js";
import { authorizeRecipientWrite, requireRecipientActor } from "../access.js";
import { recipientRibEncryptionOptions } from "../encryption.js";
import { throwRecipientError } from "../errors.js";
import { toRecipientDto } from "../mappers.js";
import type { NotifyRecipientAdded } from "../notifications.js";
import { parseCreateRecipient } from "../validation.js";

export interface RecipientCreationOptions {
  db: DatabaseClient;
  encryptor: Pick<FieldEncryptor, "encrypt">;
  notifyRecipientAdded: NotifyRecipientAdded;
}

export function createRecipientCreation({
  db,
  encryptor,
  notifyRecipientAdded,
}: RecipientCreationOptions) {
  return async function create(
    context: AuthContext | null,
    body: CreateRecipientBody,
    key: string,
  ): Promise<RecipientResponse> {
    const access = requireRecipientActor(context);
    const input = parseCreateRecipient(body);
    const route = recipientsContract.create;

    try {
      return await executeIdempotently<RecipientResponse>({
        db,
        scope: { user_id: access.userId },
        key,
        method: route.method,
        path: route.url.replace(":merchantId", access.scope.merchant_id),
        body: input,
        responseCode: 201,
        responseSchema: RecipientResponseSchema,
        authorize: (trx) => authorizeRecipientWrite(trx, access, "create"),
        execute: async (trx) => {
          const target = { ...access.scope, recipient_id: randomUUID() };
          const ciphertext = await encryptor.encrypt(
            input.rib,
            recipientRibEncryptionOptions(target),
          );

          const recipient = await createRecipient(trx, {
            ...target,
            actor: access.actor,
            display_name: input.displayName,
            holder_name: input.holderName,
            bank_name: input.bankName ?? null,
            rib_encrypted: Buffer.from(ciphertext, "utf8"),
            rib_last4: input.rib.slice(-4),
          });

          // Owners learn about every new destination; the message carries no RIB details.
          await notifyRecipientAdded(trx, { merchant_id: recipient.merchant_id });

          return { recipient: toRecipientDto(recipient) };
        },
      });
    } catch (error) {
      throwRecipientError(error);
    }
  };
}
