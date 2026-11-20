import { usersContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createUsersHandlers } from "./handlers.js";
import type { UsersService } from "./service.js";

export interface UsersRoutesOptions {
  service: UsersService;
}

export const usersRoutes: FastifyPluginAsyncZod<UsersRoutesOptions> = async (app, { service }) => {
  const handlers = createUsersHandlers(service);

  app.route({
    ...usersContract.current,
    handler: handlers.current,
  });

  app.route({
    ...usersContract.updateProfile,
    handler: handlers.updateProfile,
  });
};
