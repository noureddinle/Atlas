import { MAX_CALLBACK_BODY_BYTES } from "@software/db";
import type { FastifyInstance } from "fastify";

export function registerCallbackBodyParser(
  app: FastifyInstance,
): void {
  app.removeAllContentTypeParsers();

  app.addContentTypeParser<Buffer>(
    [
      "application/json",
      "application/x-www-form-urlencoded",
      "text/plain",
    ],
    {
      parseAs: "buffer",
      bodyLimit: MAX_CALLBACK_BODY_BYTES,
    },
    (_request, body, done) => {
      done(null, body);
    },
  );
}