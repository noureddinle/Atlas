import {
  authenticatedErrorResponses,
  ChatToolCallSchema,
  ChatToolResultSchema,
  chatContract,
  chatWorkerContract,
  conflictErrorResponses,
  gatewayErrorResponses,
  voiceContract,
} from "@atlas/contract";
import { safeEqual } from "@atlas/crypto";
import { AppError } from "@atlas/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createChatHandlers } from "./handlers.js";
import type { ChatService } from "./service.js";
import type { createChatWorkerService } from "./worker.js";

export interface ChatRoutesOptions {
  service: ChatService;
  worker?: {
    service: Pick<ReturnType<typeof createChatWorkerService>, "start">;
    serviceSecret: string;
  };
}

export const chatRoutes: FastifyPluginAsyncZod<ChatRoutesOptions> = async (
  app,
  { service, worker },
) => {
  const shutdown = new AbortController();
  app.addHook("preClose", async () => {
    shutdown.abort(new Error("Chat subscriptions are shutting down"));
  });
  const handlers = createChatHandlers(service, shutdown.signal);

  app.route({
    ...chatContract.createRun,
    config: {
      ...chatContract.createRun.config,
      rateLimit: { bucket: "chat:chat" },
      cacheControl: "no-store",
    },
    bodyLimit: 128 * 1024,
    handler: handlers.createRun,
  });
  app.route({
    ...chatContract.getRun,
    config: { ...chatContract.getRun.config, cacheControl: "no-store" },
    handler: handlers.getRun,
  });

  app.route({
    ...chatContract.chat,
    config: {
      ...chatContract.chat.config,
      rateLimit: { bucket: "chat:chat" },
    },
    bodyLimit: 128 * 1024,
    handler: handlers.chat,
  });

  app.route({
    ...voiceContract.createToken,
    config: {
      ...voiceContract.createToken.config,
      rateLimit: { bucket: "chat:voice-token" },
    },
    bodyLimit: 4 * 1024,
    handler: handlers.createVoiceToken,
  });

  app.route({
    method: "POST",
    url: "/internal/chat/tools",
    bodyLimit: 4 * 1024,
    config: {
      access: { kind: "public" },
      cacheControl: "no-store",
    },
    schema: {
      hide: true,
      body: ChatToolCallSchema,
      response: {
        ...authenticatedErrorResponses,
        ...conflictErrorResponses,
        ...gatewayErrorResponses,
        200: ChatToolResultSchema,
      },
    },
    handler: handlers.executeTool,
  });

  if (worker) {
    const route = chatWorkerContract.start;
    app.route({
      ...route,
      bodyLimit: 4 * 1024,
      config: { ...route.config, cacheControl: "no-store" },
      schema: { ...route.schema, hide: true },
      onRequest: async (request) => {
        if (!safeEqual(request.headers["x-internal-secret"], worker.serviceSecret)) {
          throw new AppError("unauthorized", "Authentication failed.");
        }
      },
      handler: (request) => worker.service.start(request.body),
    });
  }

  app.route({
    ...chatContract.streamRun,
    config: {
      ...chatContract.streamRun.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "chat:stream" },
    },
    handler: handlers.streamRun,
  });

  app.route({
    ...chatContract.enableMoneyRule,
    config: { ...chatContract.enableMoneyRule.config, cacheControl: "no-store" },
    bodyLimit: 4 * 1024,
    handler: handlers.enableMoneyRule,
  });
};
