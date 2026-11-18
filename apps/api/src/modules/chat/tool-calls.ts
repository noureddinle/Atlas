import { ChatToolCallSchema, type ChatToolResult } from "@software/contract";
import { AppError } from "@software/shared";
import type { ChatAccess } from "./access.js";
import type { ChatToolsService } from "./tools.js";

export interface ChatToolCallsOptions {
  access: Pick<ChatAccess, "authenticateTool">;
  tools: Pick<ChatToolsService, "execute">;
}

export function createChatToolCalls({ access, tools }: ChatToolCallsOptions) {
  async function executeTool(headers: unknown, input: unknown): Promise<ChatToolResult> {
    const parsed = ChatToolCallSchema.safeParse(input);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid chat tool call.");
    }

    const context = await access.authenticateTool(headers, parsed.data.name);

    return tools.execute(context, parsed.data);
  }

  return { executeTool };
}

export type ChatToolCalls = ReturnType<typeof createChatToolCalls>;
