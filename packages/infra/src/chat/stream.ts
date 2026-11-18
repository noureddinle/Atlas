import { type ChatGenerationEvent, ChatGenerationEventSchema } from "@software/contract";

const MAX_FRAME_CHARS = 256 * 1024;
const MAX_STREAM_BYTES = 4 * 1024 * 1024;

export async function* readChatGenerationEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<ChatGenerationEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });

  let streamBytes = 0;
  let frameChars = 0;
  let line = "";
  let eventName = "";
  let dataLines: string[] = [];
  let skipLf = false;

  function finishLine(): ChatGenerationEvent | undefined {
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

      let event: ChatGenerationEvent;

      try {
        event = ChatGenerationEventSchema.parse(JSON.parse(data));
      } catch {
        throw new Error("Invalid chat stream event.");
      }

      if (event.type !== name) {
        throw new Error("Chat stream event type mismatch.");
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

  function* parseText(text: string): Generator<ChatGenerationEvent> {
    for (const character of text) {
      if (skipLf) {
        skipLf = false;
        if (character === "\n") continue;
      }

      frameChars += character.length;

      if (frameChars > MAX_FRAME_CHARS) {
        throw new Error("Chat stream frame exceeds the size limit.");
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
          throw new Error("Chat stream exceeds the size limit.");
        }
      }

      const text = done ? decoder.decode() : decoder.decode(value, { stream: true });

      for (const event of parseText(text)) {
        yield event;

        if (event.type !== "chat.reply.delta") return;
      }

      if (done) {
        throw new Error("Chat stream ended before a terminal event.");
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
