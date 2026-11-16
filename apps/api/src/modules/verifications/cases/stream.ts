import {
  type HostedVerificationCaseResponse,
  VerificationCaseSnapshotEventSchema,
  type VerificationCaseStatus,
  VerificationCaseStreamErrorEventSchema,
  type VerificationCaseStreamEvent,
} from "@software/contract";
import { type ResourceChangeSource, type ResourceChangeSubscription, sleep } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../../middleware/index.js";
import { requireVerificationCaseActor } from "./access.js";

const POLL_INTERVAL_MS = 2_000;
const NOTIFICATION_FALLBACK_MS = 15_000;

export interface VerificationCaseStreamServiceOptions {
  get(context: AuthContext | null, verificationId: string): Promise<HostedVerificationCaseResponse>;
  changes?: ResourceChangeSource;
}

function isActive(status: VerificationCaseStatus): boolean {
  return status === "pending" || status === "in_review";
}

export function createVerificationCaseStreamService({
  get,
  changes,
}: VerificationCaseStreamServiceOptions) {
  async function stream(
    context: AuthContext | null,
    verificationId: string,
    signal: AbortSignal,
  ): Promise<AsyncIterable<VerificationCaseStreamEvent>> {
    signal.throwIfAborted();

    const actor = requireVerificationCaseActor(context);

    async function read() {
      signal.throwIfAborted();
      const snapshot = await get(context, verificationId);
      signal.throwIfAborted();
      return snapshot;
    }

    const initial = await read();

    async function* events(): AsyncGenerator<VerificationCaseStreamEvent> {
      let current = initial;
      let previousSnapshot: string | undefined;
      let subscription: ResourceChangeSubscription | undefined;

      const closeSubscription = () => subscription?.close();

      try {
        signal.throwIfAborted();

        if (changes && isActive(current.verification.status)) {
          const { verification } = VerificationCaseSnapshotEventSchema.parse({
            type: "verification.case.snapshot",
            data: current,
          }).data;

          subscription = changes.subscribe({
            resource: "verification_case",
            merchantId: actor.merchantId,
            providerEnvironment: verification.providerEnvironment,
            resourceId: verification.id,
          });

          signal.addEventListener("abort", closeSubscription, { once: true });
          signal.throwIfAborted();

          current = await read();
        }

        while (!signal.aborted) {
          const snapshot = VerificationCaseSnapshotEventSchema.parse({
            type: "verification.case.snapshot",
            data: current,
          });

          const fingerprint = JSON.stringify(snapshot.data);

          if (fingerprint !== previousSnapshot) {
            previousSnapshot = fingerprint;
            yield snapshot;
          }

          signal.throwIfAborted();

          if (!isActive(snapshot.data.verification.status)) {
            return;
          }

          if (subscription) {
            await subscription.wait({
              signal,
              timeoutMs: NOTIFICATION_FALLBACK_MS,
            });
          } else {
            await sleep(POLL_INTERVAL_MS, signal);
          }

          current = await read();
        }
      } catch (error) {
        if (signal.aborted) return;

        const accessDenied =
          error instanceof AppError &&
          ["unauthorized", "forbidden", "not_found"].includes(error.code);

        yield VerificationCaseStreamErrorEventSchema.parse({
          type: "verification.case.stream.error",
          data: {
            code: accessDenied ? "access_denied" : "stream_unavailable",
          },
        });
      } finally {
        signal.removeEventListener("abort", closeSubscription);
        closeSubscription();
      }
    }

    return events();
  }

  return { stream };
}

export type VerificationCaseStreamService = ReturnType<typeof createVerificationCaseStreamService>;
