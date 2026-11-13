import { randomUUID } from "node:crypto";
import type {
  AssistantJobResponse,
  CreateAssistantJobBody,
  ProcessAssistantJobPayload,
} from "@software/contract";
import {
  AssistantJobResponseSchema,
  assistantContract,
  CreateAssistantJobBodySchema,
  LocaleSchema,
} from "@software/contract";
import type { DatabaseClient, DatabaseTransaction } from "@software/db";
import { findActiveUserSessionById, insertAssistantJob } from "@software/db";
import type { AssistantJobEncryption } from "@software/infra";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeMerchantWrite } from "../../middleware/index.js";
import { requireAssistantSessionActor } from "./access.js";
import { createAssistantJobMapper } from "./mappers.js";

export interface AssistantWriteServiceOptions {
  db: DatabaseClient;
  encryption: AssistantJobEncryption;
  enqueueProcessing(trx: DatabaseTransaction, payload: ProcessAssistantJobPayload): Promise<void>;
}

export function createAssistantWriteService({
  db,
  encryption,
  enqueueProcessing,
}: AssistantWriteServiceOptions) {
  const toJobDto = createAssistantJobMapper(encryption);

  async function createJob(
    context: AuthContext | null,
    body: CreateAssistantJobBody,
    key: string,
  ): Promise<AssistantJobResponse> {
    const access = requireAssistantSessionActor(context);
    const parsed = CreateAssistantJobBodySchema.safeParse(body);
    if (!parsed.success) throw new AppError("validation_error", "Invalid assistant message.");
    const { user, session } = access.principal;
    const route = assistantContract.createJob;

    return executeIdempotently({
      db,
      scope: { user_id: user.id },
      key,
      method: route.method,
      path: route.url
        .replace(":merchantId", access.scope.merchant_id)
        .replace(":mode", access.scope.mode),
      body: parsed.data,
      responseCode: 202,
      responseSchema: AssistantJobResponseSchema,
      authorize: async (trx) => {
        await authorizeMerchantWrite(trx, access, route.config.access);
        if (!(await findActiveUserSessionById(trx, user.id, session.id))) {
          throw new AppError("unauthorized", "Authentication failed.");
        }
      },
      execute: async (trx) => {
        const id = randomUUID();
        const request = {
          ...parsed.data,
          locale: parsed.data.locale ?? LocaleSchema.parse(user.preferred_lang),
        };
        const encrypted = await encryption.encryptRequest(
          {
            merchantId: access.scope.merchant_id,
            mode: access.scope.mode,
            assistantJobId: id,
            userId: user.id,
            sessionId: session.id,
          },
          request,
        );
        const job = await insertAssistantJob(trx, {
          ...access.scope,
          assistant_job_id: id,
          user_id: user.id,
          session_id: session.id,
          request_encrypted: encrypted,
        });
        await enqueueProcessing(trx, {
          version: 1,
          merchantId: job.merchant_id,
          mode: job.mode,
          assistantJobId: job.id,
        });
        return { job: await toJobDto(job) };
      },
    });
  }

  return { createJob };
}

export type AssistantWriteService = ReturnType<typeof createAssistantWriteService>;
