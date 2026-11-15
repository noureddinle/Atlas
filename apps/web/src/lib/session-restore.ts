import { getBrowserSession } from "../api/auth.js";
import type { ApiClient } from "../api/client.js";
import type { SessionStore } from "./session.js";

/** A slow bootstrap cannot replace a login or revive a locally ended session. */
export async function restoreBrowserSession(
  client: ApiClient,
  sessions: SessionStore,
  signal: AbortSignal,
): Promise<void> {
  const revision = sessions.revision();
  if (sessions.getSnapshot().sessionId !== null || signal.aborted) return;
  const { session, csrfToken } = await getBrowserSession(client, { signal });
  if (signal.aborted || sessions.revision() !== revision) return;
  sessions.establish({ sessionId: session.id, csrfToken });
}
