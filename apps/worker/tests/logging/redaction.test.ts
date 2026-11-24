import { logRedaction } from "@atlas/config";
import pino from "pino";
import { describe, expect, it } from "vitest";

const secrets = {
  R2_ACCESS_KEY_ID: "synthetic-env-access-key",
  R2_SECRET_ACCESS_KEY: "synthetic-env-secret-key",
  accessKeyId: "synthetic-sdk-access-key",
  secretAccessKey: "synthetic-sdk-secret-key",
};

function capture() {
  const lines: string[] = [];
  const logger = pino(
    { redact: logRedaction },
    {
      write: (line) => {
        lines.push(line);
      },
    },
  );
  return {
    logger,
    entry: () => JSON.parse(lines.join("")),
    output: () => lines.join(""),
  };
}

describe("shared storage credential log redaction", () => {
  it("redacts environment and SDK credentials at the root while keeping useful context", () => {
    const { logger, entry, output } = capture();
    logger.info({ ...secrets, fileId: "synthetic-file-id", sizeBytes: 123 }, "Storage request");
    expect(entry()).toMatchObject({
      R2_ACCESS_KEY_ID: "[REDACTED]",
      R2_SECRET_ACCESS_KEY: "[REDACTED]",
      accessKeyId: "[REDACTED]",
      secretAccessKey: "[REDACTED]",
      fileId: "synthetic-file-id",
      sizeBytes: 123,
    });
    for (const secret of Object.values(secrets)) expect(output()).not.toContain(secret);
  });

  it("redacts credentials inside a configuration or adapter object", () => {
    const { logger, entry, output } = capture();
    logger.info({ config: { ...secrets }, storage: { ...secrets } }, "Storage request");
    for (const object of [entry().config, entry().storage]) {
      expect(object).toEqual({
        R2_ACCESS_KEY_ID: "[REDACTED]",
        R2_SECRET_ACCESS_KEY: "[REDACTED]",
        accessKeyId: "[REDACTED]",
        secretAccessKey: "[REDACTED]",
      });
    }
    for (const secret of Object.values(secrets)) expect(output()).not.toContain(secret);
  });

  it("also protects credentials supplied as child logger bindings", () => {
    const { logger, entry, output } = capture();
    logger.child({ ...secrets, component: "storage" }).info("Storage request");
    expect(entry()).toMatchObject({
      R2_ACCESS_KEY_ID: "[REDACTED]",
      R2_SECRET_ACCESS_KEY: "[REDACTED]",
      accessKeyId: "[REDACTED]",
      secretAccessKey: "[REDACTED]",
      component: "storage",
    });
    for (const secret of Object.values(secrets)) expect(output()).not.toContain(secret);
  });

  it("preserves protection for existing credentials, authorization and request bodies", () => {
    const { logger, entry, output } = capture();
    logger.info(
      {
        credentials: { ...secrets },
        storage: { credentials: { ...secrets } },
        authorization: "synthetic-bearer-token",
        req: { body: { secret: "synthetic-request-secret" } },
      },
      "Storage request",
    );
    expect(entry()).toMatchObject({
      credentials: "[REDACTED]",
      storage: { credentials: "[REDACTED]" },
      authorization: "[REDACTED]",
      req: { body: "[REDACTED]" },
    });
    for (const secret of [
      ...Object.values(secrets),
      "synthetic-bearer-token",
      "synthetic-request-secret",
    ]) {
      expect(output()).not.toContain(secret);
    }
  });
});
