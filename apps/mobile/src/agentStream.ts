// Platform sends a single JSON data line per event. Only result commits a turn.
export async function readAgentStream(
  body: ReadableStream<Uint8Array> | null,
  signal: AbortSignal,
  preview: (text: string) => void,
) {
  if (!body) throw Error("Missing response stream");
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let answer = "";
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener("abort", cancel);
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (signal.aborted) break;
      pending += decoder.decode(value, { stream: !done });
      const lines = pending.split("\n");
      pending = done ? "" : lines.pop()!;
      for (const line of lines) {
        if (signal.aborted) throw Error("Cancelled");
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data) continue;
        const event = JSON.parse(data);
        if (event.error) throw Error("Agent stream failed");
        if (event.result) return { ...event.result, remaining: event.remaining };
        if (event.reset) {
          answer = "";
          preview(answer);
        }
        if (typeof event.text === "string") {
          answer += event.text;
          preview(answer);
        }
      }
      if (done) break;
    }
    throw Error("Incomplete response");
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}
