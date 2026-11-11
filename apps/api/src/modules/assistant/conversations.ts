import {
  type AssistantChatBody,
  AssistantChatBodySchema,
  type AssistantChatResponse,
  LocaleSchema,
  type VoiceTokenResponse,
} from "@software/contract";
import { AppError } from "@software/shared";
import type { AssistantClient } from "../../clients/index.js";
import { type AuthContext, requireSessionPrincipal } from "../../middleware/index.js";
import type { AssistantAccess } from "./access.js";

export interface AssistantConversationsOptions {
  client: AssistantClient;
  access: Pick<AssistantAccess, "issueScope">;
}

export function createAssistantConversations({ client, access }: AssistantConversationsOptions) {
  function preferredLocale(context: AuthContext | null) {
    const { user } = requireSessionPrincipal(context);
    return LocaleSchema.parse(user.preferred_lang);
  }

  async function chat(
    context: AuthContext | null,
    body: AssistantChatBody,
    signal?: AbortSignal,
  ): Promise<AssistantChatResponse> {
    const parsed = AssistantChatBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid assistant message.");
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

export type AssistantConversations = ReturnType<typeof createAssistantConversations>;
