import {
  type AssistantGrantChannel,
  type AssistantGrantScope,
  type AssistantReadTool,
  type AssistantScope,
  AssistantScopeSchema,
  AuthorizationHeadersSchema,
  assistantContract,
  voiceContract,
} from "@software/contract";
import { type DatabaseClient, findActiveUserSessionById, findUserById } from "@software/db";
import { AppError } from "@software/shared";
import {
  type AuthContext,
  createAuthorization,
  requireMerchantActor,
} from "../../middleware/index.js";
import type { AssistantGrants } from "./grants.js";

export interface AssistantAccessOptions {
  db: DatabaseClient;
  grants: AssistantGrants;
}

function authenticationFailed(): AppError {
  return new AppError("unauthorized", "Authentication failed.");
}

export function requireAssistantSessionActor(context: AuthContext | null) {
  const access = requireMerchantActor(context);
  if (access.principal.kind !== "session") {
    throw new AppError("forbidden", "A merchant user session is required.");
  }
  return { ...access, principal: access.principal };
}

export function createAssistantAccess({ db, grants }: AssistantAccessOptions) {
  const authorize = createAuthorization(db);

  const policies = {
    chat: assistantContract.chat.config.access,
    voice: voiceContract.createToken.config.access,
  };

  async function restoreContext(
    scope: AssistantGrantScope,
    channel: AssistantGrantChannel,
  ): Promise<AuthContext> {
    const [user, session] = await Promise.all([
      findUserById(db, scope.userId),
      findActiveUserSessionById(db, scope.userId, scope.sessionId),
    ]);

    if (!user || !session) {
      throw authenticationFailed();
    }

    try {
      const context = await authorize({ kind: "session", user, session }, policies[channel], {
        merchantId: scope.merchantId,
        mode: scope.mode,
      });

      if (!context) throw authenticationFailed();

      return context;
    } catch (error) {
      if (error instanceof AppError && error.code === "not_found") {
        throw new AppError("forbidden", "Merchant access is no longer available.");
      }

      throw error;
    }
  }

  async function issueScope(
    context: AuthContext | null,
    channel: AssistantGrantChannel,
  ): Promise<AssistantScope> {
    const access = requireMerchantActor(context);

    if (access.principal.kind !== "session") {
      throw new AppError("forbidden", "A merchant user session is required.");
    }

    const scope: AssistantGrantScope = {
      userId: access.principal.user.id,
      sessionId: access.principal.session.id,
      merchantId: access.scope.merchant_id,
      mode: access.scope.mode,
    };

    await restoreContext(scope, channel);

    return AssistantScopeSchema.parse({
      userId: scope.userId,
      merchantId: scope.merchantId,
      mode: scope.mode,
      toolToken: grants.issue(scope, channel),
    });
  }

  async function authenticateTool(headers: unknown, tool: AssistantReadTool): Promise<AuthContext> {
    const parsed = AuthorizationHeadersSchema.safeParse(headers);

    if (!parsed.success || !parsed.data.authorization) throw authenticationFailed();

    const claims = grants.verify(parsed.data.authorization.slice("Bearer ".length));

    if (!claims.tools.includes(tool)) {
      throw new AppError("forbidden", "This assistant grant does not permit that tool.");
    }

    return restoreContext(claims, claims.channel);
  }

  return { issueScope, authenticateTool };
}

export type AssistantAccess = ReturnType<typeof createAssistantAccess>;
