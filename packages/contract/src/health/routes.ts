import { errorResponseSchema } from "../common/errors.js";
import { HealthResponseSchema } from "./responses.js";

export const healthContract = {
  liveness: {
    method: "GET",
    url: "/health",
    schema: {
      response: { 200: HealthResponseSchema, 500: errorResponseSchema("internal_error") },
    },
  },
  database: {
    method: "GET",
    url: "/health/db",
    schema: {
      response: {
        200: HealthResponseSchema,
        500: errorResponseSchema("internal_error"),
        503: errorResponseSchema("database_unavailable"),
      },
    },
  },
  readiness: {
    method: "GET",
    url: "/health/ready",
    schema: {
      response: {
        200: HealthResponseSchema,
        500: errorResponseSchema("internal_error"),
        503: errorResponseSchema("service_unavailable"),
      },
    },
  },
} as const;
