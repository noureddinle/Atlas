import type { OpenPaymentLinkBody, OpenPaymentLinkResponse } from "@software/contract";
import type { DatabaseClient } from "@software/db";
import { createPaymentLinkDtoMapper } from "./mappers.js";
import { createPaymentLinksReadService } from "./reads.js";
import { createPaymentLinksWriteService } from "./writes.js";

export interface PaymentLinksServiceOptions {
  db: DatabaseClient;

  /** Configured public page prefix, for example https://pay.example.ma/l/. */
  publicPaymentLinkBaseUrl: string;
  openCheckout(input: {
    slug: string;
    body: OpenPaymentLinkBody;
    key: string;
  }): Promise<OpenPaymentLinkResponse>;
}

export function createPaymentLinksService({
  db,
  publicPaymentLinkBaseUrl,
  openCheckout,
}: PaymentLinksServiceOptions) {
  const toDto = createPaymentLinkDtoMapper(publicPaymentLinkBaseUrl);

  const reads = createPaymentLinksReadService({ db, toDto });
  const writes = createPaymentLinksWriteService({ db, toDto, openCheckout });

  return {
    create: writes.create,
    list: reads.list,
    get: reads.get,
    update: writes.update,
    publicGet: reads.publicGet,
    openCheckout: writes.openCheckout,
  };
}

export type PaymentLinksService = ReturnType<typeof createPaymentLinksService>;
