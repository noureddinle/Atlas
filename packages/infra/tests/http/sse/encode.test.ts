import { describe, expect, it } from "vitest";
import { encodeSseMessage } from "../../../src/http/sse/encode.js";

describe("SSE frame encoding", () => {
  it("preserves Unicode and embedded newlines inside a single JSON event", () => {
    const data = { text: "سلام\nBonjour\r\nevent: forged" };
    const frame = encodeSseMessage({
      event: "assistant.job.snapshot",
      id: "revision-1",
      retryMs: 0,
      data,
    });
    const text = frame.toString("utf8");
    expect(text).toMatch(/^event: assistant\.job\.snapshot\nid: revision-1\nretry: 0\ndata: /);
    expect(text.endsWith("\n\n")).toBe(true);
    expect(text.split("\n").filter((line) => line.startsWith("event:"))).toHaveLength(1);
    expect(
      JSON.parse(
        text
          .split("\n")
          .find((line) => line.startsWith("data: "))
          ?.slice(6) ?? "",
      ),
    ).toEqual(data);
  });

  it.each([
    ["event", "\n"],
    ["event", "\r"],
    ["event", "\0"],
    ["id", "\n"],
    ["id", "\r"],
    ["id", "\0"],
  ] as const)("rejects line/control injection in %s", (field, control) => {
    expect(() => encodeSseMessage({ data: {}, [field]: `safe${control}data: forged` })).toThrow();
  });

  it("measures the complete UTF-8 frame rather than character count", () => {
    const message = { data: { text: "سلام🙂" } };
    const frame = encodeSseMessage(message);
    expect(frame.length).toBeGreaterThan(frame.toString("utf8").length);
    expect(encodeSseMessage(message, frame.length)).toEqual(frame);
    expect(() => encodeSseMessage(message, frame.length - 1)).toThrow(/size limit/);
  });

  it.each([undefined, 1n, () => "private"])(
    "rejects data without a JSON representation",
    (data) => {
      expect(() => encodeSseMessage({ data })).toThrow(/JSON-serializable/);
    },
  );

  it("rejects cycles without exposing their contents in the error", () => {
    const data: { private: string; self?: unknown } = { private: "synthetic-secret" };
    data.self = data;
    expect(() => encodeSseMessage({ data })).toThrow("SSE data must be JSON-serializable");
  });

  it.each([-1, 0.5, Number.POSITIVE_INFINITY])("rejects an invalid retry delay %s", (retryMs) => {
    expect(() => encodeSseMessage({ data: {}, retryMs })).toThrow();
  });
});
