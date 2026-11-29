import type {
  ListRecipientsQuery,
  RecipientListResponse,
  RecipientResponse,
} from "@atlas/contract";
import { type DatabaseClient, findRecipientById, listRecipients } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeRecipientRead } from "./access.js";
import { toRecipientDto } from "./mappers.js";
import { parseRecipientQuery, parseRecipientUuid } from "./validation.js";

export function createRecipientsReadService({ db }: { db: DatabaseClient }) {
  async function list(
    context: AuthContext | null,
    query: ListRecipientsQuery,
  ): Promise<RecipientListResponse> {
    const scope = await authorizeRecipientRead(db, context, "list");
    const input = parseRecipientQuery(query);

    if (
      input.cursor !== undefined &&
      !(await findRecipientById(db, { ...scope, recipient_id: input.cursor }))
    ) {
      throw new AppError("validation_error", "Invalid recipient cursor.");
    }

    const page = await listRecipients(db, {
      ...scope,
      limit: input.limit,
      ...(input.status === undefined ? {} : { status: input.status }),
      ...(input.cursor === undefined ? {} : { after_recipient_id: input.cursor }),
    });

    return { items: page.items.map(toRecipientDto), nextCursor: page.next_cursor };
  }

  async function get(context: AuthContext | null, recipientId: string): Promise<RecipientResponse> {
    const scope = await authorizeRecipientRead(db, context, "get");
    const recipient = await findRecipientById(db, {
      ...scope,
      recipient_id: parseRecipientUuid(recipientId, "Invalid recipient identifier."),
    });

    if (!recipient) throw new AppError("not_found", "Recipient not found.");

    return { recipient: toRecipientDto(recipient) };
  }

  return { list, get };
}
