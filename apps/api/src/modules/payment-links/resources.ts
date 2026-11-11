import {
  type DatabaseClient,
  findPaymentLinkById,
  type PaymentLink,
  type PaymentLinkTarget,
} from "@software/db";
import { AppError } from "@software/shared";

/** Load a scoped link through the supplied client or mutation transaction. */
export async function loadPaymentLink(
  client: DatabaseClient,
  target: PaymentLinkTarget,
): Promise<PaymentLink> {
  const link = await findPaymentLinkById(client, target);

  if (!link) {
    throw new AppError("not_found", "Payment link not found.");
  }

  return link;
}
