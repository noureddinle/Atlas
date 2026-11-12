import type {
  ListPlansQuery,
  PlanListResponse,
  PlanResponse,
} from "@software/contract";
import {
  ListPlansQuerySchema,
  plansContract,
} from "@software/contract";
import type { DatabaseClient, PlanScope } from "@software/db";
import {
  findPlanById,
  findProductById,
  listPlans,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import {
  authorizeMerchantRead,
  requireMerchantActor,
} from "../../middleware/index.js";
import { toPlanDto } from "./mappers.js";
import { parsePlanId, parseProductId } from "./validation.js";

export interface PlansReadServiceOptions {
  db: DatabaseClient;
}

export function createPlansReadService({
  db,
}: PlansReadServiceOptions) {
  async function authorizeRead(
    context: AuthContext | null,
    productId: string,
    operation: "list" | "get",
  ): Promise<PlanScope> {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(
      db,
      access,
      plansContract[operation].config.access,
    );

    const scope: PlanScope = {
      ...access.scope,
      product_id: parseProductId(productId),
    };

    const product = await findProductById(db, scope);

    if (!product) {
      throw new AppError("not_found", "Product not found.");
    }

    return scope;
  }

  async function list(
    context: AuthContext | null,
    productId: string,
    query: ListPlansQuery,
  ): Promise<PlanListResponse> {
    const scope = await authorizeRead(context, productId, "list");
    const parsed = ListPlansQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid plan filters.",
      );
    }

    const cursor = parsed.data.cursor?.toLowerCase();

    if (
      cursor !== undefined &&
      !(await findPlanById(db, {
        ...scope,
        plan_id: cursor,
      }))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid plan cursor.",
      );
    }

    const page = await listPlans(db, {
      ...scope,
      limit: Number(parsed.data.limit ?? "50"),
      ...(parsed.data.active === undefined
        ? {}
        : { active: parsed.data.active === "true" }),
      ...(cursor === undefined
        ? {}
        : { after_plan_id: cursor }),
    });

    return {
      items: page.items.map(toPlanDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    productId: string,
    planId: string,
  ): Promise<PlanResponse> {
    const scope = await authorizeRead(context, productId, "get");

    const plan = await findPlanById(db, {
      ...scope,
      plan_id: parsePlanId(planId),
    });

    if (!plan) {
      throw new AppError("not_found", "Plan not found.");
    }

    return { plan: toPlanDto(plan) };
  }

  return { list, get };
}

export type PlansReadService = ReturnType<
  typeof createPlansReadService
>;