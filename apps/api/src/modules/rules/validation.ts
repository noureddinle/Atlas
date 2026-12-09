import { type ListMoneyRulesQuery, ListMoneyRulesQuerySchema, UuidSchema } from "@atlas/contract";
import { AppError } from "@atlas/shared";

export function parseMoneyRuleId(value: string): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new AppError("validation_error", "Invalid money rule identifier.");
  return parsed.data.toLowerCase();
}

export function parseMoneyRuleQuery(query: ListMoneyRulesQuery) {
  const parsed = ListMoneyRulesQuerySchema.safeParse(query);
  if (!parsed.success) throw new AppError("validation_error", "Invalid money rule filters.");

  const input = parsed.data;
  return {
    limit: Number(input.limit ?? "50"),
    ...(input.cursor === undefined ? {} : { cursor: input.cursor.toLowerCase() }),
  };
}
