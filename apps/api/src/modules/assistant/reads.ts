import type { AssistantJobResponse } from "@software/contract";
import { AssistantJobParamsSchema, assistantContract } from "@software/contract";
import type { DatabaseClient } from "@software/db";
import { findActiveUserSessionById, findUserAssistantJob } from "@software/db";
import type { AssistantJobEncryption } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeMerchantRead } from "../../middleware/index.js";
import { requireAssistantSessionActor } from "./access.js";
import { createAssistantJobMapper } from "./mappers.js";

export interface AssistantReadServiceOptions {
  db: DatabaseClient;
  encryption: AssistantJobEncryption;
}

export function createAssistantReadService({ db, encryption }: AssistantReadServiceOptions) {
  const toJobDto = createAssistantJobMapper(encryption);

  async function getJob(
    context: AuthContext | null,
    assistantJobId: string,
  ): Promise<AssistantJobResponse> {
    const access = requireAssistantSessionActor(context);
    await authorizeMerchantRead(db, access, assistantContract.getJob.config.access);
    const { user, session } = access.principal;
    if (!(await findActiveUserSessionById(db, user.id, session.id))) {
      throw new AppError("unauthorized", "Authentication failed.");
    }
    const params = AssistantJobParamsSchema.safeParse({
      merchantId: access.scope.merchant_id,
      mode: access.scope.mode,
      assistantJobId,
    });
    if (!params.success)
      throw new AppError("validation_error", "Invalid assistant job identifier.");
    const job = await findUserAssistantJob(db, {
      ...access.scope,
      assistant_job_id: params.data.assistantJobId.toLowerCase(),
      user_id: user.id,
    });
    if (!job) throw new AppError("not_found", "Assistant job not found.");
    return { job: await toJobDto(job) };
  }

  return { getJob };
}

export type AssistantReadService = ReturnType<typeof createAssistantReadService>;
