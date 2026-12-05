import { z } from "zod";

export const eventBusEnvSchema = z.object({
  EVENT_BUS_TOPIC: z
    .string()
    .regex(
      /^projects\/[a-z][a-z0-9-]{4,28}[a-z0-9]\/topics\/[A-Za-z][\w.~+%-]{2,254}$/,
      "Must be a full Pub/Sub topic name: projects/{project}/topics/{topic}",
    ),
});

export type EventBusConfig = z.infer<typeof eventBusEnvSchema>;
