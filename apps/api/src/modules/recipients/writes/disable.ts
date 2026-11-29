import {
  type RecipientResponse,
  RecipientResponseSchema,
  recipientsContract,
} from "@atlas/contract";
import { type DatabaseClient, disableRecipient } from "@atlas/db";
import { executeIdempotently } from "../../../idempotency/index.js";
import type { AuthContext } from "../../auth/identity/index.js";
import { authorizeRecipientWrite, requireRecipientActor } from "../access.js";
import { throwRecipientError } from "../errors.js";
import { toRecipientDto } from "../mappers.js";
import { parseRecipientUuid } from "../validation.js";

export function createRecipientDisabling({ db }: { db: DatabaseClient }) {
  return async function disable(
    context: AuthContext | null,
    recipientId: string,
    key: string,
  ): Promise<RecipientResponse> {
    const access = requireRecipientActor(context);
    const target = {
      ...access.scope,
      recipient_id: parseRecipientUuid(recipientId, "Invalid recipient identifier."),
    };
    const route = recipientsContract.disable;

    try {
      return await executeIdempotently<RecipientResponse>({
        db,
        scope: { user_id: access.userId },
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":recipientId", target.recipient_id),
        body: {},
        responseCode: 200,
        responseSchema: RecipientResponseSchema,
        authorize: (trx) => authorizeRecipientWrite(trx, access, "disable"),
        execute: async (trx) => {
          const result = await disableRecipient(trx, { ...target, actor: access.actor });
          return { recipient: toRecipientDto(result.recipient) };
        },
      });
    } catch (error) {
      throwRecipientError(error);
    }
  };
}
