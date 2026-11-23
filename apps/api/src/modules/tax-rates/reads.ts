import type {
  ListTaxRatesQuery,
  TaxRateListResponse,
  TaxRateResponse,
} from "@atlas/contract";
import {
  ListTaxRatesQuerySchema,
  taxRatesContract,
} from "@atlas/contract";
import type {
  DatabaseClient,
  ListTaxRatesInput,
  TaxRateScope,
} from "@atlas/db";
import { findTaxRateById, listTaxRates } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  requireMerchantActor,
} from "../merchants/access/index.js";
import type { TaxRatesCache } from "./cache.js";
import { toTaxRateDto } from "./mappers.js";
import { parseTaxRateId } from "./validation.js";

export interface TaxRatesReadServiceOptions {
  db: DatabaseClient;
  cache?: TaxRatesCache;
}

export function createTaxRatesReadService({
  db,
  cache,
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
      throw new AppError("validation_error", "Invalid tax rate filters.");
    }

    const filters = parsed.data;
    const cursor = filters.cursor?.toLowerCase();

    if (
      cursor !== undefined &&
      !(await findTaxRateById(db, {
        ...scope,
        tax_rate_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid tax rate cursor.");
    }

    const input: ListTaxRatesInput = {
      ...scope,
      limit: Number(filters.limit ?? "50"),
      ...(filters.active === undefined
        ? {}
        : { active: filters.active === "true" }),
      ...(cursor === undefined
        ? {}
        : { after_tax_rate_id: cursor }),
    };

    async function load(): Promise<TaxRateListResponse> {
      const page = await listTaxRates(db, input);

      return {
        items: page.items.map(toTaxRateDto),
        nextCursor: page.next_cursor,
      };
    }

    return cache ? cache.getOrLoadList(input, load) : load();
  }

  async function get(
    context: AuthContext | null,
    taxRateId: string,
  ): Promise<TaxRateResponse> {
    const scope = await authorizeRead(context, "get");

    const target = {
      ...scope,
      tax_rate_id: parseTaxRateId(taxRateId),
    };

    async function load(): Promise<TaxRateResponse> {
      const rate = await findTaxRateById(db, target);

      if (!rate) {
        throw new AppError("not_found", "Tax rate not found.");
      }

      return {
        taxRate: toTaxRateDto(rate),
      };
    }

    return cache ? cache.getOrLoad(target, load) : load();
  }

  return { list, get };
}

export type TaxRatesReadService = ReturnType<
  typeof createTaxRatesReadService
>;