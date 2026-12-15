import { parse } from "node:querystring";
import { type McpReadScope, McpReadScopeSchema } from "@atlas/contract";
import type { FastifyInstance } from "fastify";

/** OAuth treats a parameter without a value as missing. */
export function withoutEmpty<T extends object>(parameters: T): T {
  return Object.fromEntries(Object.entries(parameters).filter(([, value]) => value !== "")) as T;
}

/** OAuth clients send forms. Repeated parameters become arrays, which the contract refuses. */
export function registerFormBodyParser(app: FastifyInstance): void {
  app.removeAllContentTypeParsers();

  app.addContentTypeParser<string>(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_request, body, done) => done(null, withoutEmpty(parse(body))),
  );
}

/** Every scope when none is named, or undefined when one is unknown. */
export function parseScopes(scope: string | undefined): McpReadScope[] | undefined {
  if (scope === undefined) return McpReadScopeSchema.options;

  const parsed = McpReadScopeSchema.array().safeParse([...new Set(scope.split(" "))]);
  return parsed.data;
}
