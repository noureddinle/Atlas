import {
  type KybPolicy,
  type ProcessVerificationCasePayload,
  UNKNOWN_KYB_FACTS,
} from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";
import {
  acknowledgeVerificationWebhook,
  claimVerificationCase,
  type DatabaseClient,
  findCaseKybDecision,
  findVerificationCaseById,
  findVerificationWebhookEvent,
  recordVerificationCaseLink,
  recordVerificationCaseResult,
  releaseVerificationCase,
  withTransaction,
} from "@software/db";
import { type VerificationProvider, VerificationProviderError } from "@software/gateways";
import { createVerificationLinkEncryption } from "@software/infra";
import { decideKyb, KYB_RULESET_VERSION } from "../kyb/decide.js";
import { getKybPolicy } from "../kyb/policy.js";

export interface VerificationCasesProcessorOptions {
  db: DatabaseClient;
  encryption: FieldEncryptor;
  provider?: VerificationProvider;
  kybPolicy?: KybPolicy;
}

export function createVerificationCasesProcessor({
  db,
  encryption,
  provider,
  kybPolicy,
}: VerificationCasesProcessorOptions) {
  const links = createVerificationLinkEncryption(encryption);
  async function process(payload: ProcessVerificationCasePayload, signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (!provider) throw new VerificationProviderError("unavailable");
    const target = { merchant_id: payload.merchantId, verification_id: payload.verificationId };
    if (payload.webhookEventId) {
      const event = await findVerificationWebhookEvent(db, {
        ...target,
        event_id: payload.webhookEventId,
      });
      if (!event) throw new VerificationProviderError("invalid_response");
      if (event.processed_at) return "already_processed";
    }
    const current = await findVerificationCaseById(db, target);
    if (!current) return "missing";
    if (payload.operation === "dispatch" && !["pending", "in_review"].includes(current.status))
      return "already_final";
    if (
      current.provider_code !== provider.code ||
      current.provider_environment !== provider.environment
    )
      throw new VerificationProviderError("invalid_response");
    if (
      payload.operation === "renew" &&
      (payload.linkRequestId !== current.link_request_id ||
        payload.linkRequestId === current.link_completed_request_id)
    )
      return "renewal_already_handled";
    if (
      payload.operation === "sync" &&
      current.link_request_id !== current.link_completed_request_id
    )
      throw new VerificationProviderError("recovery_pending");
    if (payload.operation === "dispatch" && current.submitted_at !== null) return "submitted";
    const claim = await withTransaction(db, (trx) => claimVerificationCase(trx, target));
    if (!claim) throw new VerificationProviderError("recovery_pending");
    const { verification, lease } = claim;
    try {
      signal?.throwIfAborted();
      if (payload.operation !== "sync") {
        const link =
          payload.operation === "renew"
            ? await provider.renewHostedLink(verification.id, verification.kind, signal)
            : claim.recovery_required
              ? await provider.recoverHostedLink(verification.id, verification.kind, signal)
              : await provider.createHostedLink(verification.id, verification.kind, signal);
        if (!link) throw new VerificationProviderError("recovery_pending");
        if (link.expiresAt.getTime() <= Date.now())
          throw new VerificationProviderError("invalid_response");
        const hosted_url_encrypted = await links.encrypt(verification, link.hostedUrl);
        signal?.throwIfAborted();
        const recorded = await withTransaction(db, (trx) =>
          recordVerificationCaseLink(trx, {
            ...lease,
            hosted_url_encrypted,
            hosted_url_expires_at: link.expiresAt,
            ...(payload.linkRequestId ? { link_request_id: payload.linkRequestId } : {}),
          }),
        );
        if (!recorded) throw new VerificationProviderError("recovery_pending");
        return "submitted";
      }
      const evidence = await provider.getEvidence(verification.id, verification.kind, signal);
      signal?.throwIfAborted();
      if (evidence.refId !== verification.id)
        throw new VerificationProviderError("invalid_response");
      if (evidence.status === null) throw new VerificationProviderError("invalid_response");
      const facts = evidence.facts ?? { ...UNKNOWN_KYB_FACTS };
      const policy =
        verification.kind === "kyb" && ["completed", "rejected"].includes(evidence.status)
          ? getKybPolicy(verification.provider_environment, kybPolicy)
          : undefined;
      const kyb =
        policy !== undefined
          ? {
              facts,
              policy,
              fixableReasons: evidence.fixableReasons,
              decision:
                evidence.status === "rejected"
                  ? {
                      decision: "rejected" as const,
                      reasons: ["provider_rejected" as const],
                      rulesetVersion: KYB_RULESET_VERSION,
                      policyVersion: policy.policyVersion,
                    }
                  : decideKyb(facts, policy),
            }
          : undefined;
      await withTransaction(db, async (trx) => {
        // No manual override exists publicly. A persisted authorized override is still respected.
        const previous =
          verification.kind === "kyb" ? await findCaseKybDecision(trx, target) : undefined;
        if (previous && previous.decided_by !== "system")
          throw new VerificationProviderError("unavailable");
        const applied = await recordVerificationCaseResult(trx, {
          ...lease,
          provider_status: evidence.providerStatus,
          status: evidence.status as NonNullable<typeof evidence.status>,
          ...(kyb ? { kyb } : {}),
        });
        if (!applied) throw new VerificationProviderError("recovery_pending");
        if (payload.webhookEventId)
          await acknowledgeVerificationWebhook(trx, {
            ...target,
            event_id: payload.webhookEventId,
          });
      });
      return evidence.status;
    } catch (error) {
      // Release only our own still-current lease. A newer worker keeps its ownership.
      await withTransaction(db, (trx) => releaseVerificationCase(trx, lease));
      signal?.throwIfAborted();
      throw error;
    }
  }
  return { process };
}
