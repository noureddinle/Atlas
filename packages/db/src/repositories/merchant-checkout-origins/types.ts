import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { merchantCheckoutOriginColumns } from "./columns.js";
import type { AuditActor } from "../audit-logs/types.js";

type OriginRow = Selectable<Database["merchant_checkout_origins"]>;

export type MerchantCheckoutOrigin = Pick<
  OriginRow,
  (typeof merchantCheckoutOriginColumns)[number]
>;

export interface MerchantCheckoutOriginScope {
  merchant_id: string;
  mode: OriginRow["mode"];
}

export interface MerchantCheckoutOriginTarget extends MerchantCheckoutOriginScope {
  checkout_origin_id: string;
}

export interface ListMerchantCheckoutOriginsInput extends MerchantCheckoutOriginScope {
  active?: boolean;
  limit?: number;
  after_checkout_origin_id?: string;
}

export interface MerchantCheckoutOriginPage {
  items: MerchantCheckoutOrigin[];
  next_cursor: string | null;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface CreateMerchantCheckoutOriginInput
  extends MerchantCheckoutOriginScope, Audited {
  origin: string;
}

export interface ChangeMerchantCheckoutOriginStatusInput
  extends MerchantCheckoutOriginTarget, Audited {
  active: boolean;
}