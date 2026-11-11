import { AssistantToolCallSchema, type AssistantToolResult } from "@software/contract";
import { AppError } from "@software/shared";
import type { AssistantAccess } from "./access.js";
import type { AssistantToolsService } from "./tools.js";

export interface AssistantToolCallsOptions {
  access: Pick<AssistantAccess, "authenticateTool">;
  tools: Pick<AssistantToolsService, "execute">;
}

export function createAssistantToolCalls({ access, tools }: AssistantToolCallsOptions) {
  async function executeTool(headers: unknown, input: unknown): Promise<AssistantToolResult> {
    const parsed = AssistantToolCallSchema.safeParse(input);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid assistant tool call.");
    }

    const context = await access.authenticateTool(headers, parsed.data.name);

    return tools.execute(context, parsed.data);
  }

  return { executeTool };
}

export type AssistantToolCalls = ReturnType<typeof createAssistantToolCalls>;
