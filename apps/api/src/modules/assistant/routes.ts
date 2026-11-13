import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import {
  AssistantToolCallSchema,
  AssistantToolResultSchema,
  assistantContract,
  authenticatedErrorResponses,
  voiceContract,
} from "@software/contract";
import { createAssistantHandlers } from "./handlers.js";
import type { AssistantService } from "./service.js";

export interface AssistantRoutesOptions {
  service: AssistantService;
}

export const assistantRoutes: FastifyPluginAsyncZod<AssistantRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createAssistantHandlers(service);

  app.route({
    ...assistantContract.createJob,
    config: {
      ...assistantContract.createJob.config,
      rateLimit: { bucket: "assistant:chat" },
      cacheControl: "no-store",
    },
    bodyLimit: 128 * 1024,
    handler: handlers.createJob,
  });
  app.route({
    ...assistantContract.getJob,
    config: { ...assistantContract.getJob.config, cacheControl: "no-store" },
    handler: handlers.getJob,
  });

  app.route({
    ...assistantContract.chat,
    config: {
      ...assistantContract.chat.config,
      rateLimit: { bucket: "assistant:chat" },
    },
    bodyLimit: 128 * 1024,
    handler: handlers.chat,
  });

  app.route({
    ...voiceContract.createToken,
    config: {
      ...voiceContract.createToken.config,
      rateLimit: { bucket: "assistant:voice-token" },
    },
    bodyLimit: 4 * 1024,
    handler: handlers.createVoiceToken,
  });

  app.route({
    method: "POST",
    url: "/internal/assistant/tools",
    bodyLimit: 4 * 1024,
    config: {
      access: { kind: "public" },
      cacheControl: "no-store",
    },
    schema: {
      hide: true,
      body: AssistantToolCallSchema,
      response: {
        ...authenticatedErrorResponses,
        200: AssistantToolResultSchema,
      },
    },
    handler: handlers.executeTool,
  });
};
