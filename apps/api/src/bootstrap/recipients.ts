import type { Config } from "@atlas/config";
import { listMerchantOwnerEmails } from "@atlas/db";
import type { EmailPublisher } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import type { NotifyRecipientAdded } from "../modules/recipients/index.js";

const NOTIFICATION_TTL_MS = 86_400_000;

/**
 * Emails every enabled owner when a recipient is added. The message names no
 * recipient, holder, bank or RIB details.
 */
export function createRecipientAddedNotifier({
  config,
  publisher,
}: {
  config: Pick<Config, "EMAIL_FROM">;
  publisher: Pick<EmailPublisher, "prepare" | "enqueue">;
}): NotifyRecipientAdded {
  return async (trx, { merchant_id }) => {
    const from = config.EMAIL_FROM;
    const owners = await listMerchantOwnerEmails(trx, merchant_id);

    if (!from || owners.length === 0) {
      throw new AppError("service_unavailable", "Recipient notifications are unavailable.");
    }

    try {
      await publisher.prepare();
    } catch {
      throw new AppError("service_unavailable", "Recipient notifications are unavailable.");
    }

    const expiresAt = new Date(Date.now() + NOTIFICATION_TTL_MS).toISOString();

    for (const to of owners) {
      await publisher.enqueue(trx, {
        from,
        to,
        subject: "Atlas — nouveau bénéficiaire ajouté",
        text:
          "Un nouveau bénéficiaire de virement a été ajouté à votre compte marchand Atlas. " +
          "Il ne pourra recevoir aucun virement tant qu’un propriétaire ou un administrateur " +
          "ne l’aura pas confirmé. Si vous n’êtes pas à l’origine de cet ajout, vérifiez " +
          "immédiatement les accès à votre compte.",
        expiresAt,
      });
    }
  };
}
