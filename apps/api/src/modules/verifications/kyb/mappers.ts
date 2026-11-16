import {
  type KybActionRequiredReasonCode,
  type KybDecisionResult,
  KybDecisionResultSchema,
  type KybMerchantReason,
  KybMerchantReasonSchema,
} from "@software/contract";

const PENDING_REASON = {
  messageKey: "kyb.verification_pending",
  fixable: false,
} as const;

const ACTION_MESSAGES = {
  missing_information: PENDING_REASON,
  name_mismatch: {
    messageKey: "kyb.update_company_name",
    fixable: true,
  },
  registration_mismatch: {
    messageKey: "kyb.update_registration",
    fixable: true,
  },
  owner_missing: {
    messageKey: "kyb.provide_owner_information",
    fixable: true,
  },
  owner_not_verified: {
    messageKey: "kyb.complete_owner_verification",
    fixable: true,
  },
  document_invalid: {
    messageKey: "kyb.replace_document",
    fixable: true,
  },
  sanctions_possible_match: PENDING_REASON,
  pep_match: PENDING_REASON,
  activity_needs_clarification: {
    messageKey: "kyb.clarify_activity",
    fixable: true,
  },
} satisfies Record<KybActionRequiredReasonCode, KybMerchantReason>;

export function toKybMerchantReasons(
  input: KybDecisionResult,
  confirmedFixableReasons: readonly KybActionRequiredReasonCode[] = [],
): KybMerchantReason[] {
  const result = KybDecisionResultSchema.parse(input);

  if (result.decision === "approved") {
    return [];
  }

  if (result.decision === "rejected") {
    return [
      {
        messageKey: "kyb.verification_rejected",
        fixable: false,
      },
    ];
  }

  const confirmed = new Set(confirmedFixableReasons);
  const messages = new Map<
    KybMerchantReason["messageKey"],
    KybMerchantReason
  >();

  for (const reason of result.reasons) {
    const candidate = ACTION_MESSAGES[reason];

    const message =
      candidate.fixable && confirmed.has(reason)
        ? candidate
        : PENDING_REASON;

    messages.set(
      message.messageKey,
      KybMerchantReasonSchema.parse(message),
    );
  }

  return [...messages.values()];
}