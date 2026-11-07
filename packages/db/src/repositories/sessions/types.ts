import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { sessionColumns } from "./columns.js";

type SessionRow = Selectable<Database["auth_sessions"]>;

export type Session = Pick<SessionRow, (typeof sessionColumns)[number]>;

export interface CreateSessionInput {
  user_id: string;
  token_hash: Buffer;
  expected_password_hash: string;
  idle_ttl_seconds: number;
  ttl_seconds: number;
}

export interface TouchSessionInput {
  user_id: string;
  session_id: string;
  idle_ttl_seconds: number;
}

export interface ListUserSessionsInput {
  user_id: string;
  limit?: number;
  after_session_id?: string;
}

export interface SessionPage {
  items: Session[];
  next_cursor: string | null;
}
