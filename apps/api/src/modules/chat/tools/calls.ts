import { ChatToolCallSchema, type ChatToolResult } from "@atlas/contract";
import { appendAuditLog, type DatabaseClient, withTransaction } from "@atlas/db";
import { AppError } from "@atlas/shared";
import { type ChatAccess, requireChatSessionActor } from "../access.js";
import type { ChatToolsService } from "./reads.js";

export interface ChatToolCallsOptions {
  db: DatabaseClient;
  access: Pick<ChatAccess, "authenticateTool">;
  tools: Pick<ChatToolsService, "execute">;
}

export function createChatToolCalls({ db, access, tools }: ChatToolCallsOptions) {
  async function executeTool(headers: unknown, input: unknown): Promise<ChatToolResult> {
    const parsed = ChatToolCallSchema.safeParse(input);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid chat tool call.");
    }

    const call = parsed.data;
    const context = await access.authenticateTool(headers, call.name);
    const { scope, principal } = requireChatSessionActor(context);

    await withTransaction(db, (trx) =>
      appendAuditLog(trx, {
        merchant_id: scope.merchant_id,
        actor: { kind: "system", name: "chat" },
        action: "chat.tool_called",
        target: { kind: "merchant", id: scope.merchant_id },
        metadata: {
          related_user_id: principal.user.id,
          chat_tool: call.name,
        },
      }),
    );

    return tools.execute(context, call);
  }

  return { executeTool };
}

export type ChatToolCalls = ReturnType<typeof createChatToolCalls>;
