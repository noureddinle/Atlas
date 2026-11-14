import type {
  AssistantJobProgressEvent,
  AssistantJobResponse,
} from "@software/contract";
import {
  AssistantJobParamsSchema,
  AssistantJobProgressEventSchema,
  assistantContract,
} from "@software/contract";
import type { DatabaseClient, StoredAssistantJob } from "@software/db";
import {
  findActiveUserSessionById,
  findUserAssistantJob,
  hasAssistantJobLease,
} from "@software/db";
import type {
  AssistantJobEncryption,
  AssistantProgressStore,
} from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeMerchantRead } from "../../middleware/index.js";
import { requireAssistantSessionActor } from "./access.js";
import { createAssistantJobMapper } from "./mappers.js";

export interface AssistantReadServiceOptions {
  db: DatabaseClient;
  encryption: AssistantJobEncryption;
  progress?: Pick<AssistantProgressStore, "read">;
}

export interface AssistantJobStreamState {
  snapshot: AssistantJobResponse;
  progress: AssistantJobProgressEvent | null;
}

export function createAssistantReadService({
  db,
  encryption,
  progress,
}: AssistantReadServiceOptions) {
  const toJobDto = createAssistantJobMapper(encryption);

  async function loadJob(
    context: AuthContext | null,
    assistantJobId: string,
  ): Promise<StoredAssistantJob> {
    const access = requireAssistantSessionActor(context);

    await authorizeMerchantRead(
      db,
      access,
      assistantContract.getJob.config.access,
    );

    const { user, session } = access.principal;

    if (!(await findActiveUserSessionById(db, user.id, session.id))) {
      throw new AppError("unauthorized", "Authentication failed.");
    }

    const params = AssistantJobParamsSchema.safeParse({
      merchantId: access.scope.merchant_id,
      mode: access.scope.mode,
      assistantJobId,
    });

    if (!params.success) {
      throw new AppError(
        "validation_error",
        "Invalid assistant job identifier.",
      );
    }

    const job = await findUserAssistantJob(db, {
      ...access.scope,
      assistant_job_id: params.data.assistantJobId.toLowerCase(),
      user_id: user.id,
    });

    if (!job) {
      throw new AppError("not_found", "Assistant job not found.");
    }

    return job;
  }

  async function getJob(
    context: AuthContext | null,
    assistantJobId: string,
  ): Promise<AssistantJobResponse> {
    return {
      job: await toJobDto(await loadJob(context, assistantJobId)),
    };
  }

  async function getJobStreamState(
    context: AuthContext | null,
    assistantJobId: string,
    signal?: AbortSignal,
  ): Promise<AssistantJobStreamState> {
    signal?.throwIfAborted();

    const job = await loadJob(context, assistantJobId);
    signal?.throwIfAborted();

    const state: AssistantJobStreamState = {
      snapshot: { job: await toJobDto(job) },
      progress: null,
    };

    signal?.throwIfAborted();

    if (!progress || job.status !== "running" || !job.lease_token) {
      return state;
    }

    const lease = {
      merchant_id: job.merchant_id,
      mode: job.mode,
      assistant_job_id: job.id,
      lease_token: job.lease_token,
    };

    const held = await hasAssistantJobLease(db, lease);
    signal?.throwIfAborted();

    if (!held) return state;

    let cached: unknown;

    try {
      cached = await progress.read({
        merchantId: job.merchant_id,
        mode: job.mode,
        assistantJobId: job.id,
        userId: job.user_id,
        sessionId: job.session_id,
        attempt: job.attempts,
      });
    } catch {
      signal?.throwIfAborted();
      return state;
    }

    signal?.throwIfAborted();

    const parsed = AssistantJobProgressEventSchema.safeParse(cached);

    if (
      !parsed.success ||
      parsed.data.data.assistantJobId.toLowerCase() !== job.id.toLowerCase() ||
      parsed.data.data.attempt !== job.attempts
    ) {
      return state;
    }

    const stillHeld = await hasAssistantJobLease(db, lease);
    signal?.throwIfAborted();

    if (stillHeld) {
      state.progress = parsed.data;
    }

    return state;
  }

  return { getJob, getJobStreamState };
}

export type AssistantReadService = ReturnType<
  typeof createAssistantReadService
>;