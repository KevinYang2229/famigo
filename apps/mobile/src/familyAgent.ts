import type { Draft } from "@famigo/core/src/review";
import { platformOrigin } from "./platform";

export type Turn = { question: string; answer: string };
export type Candidate = { title: string; owner: string; date: string };
type Result = { reply: string; remaining: number; drafts: Candidate[] };
function validDraft(d: Candidate) {
  return (
    d &&
    typeof d.title === "string" &&
    !!d.title.trim() &&
    d.title.length <= 500 &&
    typeof d.owner === "string" &&
    d.owner.length <= 64 &&
    typeof d.date === "string" &&
    (!d.date ||
      (/^\d{4}-\d{2}-\d{2}$/.test(d.date) &&
        Number.isFinite(Date.parse(d.date)) &&
        new Date(d.date).toISOString().startsWith(d.date)))
  );
}
export function localDraft(d: Candidate): Draft {
  return {
    key: "agent",
    include: true,
    type: "checklist",
    title: d.title.trim(),
    date: d.date || null,
    time: null,
    amountMinor: null,
    entries: [],
    location: null,
    availableFrom: null,
    hoursNote: null,
    waitingNewDate: false,
    evidence: "",
    hints: [],
  };
}
export async function askAgent(
  base: string,
  session: { access_token: string; user: { id: string } },
  input: string,
  today: string,
  history: Turn[],
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<Result | number> {
  const url = platformOrigin(base);
  if (!url || !session.access_token || !session.user.id || !input.trim() || input.length > 4000) return 400;
  const res = await request(url + "/api/family-agent", {
    method: "POST",
    signal,
    redirect: "error",
    headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
    body: JSON.stringify({
      family: session.user.id,
      today,
      input: input.trim(),
      stream: false,
      history: history
        .slice(-6)
        .map(({ question, answer }) => ({ question: question.slice(0, 4000), answer: answer.slice(0, 4000) })),
    }),
  });
  if (!res.ok) return res.status;
  const body = await res.json();
  if (
    typeof body?.reply !== "string" ||
    !Number.isSafeInteger(body.remaining) ||
    body.remaining < 0 ||
    !Array.isArray(body.drafts) ||
    body.drafts.length > 20 ||
    !body.drafts.every(validDraft)
  )
    return 502;
  return {
    reply: body.reply,
    remaining: body.remaining,
    drafts: body.drafts.map(({ title, date, owner }: Candidate) => ({ title, date, owner })),
  };
}
