import type { Selectable } from "kysely";
import type { Database } from "../../../client/types.js";
import type { AuditActor } from "../../audit-logs/index.js";
import type { checkoutOriginColumns } from "./columns.js";

type OriginRow = Selectable<Database["checkout_origins"]>;

export type CheckoutOrigin = Pick<OriginRow, (typeof checkoutOriginColumns)[number]>;

export interface CheckoutOriginScope {
  merchant_id: string;
  mode: OriginRow["mode"];
}

export interface CheckoutOriginTarget extends CheckoutOriginScope {
  checkout_origin_id: string;
}

export interface ListCheckoutOriginsInput extends CheckoutOriginScope {
  active?: boolean;
  limit?: number;
  after_checkout_origin_id?: string;
}

export interface CheckoutOriginPage {
  items: CheckoutOrigin[];
  next_cursor: string | null;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface CreateCheckoutOriginInput extends CheckoutOriginScope, Audited {
  origin: string;
}

export interface ChangeCheckoutOriginStatusInput extends CheckoutOriginTarget, Audited {
  active: boolean;
}
