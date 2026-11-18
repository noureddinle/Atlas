import type { ChatRunFailureCode } from "@software/contract";
import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";

export type StoredChatRun = Selectable<Database["chat_runs"]>;

export interface ChatRunTarget {
  merchant_id: string;
  mode: "test" | "live";
  chat_run_id: string;
}

export interface CreateChatRunInput extends ChatRunTarget {
  user_id: string;
  session_id: string;
  request_encrypted: string;
}

export interface ChatRunLease extends ChatRunTarget {
  lease_token: string;
}

export interface ChatRunFailureInput extends ChatRunLease {
  failure_code: ChatRunFailureCode;
  retry: boolean;
}
