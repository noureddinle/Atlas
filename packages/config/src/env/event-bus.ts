import { z } from "zod";
import { AWS_SNS_TOPIC_ARN_RE, AWS_SQS_QUEUE_URL_RE, awsRegionSchema, inAwsRegion } from "./aws.js";

/** Read by the worker, which publishes committed outbox events to the topic. */
export const eventBusEnvSchema = z
  .object({
    EVENT_BUS_TOPIC: z
      .string()
      .regex(
        AWS_SNS_TOPIC_ARN_RE,
        "Must be an SNS topic ARN: arn:aws:sns:<region>:<account-id>:<topic-name>",
      ),
    AWS_REGION: awsRegionSchema.optional(),
  })
  .refine((value) => inAwsRegion(value.AWS_REGION, value.EVENT_BUS_TOPIC), {
    path: ["EVENT_BUS_TOPIC"],
    message: "Must be a topic in AWS_REGION",
  });

export type EventBusConfig = z.infer<typeof eventBusEnvSchema>;

/** Read by the webhooks service, which consumes the topic's subscription queue. */
export const eventQueueEnvSchema = z
  .object({
    EVENT_QUEUE_URL: z
      .string()
      .regex(
        AWS_SQS_QUEUE_URL_RE,
        "Must be an SQS queue URL: https://sqs.<region>.amazonaws.com/<account-id>/<queue-name>",
      )
      .optional(),
    AWS_REGION: awsRegionSchema.optional(),
  })
  .refine((value) => inAwsRegion(value.AWS_REGION, value.EVENT_QUEUE_URL), {
    path: ["EVENT_QUEUE_URL"],
    message: "Must be a queue in AWS_REGION",
  });
