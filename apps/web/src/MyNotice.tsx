import { useId, useState } from "react";
import type { ExtractionResult } from "@famigo/contracts";
import { MAX_POC_TEXT_CHARS } from "@famigo/contracts/poc-constants";
import { CONSENT_POINTS, extractMyNotice, preparePhoto, taipeiToday, type MyInput } from "./poc";

export interface MyNoticeDone {
  text: string;
  result: ExtractionResult;
  quality?: "ok" | "low";
  referenceDate: string;
}

const INVITE_KEY = "famigo-invite";
const readInvite = () => {
  try {
    return sessionStorage.getItem(INVITE_KEY) ?? "";
  } catch {
    return "";
  }
};

/** 計畫 A：受邀家長貼上文字或選一張照片，送到 PoC 端點整理。 */
export function MyNoticeForm({ onDone }: { onDone: (r: MyNoticeDone) => void }) {
  const id = useId();
  const [invite, setInvite] = useState(readInvite);
  const [source, setSource] = useState<"text" | "photo">("text");
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasContent = source === "text" ? text.trim().length > 0 : photo !== null;
  const ready = invite.trim().length > 0 && agreed && hasContent && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    let input: MyInput;
    if (source === "text") {
      input = { kind: "text", text };
    } else {
      try {
        input = { kind: "image", ...(await preparePhoto(photo!)) };
      } catch {
        setBusy(false);
        setError("這張照片無法讀取或太大，請換一張，或改用貼上文字。");
        return;
      }
    }
    const referenceDate = taipeiToday();
    const r = await extractMyNotice({ invite, input, referenceDate });
    setBusy(false);
    if (!r.ok) {
      if (r.invalidInvite) {
        setInvite("");
        try {
          sessionStorage.removeItem(INVITE_KEY);
        } catch {
          // 分頁儲存可能已停用
        }
      }
      setError(r.message);
      return;
    }
    try {
      sessionStorage.setItem(INVITE_KEY, invite.trim());
    } catch {
      /* 無痕模式等情況：不記住即可 */
    }
    onDone({
      text: r.data.sourceText ?? (input.kind === "text" ? text : ""),
      result: r.data.result,
      quality: r.data.quality,
      referenceDate,
    });
  };

  return (
    <section aria-labelledby={`${id}-h`} className="mt-8 max-w-[40em]">
      <h2 id={`${id}-h`} className="text-xl font-bold">
        整理我的通知
      </h2>
      <p className="mt-1 leading-relaxed text-ink-soft">
        貼上通知文字，或選一張通知照片。整理好後，一樣由你確認才會建立待辦。
      </p>

      <form onSubmit={submit} className="mt-5 space-y-5">
        <div>
          <label htmlFor={`${id}-invite`} className="mb-1 block font-medium">
            邀請碼
          </label>
          <input
            id={`${id}-invite`}
            value={invite}
            onChange={(e) => setInvite(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="min-h-11 w-full max-w-[20em] rounded-lg border border-line bg-white px-3"
          />
        </div>

        <fieldset className="min-w-0">
          <legend className="mb-2 font-medium">通知從哪裡來</legend>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["text", "貼上文字"],
                ["photo", "照片"],
              ] as const
            ).map(([v, label]) => (
              <label
                key={v}
                className={`relative flex min-h-11 cursor-pointer items-center rounded-full border px-4 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-brand ${
                  source === v ? "border-brand bg-brand text-white" : "border-line bg-white"
                }`}
              >
                <input type="radio" name={`${id}-src`} className="sr-only" checked={source === v} onChange={() => setSource(v)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        {source === "text" ? (
          <div>
            <label htmlFor={`${id}-text`} className="mb-1 block font-medium">
              通知內容
            </label>
            <textarea
              id={`${id}-text`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={MAX_POC_TEXT_CHARS}
              rows={7}
              placeholder="把 LINE、Email 或聯絡簿上的通知文字貼在這裡"
              className="w-full rounded-lg border border-line bg-white px-3 py-2 leading-relaxed"
            />
          </div>
        ) : (
          <div>
            <label htmlFor={`${id}-photo`} className="mb-1 block font-medium">
              選擇照片或拍照
            </label>
            <input
              id={`${id}-photo`}
              type="file"
              accept="image/*"
              onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
              className="block w-full text-[0.95rem] file:mr-3 file:min-h-11 file:rounded-full file:border-0 file:bg-brand file:px-4 file:font-medium file:text-white"
            />
            <p className="mt-1 text-sm text-ink-soft">照片會先在你的手機上縮小，並移除拍攝地點等資訊再送出。</p>
          </div>
        )}

        <div className="rounded-card border border-line bg-white p-4">
          <p className="font-medium">送出前請先了解</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[0.95rem] leading-relaxed text-ink-soft">
            {CONSENT_POINTS.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="size-5 accent-brand" />
            <span>我已了解並同意</span>
          </label>
        </div>

        {error && (
          <p role="alert" className="rounded-card border border-warn/40 bg-warn-wash px-4 py-3 text-[0.95rem] leading-relaxed">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={!ready}
          aria-busy={busy}
          className="min-h-12 w-full rounded-full bg-brand px-6 text-lg font-semibold text-white hover:bg-brand-deep disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-soft sm:w-auto"
        >
          整理這則通知
        </button>
        {busy && (
          <p role="status" className="text-[0.95rem] text-ink-soft">
            整理中…照片大約需要 10 秒。
          </p>
        )}
      </form>
    </section>
  );
}
