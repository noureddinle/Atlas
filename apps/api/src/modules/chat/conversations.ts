import {
  type ChatBody,
  ChatBodySchema,
  type ChatResponse,
  LocaleSchema,
  type VoiceTokenResponse,
} from "@software/contract";
import { AppError } from "@software/shared";
import type { ChatClient } from "../../clients/index.js";
import { type AuthContext, requireSessionPrincipal } from "../../middleware/index.js";
import type { ChatAccess } from "./access.js";

export interface ChatConversationsOptions {
  client: ChatClient;
  access: Pick<ChatAccess, "issueScope">;
}

export function createChatConversations({ client, access }: ChatConversationsOptions) {
  function preferredLocale(context: AuthContext | null) {
    const { user } = requireSessionPrincipal(context);
    return LocaleSchema.parse(user.preferred_lang);
  }

  async function chat(
    context: AuthContext | null,
    body: ChatBody,
    signal?: AbortSignal,
  ): Promise<ChatResponse> {
    const parsed = ChatBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid chat message.");
    }

    const scope = await access.issueScope(context, "chat");

    return client.chat(
      scope,
      {
        ...parsed.data,
        locale: parsed.data.locale ?? preferredLocale(context),
      },
      signal,
    );
  }

  async function createVoiceToken(
    context: AuthContext | null,
    signal?: AbortSignal,
  ): Promise<VoiceTokenResponse> {
    const scope = await access.issueScope(context, "voice");

    return client.createVoiceToken(scope, preferredLocale(context), signal);
  }

  return { chat, createVoiceToken };
}

export type ChatConversations = ReturnType<typeof createChatConversations>;
