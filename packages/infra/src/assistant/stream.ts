import {
  type AssistantGenerationEvent,
  AssistantGenerationEventSchema,
} from "@software/contract";

const MAX_FRAME_CHARS = 256 * 1024;
const MAX_STREAM_BYTES = 4 * 1024 * 1024;

export async function* readAssistantGenerationEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<AssistantGenerationEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });

  let streamBytes = 0;
  let frameChars = 0;
  let line = "";
  let eventName = "";
  let dataLines: string[] = [];
  let skipLf = false;

  function finishLine(): AssistantGenerationEvent | undefined {
    const current = line;
    line = "";

    if (current === "") {
      const name = eventName;
      const data = dataLines.join("\n");
      const hasData = dataLines.length > 0;

      eventName = "";
      dataLines = [];
      frameChars = 0;

      if (!hasData) return;

      let event: AssistantGenerationEvent;

      try {
        event = AssistantGenerationEventSchema.parse(JSON.parse(data));
      } catch {
        throw new Error("Invalid assistant stream event.");
      }

      if (event.type !== name) {
        throw new Error("Assistant stream event type mismatch.");
      }

      return event;
    }

    if (current.startsWith(":")) return;

    const colon = current.indexOf(":");
    const field = colon === -1 ? current : current.slice(0, colon);
    let value = colon === -1 ? "" : current.slice(colon + 1);

    if (value.startsWith(" ")) value = value.slice(1);

    if (field === "event") eventName = value;
    if (field === "data") dataLines.push(value);
  }

  function* parseText(text: string): Generator<AssistantGenerationEvent> {
    for (const character of text) {
      if (skipLf) {
        skipLf = false;
        if (character === "\n") continue;
      }

      frameChars += character.length;

      if (frameChars > MAX_FRAME_CHARS) {
        throw new Error("Assistant stream frame exceeds the size limit.");
      }

      if (character === "\r" || character === "\n") {
        skipLf = character === "\r";

        const event = finishLine();

        if (event) yield event;
      } else {
        line += character;
      }
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (value) {
        streamBytes += value.byteLength;

        if (streamBytes > MAX_STREAM_BYTES) {
          throw new Error("Assistant stream exceeds the size limit.");
        }
      }

      const text = done
        ? decoder.decode()
        : decoder.decode(value, { stream: true });

      for (const event of parseText(text)) {
        yield event;

        if (event.type !== "assistant.reply.delta") return;
      }

      if (done) {
        throw new Error("Assistant stream ended before a terminal event.");
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
    } finally {
      reader.releaseLock();
    }
  }
}