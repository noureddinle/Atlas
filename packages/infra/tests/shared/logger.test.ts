import { describe, expect, it } from "vitest";
import { InfraError, PermanentJobError } from "../../src/shared/errors.js";
import { errorDiagnostic, errorFields } from "../../src/shared/logger.js";

describe("error diagnostics", () => {
  it("omits private messages, stacks, names, causes and unapproved codes", () => {
    const error = Object.assign(new Error("synthetic-private-message"), {
      name: "synthetic-private-name",
      stack: "synthetic-private-stack",
      cause: { password: "synthetic-private-password" },
      code: "synthetic-private-code",
    });
    expect(errorFields(error)).toEqual({ err: { name: "Error" } });
    expect(errorDiagnostic(error)).toEqual({ name: "Error" });
  });

  it.each(["ECONNREFUSED", "ETIMEDOUT", "23505", "P0001"])(
    "retains the approved technical code %s",
    (code) => {
      const error = Object.assign(new Error("synthetic-private-message"), { code });
      expect(errorDiagnostic(error)).toEqual({ name: "Error", code });
    },
  );

  it("retains infrastructure categories without copying their dynamic messages", () => {
    expect(errorDiagnostic(new InfraError("invalid_argument", "synthetic-private-key"))).toEqual({
      name: "InfraError",
      code: "invalid_argument",
    });
    expect(errorDiagnostic(new PermanentJobError("synthetic-private-payload"))).toEqual({
      name: "PermanentJobError",
    });
  });

  it("does not stringify arbitrary thrown values", () => {
    const value = {
      toString: () => {
        throw new Error("Must not stringify");
      },
    };
    expect(errorFields(value)).toEqual({ err: { name: "UnknownError" } });
    expect(errorFields("synthetic-private-string")).toEqual({ err: { name: "UnknownError" } });
  });

  it("does not invoke an error-code getter", () => {
    const error = new Error("synthetic-private-message");
    Object.defineProperty(error, "code", {
      get: () => {
        throw new Error("Must not read getter");
      },
    });
    expect(errorDiagnostic(error)).toEqual({ name: "Error" });
  });
});
