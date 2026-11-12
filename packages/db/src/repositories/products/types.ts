import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { JsonObject } from "../../generated/db.js";
import type { AuditActor } from "../audit-logs/index.js";
import type { productColumns } from "./columns.js";

type ProductRow = Selectable<Database["products"]>;

export type Product = Pick<ProductRow, (typeof productColumns)[number]>;

export interface ProductScope {
  merchant_id: string;
  mode: ProductRow["mode"];
}

export interface ProductTarget extends ProductScope {
  product_id: string;
}

export interface ListProductsInput extends ProductScope {
  active?: boolean;
  limit?: number;
  after_product_id?: string;
}

export interface ProductPage {
  items: Product[];
  next_cursor: string | null;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface ProductWriteFields {
  name?: string;
  description?: string | null;
  image_url?: string | null;

  /** Technical metadata only. Supplied objects replace the stored object. */
  metadata?: JsonObject;
}

export interface CreateProductInput
  extends ProductScope,
    ProductWriteFields,
    Audited {
  name: string;
}

export interface UpdateProductInput
  extends ProductTarget,
    ProductWriteFields,
    Audited {}

export interface ChangeProductStatusInput extends ProductTarget, Audited {
  active: boolean;
}