import {
  AssistantChatBodySchema,
  AssistantToolCallSchema,
  LocaleSchema,
  type AssistantChatBody,
  type AssistantChatResponse,
  type AssistantToolResult,
  type VoiceTokenResponse,
} from "@software/contract";
import { AppError } from "@software/shared";
import type { AssistantClient } from "../../clients/assistant.js";
import {
  requireSessionPrincipal,
  type AuthContext,
} from "../../middleware/index.js";
import type { AssistantAccess } from "./access.js";
import type { AssistantToolsService } from "./tools.js";

export interface AssistantServiceOptions {
  client: AssistantClient;
  access: AssistantAccess;
  tools: AssistantToolsService;
}

export function createAssistantService({
  client,
  access,
  tools,
}: AssistantServiceOptions) {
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
      throw new AppError(
        "validation_error",
        "Invalid assistant message.",
      );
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

    return client.createVoiceToken(
      scope,
      preferredLocale(context),
      signal,
    );
  }

  async function executeTool(
    headers: unknown,
    input: unknown,
  ): Promise<AssistantToolResult> {
    const parsed = AssistantToolCallSchema.safeParse(input);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid assistant tool call.",
      );
    }

    const context = await access.authenticateTool(
      headers,
      parsed.data.name,
    );

    return tools.execute(context, parsed.data);
  }

  return { chat, createVoiceToken, executeTool };
}

export type AssistantService = ReturnType<
  typeof createAssistantService
>;