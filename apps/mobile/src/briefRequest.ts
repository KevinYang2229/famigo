import { askAgent, type ChatSpace } from "./familyAgent";
import { shiftDay } from "./calendar";

export function dailyQuestion(today: string) {
  return (
    "請查詢家庭待辦，整理今天（" +
    today +
    "）要做的事、明天（" +
    shiftDay(today, 1) +
    "）要準備的事，以及逾期或需要家人協助的事項。只列未完成項目，有負責人就註明。查不到請說明，不猜測、不建立草稿。"
  );
}

export async function requestBrief(
  base: string,
  space: ChatSpace,
  session: Parameters<typeof askAgent>[1] | null,
  question: string,
  today: string,
  signal: AbortSignal,
  request: Parameters<typeof askAgent>[6],
  preview: (text: string) => void,
) {
  if (!session || session.user.id !== space.uid) return 401;
  if (!question.trim()) return 400;
  const result = await askAgent(base, session, question, today, [], signal, request, space, preview);
  if (signal.aborted) return 499;
  if (typeof result === "number") return result;
  if (!result.reply.trim()) return 502;
  return { reply: result.reply, remaining: result.remaining };
}
