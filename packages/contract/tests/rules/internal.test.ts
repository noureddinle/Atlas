import { describe, expect, it } from "vitest";
import {
  ApiKeyPermissionSchema,
  apiContracts,
  chatContract,
  MoneyRuleDefinitionSchema,
  MoneyRulePreviewInputSchema,
  MoneyRulePreviewSchema,
  MoneyRuleRunSchema,
  MoneyRuleSchema,
  MoneyRuleSourceEventSchema,
  moneyRulesContract,
} from "../../src/index.js";

const merchantId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const ruleId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const sourceEventId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000003";
const runId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000004";
const walletId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000005";
const accountId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000006";
const payoutId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000007";
const at = "2026-11-23T08:00:00.000Z";

const payoutRule = {
  name: "Weekly payout",
  trigger: {
    type: "schedule.weekly",
    dayOfWeek: 1,
    hour: 9,
    minute: 0,
    timeZone: "Africa/Casablanca",
  },
  action: {
    type: "request_payout",
    sourceAccountId: walletId,
    recipientId: accountId,
    amountMinor: "10000",
    minimumBalanceMinor: "5000",
  },
  dailyAmountCapMinor: "20000",
} as const;

describe("internal money rule contracts", () => {
  it("loads software-managed rules through the package root", () => {
    const rule = {
      ...payoutRule,
      id: ruleId,
      merchantId,
      enabled: false,
      activatedAt: null,
      createdAt: at,
      updatedAt: at,
    };
    expect(MoneyRuleSchema.parse(rule)).toEqual(rule);
    expect(
      MoneyRuleSchema.safeParse({ ...rule, createdBy: { kind: "system", name: "migration" } })
        .success,
    ).toBe(false);
  });

  it("rejects unsafe complete definitions after a change", () => {
    expect(
      MoneyRuleDefinitionSchema.safeParse({ ...payoutRule, dailyAmountCapMinor: null }).success,
    ).toBe(false);
    expect(
      MoneyRuleDefinitionSchema.safeParse({
        ...payoutRule,
        action: { ...payoutRule.action, releaseEarmarks: true },
      }).success,
    ).toBe(false);

    const percentageEarmark = {
      ...payoutRule,
      action: {
        type: "set_earmark",
        earmarkId: accountId,
        allocation: { type: "percentage", basisPoints: 1000 },
      },
      dailyAmountCapMinor: null,
    };
    expect(MoneyRuleDefinitionSchema.safeParse(percentageEarmark).success).toBe(false);
    const paymentRule = { ...percentageEarmark, trigger: { type: "payment.succeeded", walletId } };
    expect(MoneyRuleDefinitionSchema.parse(paymentRule)).toEqual(paymentRule);
    expect(
      MoneyRuleDefinitionSchema.safeParse({ ...paymentRule, trigger: payoutRule.trigger }).success,
    ).toBe(false);
  });

  it("carries durable source identifiers and rule origin for internal processing", () => {
    const source = { id: sourceEventId, merchantId, occurredAt: at, originRuleRunId: null };
    const scheduled = { ...source, type: "schedule.weekly", ruleId, scheduledDate: "2026-11-23" };
    expect(MoneyRuleSourceEventSchema.parse(scheduled)).toEqual(scheduled);
    expect(
      MoneyRuleSourceEventSchema.safeParse({ ...scheduled, scheduledDate: undefined }).success,
    ).toBe(false);

    const payout = { ...source, type: "payout.paid", originRuleRunId: runId };
    expect(MoneyRuleSourceEventSchema.parse(payout)).toEqual(payout);
    expect(
      MoneyRuleSourceEventSchema.safeParse({ ...payout, originRuleRunId: undefined }).success,
    ).toBe(false);
  });

  it("requires a versioned run snapshot and an outcome that matches its saved action", () => {
    const run = {
      id: runId,
      merchantId,
      ruleId,
      sourceEventId,
      definition: { ...payoutRule, version: 1 },
      status: "succeeded",
      result: { type: "payout_requested", payoutId, amountMinor: "10000", feeMinor: "250" },
      skipReason: null,
      failureCode: null,
      startedAt: at,
      completedAt: at,
      createdAt: at,
      updatedAt: at,
    };
    expect(MoneyRuleRunSchema.parse(run)).toEqual(run);
    expect(MoneyRuleRunSchema.safeParse({ ...run, definition: payoutRule }).success).toBe(false);
    expect(MoneyRuleRunSchema.safeParse({ ...run, sourceEventId: null }).success).toBe(false);
    expect(
      MoneyRuleRunSchema.safeParse({
        ...run,
        result: { type: "earmark_updated", earmarkId: accountId, amountMinor: "10000" },
      }).success,
    ).toBe(false);
  });

  it("previews a disabled rule using scoped references and a fee-inclusive plan", () => {
    const input = { merchantId, ruleId, evaluateAt: at };
    expect(MoneyRulePreviewInputSchema.parse(input)).toEqual(input);
    expect(MoneyRulePreviewInputSchema.safeParse({ ...input, merchantId: undefined }).success).toBe(
      false,
    );
    expect(MoneyRulePreviewInputSchema.safeParse({ ...input, amountMinor: "10000" }).success).toBe(
      false,
    );

    const preview = {
      ruleId,
      enabled: false,
      evaluatedAt: at,
      sourceEventId: null,
      outcome: "would_execute",
      plan: {
        type: "request_payout",
        sourceAccountId: walletId,
        recipientId: accountId,
        amountMinor: "10000",
        feeMinor: "250",
      },
      skipReason: null,
    };
    expect(MoneyRulePreviewSchema.parse(preview)).toEqual(preview);
    expect(
      MoneyRulePreviewSchema.safeParse({
        ...preview,
        outcome: "would_skip",
        skipReason: "rule_disabled",
      }).success,
    ).toBe(false);
  });

  it("keeps money rule routes session-only for owners and admins", () => {
    const approval = chatContract.enableMoneyRule;
    const sessionRoutes = [approval, ...Object.values(moneyRulesContract)];
    const ruleRoutes = apiContracts.filter((route) =>
      /\/(?:money-rules|rules)(?:\/|$)/.test(route.url),
    );
    expect(ruleRoutes).toHaveLength(sessionRoutes.length);
    expect(ruleRoutes).toEqual(expect.arrayContaining(sessionRoutes));
    for (const route of sessionRoutes) {
      expect(route.config.access).toEqual({
        kind: "merchant",
        verifiedEmail: true,
        roles: ["owner", "admin"],
      });
      expect(route.schema.security).toEqual([{ sessionBearer: [] }, { sessionCookie: [] }]);
    }

    const ref = { chatRunId: runId, actionIndex: 0 };
    expect(approval.schema.body.parse(ref)).toEqual(ref);
    expect(approval.schema.body.safeParse({ ...ref, definition: payoutRule }).success).toBe(false);
    expect(
      ApiKeyPermissionSchema.options.some((permission) => permission.startsWith("money_rules:")),
    ).toBe(false);
  });
});
