import {
  AuthorizationHeadersSchema,
  type ChatGrantChannel,
  type ChatGrantScope,
  type ChatReadTool,
  type ChatScope,
  ChatScopeSchema,
  chatContract,
  voiceContract,
} from "@atlas/contract";
import { type DatabaseClient, findActiveUserSessionById, findUserById } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import {
  parseMerchantScope,
  requireMerchantAccess,
  requireMerchantActor,
} from "../merchants/access/index.js";
import type { ChatGrants } from "./grants.js";

export interface ChatAccessOptions {
  db: DatabaseClient;
  grants: ChatGrants;
}

function authenticationFailed(): AppError {
  return new AppError("unauthorized", "Authentication failed.");
}

export function requireChatSessionActor(context: AuthContext | null) {
  const access = requireMerchantActor(context);
  if (access.principal.kind !== "session") {
    throw new AppError("forbidden", "A merchant user session is required.");
  }
  return { ...access, principal: access.principal };
}

export function createChatAccess({ db, grants }: ChatAccessOptions) {
  const policies = {
    chat: chatContract.chat.config.access,
    voice: voiceContract.createToken.config.access,
  };

  async function restoreContext(
    scope: ChatGrantScope,
    channel: ChatGrantChannel,
  ): Promise<AuthContext> {
    const [user, session] = await Promise.all([
      findUserById(db, scope.userId),
      findActiveUserSessionById(db, scope.userId, scope.sessionId),
    ]);

    if (!user || !session) {
      throw authenticationFailed();
    }

    try {
      const merchantScope = parseMerchantScope({
        merchantId: scope.merchantId,
        mode: scope.mode,
      });
      const merchant = await requireMerchantAccess(
        db,
        user.id,
        merchantScope.merchantId,
        policies[channel].roles,
      );

      return {
        principal: { kind: "session", user, session },
        merchant: { ...merchantScope, role: merchant.membership_role },
      };
    } catch (error) {
      if (error instanceof AppError && error.code === "not_found") {
        throw new AppError("forbidden", "Merchant access is no longer available.");
      }

      throw error;
    }
  }

  async function issueScope(
    context: AuthContext | null,
    channel: ChatGrantChannel,
  ): Promise<ChatScope> {
    const access = requireMerchantActor(context);

    if (access.principal.kind !== "session") {
      throw new AppError("forbidden", "A merchant user session is required.");
    }

    const scope: ChatGrantScope = {
      userId: access.principal.user.id,
      sessionId: access.principal.session.id,
      merchantId: access.scope.merchant_id,
      mode: access.scope.mode,
    };

    await restoreContext(scope, channel);

    return ChatScopeSchema.parse({
      userId: scope.userId,
      merchantId: scope.merchantId,
      mode: scope.mode,
      toolToken: grants.issue(scope, channel),
    });
  }

  async function authenticateTool(headers: unknown, tool: ChatReadTool): Promise<AuthContext> {
    const parsed = AuthorizationHeadersSchema.safeParse(headers);

    if (!parsed.success || !parsed.data.authorization) throw authenticationFailed();

    const claims = grants.verify(parsed.data.authorization.slice("Bearer ".length));

    if (!claims.tools.includes(tool)) {
      throw new AppError("forbidden", "This chat grant does not permit that tool.");
    }

    return restoreContext(claims, claims.channel);
  }

  return { issueScope, authenticateTool };
}

export type ChatAccess = ReturnType<typeof createChatAccess>;
