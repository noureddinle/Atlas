import type { AssistantJobFailureCode } from "@software/contract";
import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";

export type StoredAssistantJob = Selectable<Database["assistant_jobs"]>;

export interface AssistantJobTarget {
  merchant_id: string;
  mode: "test" | "live";
  assistant_job_id: string;
}

export interface CreateAssistantJobInput extends AssistantJobTarget {
  user_id: string;
  session_id: string;
  request_encrypted: string;
}

export interface AssistantJobLease extends AssistantJobTarget {
  lease_token: string;
}

export interface AssistantJobFailureInput extends AssistantJobLease {
  failure_code: AssistantJobFailureCode;
  retry: boolean;
}
