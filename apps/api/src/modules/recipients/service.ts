import { createRecipientsReadService } from "./reads.js";
import type { RecipientConfirmationOptions } from "./writes/confirmation.js";
import { createRecipientConfirmation } from "./writes/confirmation.js";
import { createRecipientCreation, type RecipientCreationOptions } from "./writes/creation.js";
import { createRecipientDisabling } from "./writes/disable.js";

export interface RecipientsServiceOptions
  extends Omit<RecipientCreationOptions, "encryptor">,
    Omit<RecipientConfirmationOptions, "encryptor"> {
  encryptor: RecipientCreationOptions["encryptor"] & RecipientConfirmationOptions["encryptor"];
}

export function createRecipientsService(options: RecipientsServiceOptions) {
  const reads = createRecipientsReadService({ db: options.db });
  const confirmation = createRecipientConfirmation(options);

  return {
    create: createRecipientCreation(options),
    list: reads.list,
    get: reads.get,
    startConfirmation: confirmation.startConfirmation,
    confirm: confirmation.confirm,
    disable: createRecipientDisabling(options),
  };
}

export type RecipientsService = ReturnType<typeof createRecipientsService>;
