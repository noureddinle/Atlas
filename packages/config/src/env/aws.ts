import { z } from "zod";

const REGION = "[a-z]{2}(?:-[a-z]+)+-\\d";

/** A region code such as eu-west-3. Terraform sets it as AWS_REGION. */
export const awsRegionSchema = z
  .string()
  .regex(new RegExp(`^${REGION}$`), "Must be an AWS region code such as eu-west-3");

/** A key ARN, not an alias: KMS reports the key ARN, and stored ciphertexts embed it. */
export const AWS_KMS_KEY_ARN_RE = new RegExp(
  `^arn:aws:kms:(${REGION}):\\d{12}:key/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$`,
);

/** A standard topic: FIFO topics need a message group the publisher does not send. */
export const AWS_SNS_TOPIC_ARN_RE = new RegExp(
  `^arn:aws:sns:(${REGION}):\\d{12}:[A-Za-z0-9_-]{1,256}$`,
);

/**
 * The regional endpoint of a standard queue. Credentials, ports, queries, fragments, other hosts
 * and plain HTTP all fail to match.
 */
export const AWS_SQS_QUEUE_URL_RE = new RegExp(
  `^https://sqs\\.(${REGION})\\.amazonaws\\.com/\\d{12}/[A-Za-z0-9_-]{1,80}$`,
);

/** The region of a resource that matched one of the patterns above. */
function awsRegionOf(resource: string): string | undefined {
  return (AWS_KMS_KEY_ARN_RE.exec(resource) ??
    AWS_SNS_TOPIC_ARN_RE.exec(resource) ??
    AWS_SQS_QUEUE_URL_RE.exec(resource))?.[1];
}

/** True when AWS_REGION is unset or the resource lives in it. */
export function inAwsRegion(region: string | undefined, resource: string | undefined): boolean {
  return region === undefined || resource === undefined || awsRegionOf(resource) === region;
}
