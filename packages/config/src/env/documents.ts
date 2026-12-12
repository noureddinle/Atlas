import { z } from "zod";

const documentsEnvSchema = z.object({
  INTELLIGENCE_SERVICE_URL: z
    .url({ protocol: /^https?$/ })
    .max(2048)
    .refine((value) => {
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      return !url.username && !url.password && !url.search && !url.hash;
    }, "Must be an HTTP(S) URL without credentials, a query or a fragment"),
  INTELLIGENCE_SERVICE_SECRET: z
    .string()
    .regex(/^[!-~]{32,256}$/, "Must contain 32–256 printable ASCII characters without spaces"),
  INTELLIGENCE_EMBEDDING_MODEL: z.string().trim().min(1).max(256).optional(),
});

export type DocumentsConfig = z.infer<typeof documentsEnvSchema>;

export function getDocumentsConfig(
  env: NodeJS.ProcessEnv = process.env,
): DocumentsConfig | undefined {
  if (env.INTELLIGENCE_SERVICE_URL === undefined && env.INTELLIGENCE_SERVICE_SECRET === undefined) {
    return undefined;
  }

  const result = documentsEnvSchema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `  ${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`Invalid documents environment:\n${issues.join("\n")}`);
  }

  return result.data;
}
