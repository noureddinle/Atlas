import type {
  FastifyPluginAsyncZod,
} from "@fastify/type-provider-zod";
import { usersContract } from "@software/contract";
import type {
  SessionAuthenticator,
} from "../auth/authentication.js";
import { createUsersHandlers } from "./handlers.js";
import type { UsersService } from "./service.js";

export interface UsersRoutesOptions {
  service: UsersService;
  auth: SessionAuthenticator;
}

export const usersRoutes:
  FastifyPluginAsyncZod<UsersRoutesOptions> = async (
    app,
    { service, auth },
  ) => {
    const handlers = createUsersHandlers(service, auth);

    app.route({
      ...usersContract.current,
      handler: handlers.current,
    });

    app.route({
      ...usersContract.updateProfile,
      handler: handlers.updateProfile,
    });
  };