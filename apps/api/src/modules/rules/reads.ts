import type {
  ListMoneyRulesQuery,
  MoneyRuleListResponse,
  MoneyRuleResponse,
} from "@atlas/contract";
import { type DatabaseClient, findMoneyRuleById, listMoneyRules } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeMoneyRuleRead } from "./access.js";
import { toMoneyRuleDto } from "./mappers.js";
import { parseMoneyRuleId, parseMoneyRuleQuery } from "./validation.js";

export interface MoneyRulesReadServiceOptions {
  db: DatabaseClient;
}

export function createMoneyRulesReadService({ db }: MoneyRulesReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: ListMoneyRulesQuery,
  ): Promise<MoneyRuleListResponse> {
    const scope = await authorizeMoneyRuleRead(db, context, "list");
    const input = parseMoneyRuleQuery(query);

    if (
      input.cursor !== undefined &&
      !(await findMoneyRuleById(db, { ...scope, rule_id: input.cursor }))
    ) {
      throw new AppError("validation_error", "Invalid money rule cursor.");
    }

    const page = await listMoneyRules(db, {
      ...scope,
      limit: input.limit,
      ...(input.cursor === undefined ? {} : { after_rule_id: input.cursor }),
    });

    return {
      items: page.items.map(toMoneyRuleDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(context: AuthContext | null, ruleId: string): Promise<MoneyRuleResponse> {
    const scope = await authorizeMoneyRuleRead(db, context, "get");
    const rule = await findMoneyRuleById(db, { ...scope, rule_id: parseMoneyRuleId(ruleId) });

    if (!rule) throw new AppError("not_found", "Money rule not found.");
    return { rule: toMoneyRuleDto(rule) };
  }

  return { list, get };
}
