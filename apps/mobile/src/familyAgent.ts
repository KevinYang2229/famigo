import { readAgentStream } from "./agentStream";
import type { Draft } from "@famigo/core/src/review";
import type { Directory } from "./sharedTasks";
import { platformOrigin } from "./platform";

export type ChatSpace = { uid: string; family: string; label: string };
export function chatSpaces(uid: string, directory?: Directory): ChatSpace[] {
  return [
    { uid, family: uid, label: "我的家庭" },
    ...(directory?.joined ?? [])
      .filter((f) => f.id !== uid)
      .map((f) => ({
        uid,
        family: f.id,
        label: "家庭 " + f.id.slice(-6) + " · " + f.nickname,
      })),
  ];
}
export type Turn = { family?: string; question: string; answer: string };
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
  request: (
    url: string,
    init: RequestInit,
  ) => Promise<Pick<Response, "ok" | "status" | "headers" | "body" | "json">> = fetch,
  space: ChatSpace = chatSpaces(session.user.id)[0],
  preview?: (text: string) => void,
): Promise<Result | number> {
  const url = platformOrigin(base);
  if (!url || !session.access_token || !session.user.id || !input.trim() || input.length > 4000) return 400;
  if (
    space.uid !== session.user.id ||
    !space.family ||
    (space.family !== space.uid && !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(space.family))
  )
    return 403;
  if (signal.aborted) return 499;
  const res = await request(url + "/api/family-agent", {
    method: "POST",
    signal,
    redirect: "error",
    headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
    body: JSON.stringify({
      family: space.family,
      today,
      input: input.trim(),
      stream: !!preview,
      history: history
        .filter((turn) => (turn.family ?? session.user.id) === space.family)
        .slice(-6)
        .map(({ question, answer }) => ({ question: question.slice(0, 4000), answer: answer.slice(0, 4000) })),
    }),
  });
  if (!res.ok) return res.status;
  const body =
    preview && res.headers.get("content-type")?.includes("text/event-stream")
      ? await readAgentStream(res.body, signal, preview)
      : await res.json();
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
