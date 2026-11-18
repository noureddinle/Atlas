// Talks to the Ask Mizan endpoint of the Mizan API.
//
// Set NEXT_PUBLIC_MIZAN_ASK_URL to the endpoint and the chat streams real answers from it. Contract:
//   POST <url>  { mode: "test" | "live", messages: [{ role: "user" | "assistant", content: string }] }
//   → a streamed body, either plain text chunks, or Server-Sent Events whose `data:` lines are raw text
//     or JSON like { "delta": "..." } / { "text": "..." }. A `data: [DONE]` line ends the stream.
// Without it (the preview), answers are computed locally from the dashboard data, see ./answer.ts.
import type { Mode } from "@/mock/types";

export const ASK_URL = process.env.NEXT_PUBLIC_MIZAN_ASK_URL ?? "";

export interface AskTurn {
  role: "user" | "assistant";
  content: string;
}

export async function streamAsk(
  mode: Mode,
  messages: AskTurn[],
  onDelta: (text: string) => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await fetch(ASK_URL, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json", accept: "text/event-stream, text/plain" },
    body: JSON.stringify({ mode, messages }),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`ask ${res.status}`);
  const sse = (res.headers.get("content-type") ?? "").includes("event-stream");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (!sse) {
      onDelta(value);
      continue;
    }
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trimStart();
      if (data === "[DONE]") return;
      try {
        const json = JSON.parse(data) as { delta?: string; text?: string };
        onDelta(json.delta ?? json.text ?? "");
      } catch {
        onDelta(data);
      }
    }
  }
}
