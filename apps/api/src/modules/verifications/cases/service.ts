import { createHash, randomUUID } from "node:crypto";
import {
  AcceptedVerificationCaseResponseSchema,
  HostedVerificationCaseResponseSchema,
  KybActionRequiredReasonCodeSchema,
  KybDecisionResultSchema,
  type ProcessVerificationCasePayload,
  type StartVerificationCaseBody,
  StartVerificationCaseBodySchema,
  UuidSchema,
  verificationCasesContract,
} from "@atlas/contract";
import type { FieldEncryptor } from "@atlas/crypto";
import {
  appendAuditLog,
  createVerificationCase,
  type DatabaseClient,
  type DatabaseTransaction,
  findActiveUserSessionById,
  findCaseKybDecision,
  findLatestVerificationCase,
  findVerificationCaseById,
  findVerificationCaseLink,
  findVerificationWebhookTarget,
  insertVerificationWebhookEvent,
  requestVerificationCaseLink,
  type VerificationCase,
  withTransaction,
} from "@atlas/db";
import type { VerificationProvider, VerificationWebhook } from "@atlas/gateways";
import { createVerificationLinkEncryption, type ResourceChangeSource } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../../idempotency/index.js";
import type { AuthContext } from "../../auth/identity/index.js";
import { lockMerchantAccess } from "../../merchants/access/index.js";
import { toKybMerchantReasons } from "../kyb/mappers.js";
import { requireVerificationCaseActor } from "./access.js";
import { createVerificationCaseStreamService } from "./stream.js";

export interface VerificationCasesServiceOptions {
  db: DatabaseClient;
  encryption: FieldEncryptor;
  provider?: VerificationProvider;
  changes?: ResourceChangeSource;
  enqueue(trx: DatabaseTransaction, payload: ProcessVerificationCasePayload): Promise<void>;
}
const roles = ["owner", "admin"] as const;
function decisionDto(d: NonNullable<Awaited<ReturnType<typeof findCaseKybDecision>>>) {
  return KybDecisionResultSchema.parse({
    decision: d.decision,
    reasons: d.reasons,
    rulesetVersion: d.ruleset_version,
    policyVersion: d.policy_version,
  });
}
function safeReasons(d: NonNullable<Awaited<ReturnType<typeof findCaseKybDecision>>>) {
  const fixable = KybActionRequiredReasonCodeSchema.array().parse(d.merchant_fixable_reasons);
  return toKybMerchantReasons(decisionDto(d), fixable);
}

export function createVerificationCasesService({
  db,
  encryption,
  provider,
  enqueue,
  changes,
}: VerificationCasesServiceOptions) {
  const links = createVerificationLinkEncryption(encryption);
  function configured() {
    if (!provider)
      throw new AppError("service_unavailable", "Hosted verification is not configured.");
    return provider;
  }
  function personal(c: VerificationCase, userId: string) {
    if (c.kind === "kyc" && c.subject_user_id !== userId)
      throw new AppError("not_found", "Verification case not found.");
  }
  async function start(context: AuthContext | null, body: StartVerificationCaseBody, key: string) {
    const actor = requireVerificationCaseActor(context);
    const p = configured();
    const parsed = StartVerificationCaseBodySchema.parse(body);
    const route = verificationCasesContract.start;
    return executeIdempotently({
      db,
      scope: { user_id: actor.userId },
      key,
      method: route.method,
      path: route.url.replace(":merchantId", actor.merchantId),
      body: parsed,
      responseCode: 202,
      responseSchema: AcceptedVerificationCaseResponseSchema,
      authorize: async (trx) => {
        await lockMerchantAccess(trx, actor.userId, actor.merchantId, roles);
      },
      execute: async (trx) => {
        const scope = {
          merchant_id: actor.merchantId,
          kind: parsed.kind,
          provider_environment: p.environment,
          ...(parsed.kind === "kyc" ? { subject_user_id: actor.userId } : {}),
        };
        const latest = await findLatestVerificationCase(trx, scope);
        if (latest?.provider_code === p.code) return { verificationId: latest.id };
        const verification = await createVerificationCase(trx, {
          ...scope,
          verification_id: randomUUID(),
          provider_code: p.code,
        });
        if (!verification) throw new AppError("not_found", "Merchant not found.");
        await enqueue(trx, {
          version: 1,
          merchantId: actor.merchantId,
          verificationId: verification.id,
          operation: "dispatch",
        });
        await appendAuditLog(trx, {
          merchant_id: actor.merchantId,
          actor: { kind: "user", id: actor.userId },
          action: "verification.created",
          target: { kind: "verification", id: verification.id },
        });
        return { verificationId: verification.id };
      },
    });
  }
  async function get(context: AuthContext | null, id: string) {
    const actor = requireVerificationCaseActor(context);
    return withTransaction(db, async (trx) => {
      await lockMerchantAccess(trx, actor.userId, actor.merchantId, roles);
      const c = await findVerificationCaseById(trx, {
        merchant_id: actor.merchantId,
        verification_id: UuidSchema.parse(id),
      });
      if (!c) throw new AppError("not_found", "Verification case not found.");
      personal(c, actor.userId);
      const link = await findVerificationCaseLink(trx, {
        merchant_id: actor.merchantId,
        verification_id: c.id,
      });
      const url = link?.hosted_url_encrypted
        ? await links.decrypt(c, link.hosted_url_encrypted)
        : null;
      return HostedVerificationCaseResponseSchema.parse({
        verification: {
          id: c.id,
          kind: c.kind,
          status: c.status,
          providerEnvironment: c.provider_environment,
          hostedUrl: url,
          hostedUrlExpiresAt: url ? (link?.hosted_url_expires_at?.toISOString() ?? null) : null,
          createdAt: c.created_at.toISOString(),
          updatedAt: c.updated_at.toISOString(),
        },
      });
    });
  }
  async function kyb(context: AuthContext | null) {
    const actor = requireVerificationCaseActor(context);
    const p = configured();
    return withTransaction(db, async (trx) => {
      const merchant = await lockMerchantAccess(trx, actor.userId, actor.merchantId, roles);
      const c = await findLatestVerificationCase(trx, {
        merchant_id: actor.merchantId,
        provider_environment: p.environment,
        kind: "kyb",
      });
      const d =
        c && c.provider_code === p.code && ["completed", "rejected"].includes(c.status)
          ? await findCaseKybDecision(trx, { merchant_id: actor.merchantId, verification_id: c.id })
          : undefined;
      return {
        verificationId: c?.id ?? null,
        providerEnvironment: p.environment,
        status: d ? decisionDto(d).decision : ("pending" as const),
        reasons: d ? safeReasons(d) : [],
        productionApproved: merchant.status === "approved",
      };
    });
  }
  async function resubmit(context: AuthContext | null, id: string, key: string) {
    const actor = requireVerificationCaseActor(context);
    const p = configured();
    const verificationId = UuidSchema.parse(id);
    const route = verificationCasesContract.resubmit;
    return executeIdempotently({
      db,
      scope: { user_id: actor.userId },
      key,
      method: route.method,
      path: route.url
        .replace(":merchantId", actor.merchantId)
        .replace(":verificationId", verificationId),
      body: {},
      responseCode: 202,
      responseSchema: AcceptedVerificationCaseResponseSchema,
      authorize: async (trx) => {
        await lockMerchantAccess(trx, actor.userId, actor.merchantId, roles);
      },
      execute: async (trx) => {
        const c = await findVerificationCaseById(trx, {
          merchant_id: actor.merchantId,
          verification_id: verificationId,
        });
        if (!c) throw new AppError("not_found", "Verification case not found.");
        personal(c, actor.userId);
        if (c.provider_code !== p.code || c.provider_environment !== p.environment)
          throw new AppError("conflict", "Verification provider differs from this case.");
        if (!p.supportsLinkRenewal(c.kind))
          throw new AppError(
            "service_unavailable",
            "Hosted link renewal is not supported by the configured provider.",
          );
        if (c.kind === "kyb") {
          const d = await findCaseKybDecision(trx, {
            merchant_id: actor.merchantId,
            verification_id: c.id,
          });
          if (d?.decision !== "action_required" || !safeReasons(d).some((r) => r.fixable))
            throw new AppError(
              "conflict",
              "This verification has no confirmed merchant correction.",
            );
        } else if (c.status !== "pending" && c.status !== "rejected")
          throw new AppError(
            "conflict",
            "Personal verification cannot be resubmitted in its current state.",
          );
        const requestId = randomUUID();
        const requested = await requestVerificationCaseLink(trx, {
          merchant_id: actor.merchantId,
          verification_id: c.id,
          request_id: requestId,
        });
        if (!requested)
          throw new AppError("conflict", "Another verification operation is pending.");
        await enqueue(trx, {
          version: 1,
          merchantId: actor.merchantId,
          verificationId: c.id,
          operation: "renew",
          linkRequestId: requestId,
        });
        return { verificationId: c.id };
      },
    });
  }
  async function receiveWebhook(
    body: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ) {
    const p = configured();
    let event: VerificationWebhook;
    try {
      event = p.verifyWebhook(body, headers);
    } catch {
      throw new AppError("validation_error", "Invalid verification webhook.");
    }
    const target = await findVerificationWebhookTarget(db, event.refId, p.code, p.environment);
    if (!target) throw new AppError("validation_error", "Unknown verification reference.");
    await withTransaction(db, async (trx) => {
      const c = await findVerificationCaseById(trx, {
        merchant_id: target.merchant_id,
        verification_id: target.id,
      });
      if (!c) throw new AppError("validation_error", "Unknown verification reference.");
      const stored = await insertVerificationWebhookEvent(trx, {
        verification: c,
        event_id: event.eventId,
        payload_hash: createHash("sha256").update(body).digest("hex"),
      });
      if (stored)
        await enqueue(trx, {
          version: 1,
          merchantId: c.merchant_id,
          verificationId: c.id,
          operation: "sync",
          webhookEventId: stored.id,
        });
    });
  }
  const streams = createVerificationCaseStreamService({
    get: async (context, verificationId) => {
      const principal = context?.principal;
      if (principal?.kind !== "session") {
        throw new AppError("unauthorized", "Authentication failed.");
      }
      const session = await findActiveUserSessionById(db, principal.user.id, principal.session.id);
      if (!session) {
        throw new AppError("unauthorized", "Authentication failed.");
      }
      return get(context, verificationId);
    },
    ...(changes ? { changes } : {}),
  });
  return {
    start,
    get,
    kyb,
    resubmit,
    receiveWebhook,
    stream: streams.stream,
  };
}
export type VerificationCasesService = ReturnType<typeof createVerificationCasesService>;
