import {
  type KybActionRequiredReasonCode,
  type KybDecisionResult,
  KybRejectionReasonCodeSchema,
} from "@software/contract";
import { describe, expect, it } from "vitest";
import { toKybMerchantReasons } from "../../../../src/modules/verifications/kyb/mappers.js";

const versions = {
  rulesetVersion: "test-rules-v1",
  policyVersion: "test-policy-v1",
};

const pendingMessage = {
  messageKey: "kyb.verification_pending",
  fixable: false,
};

function actionRequired(
  reasons: KybActionRequiredReasonCode[],
): KybDecisionResult {
  return {
    ...versions,
    decision: "action_required",
    reasons,
  };
}

describe("merchant-facing KYB reasons", () => {
  it("returns no reasons for approval", () => {
    expect(
      toKybMerchantReasons({
        ...versions,
        decision: "approved",
        reasons: [],
      }),
    ).toEqual([]);
  });

  it.each(KybRejectionReasonCodeSchema.options)(
    "hides the internal rejection reason: %s",
    (reason) => {
      expect(
        toKybMerchantReasons({
          ...versions,
          decision: "rejected",
          reasons: [reason],
        }),
      ).toEqual([
        {
          messageKey: "kyb.verification_rejected",
          fixable: false,
        },
      ]);
    },
  );

  it("does not advertise corrections without confirmation", () => {
    const result = toKybMerchantReasons(
      actionRequired(["name_mismatch", "document_invalid"]),
    );

    expect(result).toEqual([pendingMessage]);
  });

  it("marks only the confirmed correction as fixable", () => {
    const result = toKybMerchantReasons(
      actionRequired(["name_mismatch", "document_invalid"]),
      ["name_mismatch"],
    );

    expect(result).toEqual([
      {
        messageKey: "kyb.update_company_name",
        fixable: true,
      },
      pendingMessage,
    ]);
  });

  it.each([
    "missing_information",
    "sanctions_possible_match",
    "pep_match",
  ] as const)(
    "keeps %s neutral even when supplied as a confirmed correction",
    (reason) => {
      const result = toKybMerchantReasons(
        actionRequired([reason]),
        [reason],
      );

      expect(result).toEqual([pendingMessage]);
    },
  );

  it("collapses duplicate corrections and screening messages", () => {
    const result = toKybMerchantReasons(
      actionRequired([
        "name_mismatch",
        "name_mismatch",
        "sanctions_possible_match",
        "pep_match",
        "missing_information",
      ]),
      ["name_mismatch"],
    );

    expect(result).toEqual([
      {
        messageKey: "kyb.update_company_name",
        fixable: true,
      },
      pendingMessage,
    ]);
  });

  it("does not invent a correction absent from the decision", () => {
    const result = toKybMerchantReasons(
      actionRequired(["pep_match"]),
      ["name_mismatch"],
    );

    expect(result).toEqual([pendingMessage]);
  });
});