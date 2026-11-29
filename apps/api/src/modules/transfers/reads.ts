import type { ListTransfersQuery, TransferListResponse, TransferResponse } from "@atlas/contract";
import { type DatabaseClient, findPotTransferById, listPotTransfers } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeTransferRead } from "./access.js";
import { toTransferDto } from "./mappers.js";
import { parseTransferQuery, parseTransferUuid } from "./validation.js";

export function createTransfersReadService({ db }: { db: DatabaseClient }) {
  async function list(
    context: AuthContext | null,
    query: ListTransfersQuery,
  ): Promise<TransferListResponse> {
    const scope = await authorizeTransferRead(db, context, "list");
    const input = parseTransferQuery(query);

    if (
      input.cursor !== undefined &&
      !(await findPotTransferById(db, { ...scope, pot_transfer_id: input.cursor }))
    ) {
      throw new AppError("validation_error", "Invalid transfer cursor.");
    }

    const page = await listPotTransfers(db, {
      ...scope,
      limit: input.limit,
      ...(input.status === undefined ? {} : { status: input.status }),
      ...(input.accountId === undefined ? {} : { account_id: input.accountId }),
      ...(input.cursor === undefined ? {} : { after_pot_transfer_id: input.cursor }),
    });

    return { items: page.items.map(toTransferDto), nextCursor: page.next_cursor };
  }

  async function get(context: AuthContext | null, transferId: string): Promise<TransferResponse> {
    const scope = await authorizeTransferRead(db, context, "get");
    const transfer = await findPotTransferById(db, {
      ...scope,
      pot_transfer_id: parseTransferUuid(transferId, "Invalid transfer identifier."),
    });

    if (!transfer) throw new AppError("not_found", "Transfer not found.");

    return { transfer: toTransferDto(transfer) };
  }

  return { list, get };
}
