import type {
  ListTaxRatesQuery,
  TaxRateListResponse,
  TaxRateResponse,
} from "@software/contract";
import {
  ListTaxRatesQuerySchema,
  taxRatesContract,
} from "@software/contract";
import type { DatabaseClient, TaxRateScope } from "@software/db";
import { findTaxRateById, listTaxRates } from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import {
  authorizeMerchantRead,
  requireMerchantActor,
} from "../../middleware/index.js";
import { toTaxRateDto } from "./mappers.js";
import { parseTaxRateId } from "./validation.js";

export interface TaxRatesReadServiceOptions {
  db: DatabaseClient;
}

export function createTaxRatesReadService({
  db,
}: TaxRatesReadServiceOptions) {
  async function authorizeRead(
    context: AuthContext | null,
    operation: "list" | "get",
  ): Promise<TaxRateScope> {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(
      db,
      access,
      taxRatesContract[operation].config.access,
    );

    return access.scope;
  }

  async function list(
    context: AuthContext | null,
    query: ListTaxRatesQuery,
  ): Promise<TaxRateListResponse> {
    const scope = await authorizeRead(context, "list");
    const parsed = ListTaxRatesQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid tax rate filters.",
      );
    }

    const input = parsed.data;
    const cursor = input.cursor?.toLowerCase();

    if (
      cursor !== undefined &&
      !(await findTaxRateById(db, {
        ...scope,
        tax_rate_id: cursor,
      }))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid tax rate cursor.",
      );
    }

    const page = await listTaxRates(db, {
      ...scope,
      limit: Number(input.limit ?? "50"),
      ...(input.active === undefined
        ? {}
        : { active: input.active === "true" }),
      ...(cursor === undefined
        ? {}
        : { after_tax_rate_id: cursor }),
    });

    return {
      items: page.items.map(toTaxRateDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    taxRateId: string,
  ): Promise<TaxRateResponse> {
    const scope = await authorizeRead(context, "get");

    const rate = await findTaxRateById(db, {
      ...scope,
      tax_rate_id: parseTaxRateId(taxRateId),
    });

    if (!rate) {
      throw new AppError("not_found", "Tax rate not found.");
    }

    return { taxRate: toTaxRateDto(rate) };
  }

  return { list, get };
}

export type TaxRatesReadService = ReturnType<
  typeof createTaxRatesReadService
>;