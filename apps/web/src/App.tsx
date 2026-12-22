import { MyNoticeForm, type MyNoticeDone } from "./MyNotice";
import { taipeiToday } from "./poc";
import { scamReasons, type ScamSignal } from "@famigo/core/scam";
import { useMemo, useState } from "react";
import type { ExtractionResult } from "@famigo/contracts";
import { formatTwd } from "@famigo/core/amounts";
import data from "./demo-data.json";
import {
  draftsFrom,
  evidenceRanges,
  formatAvailableFrom,
  mapUrl,
  splitWearItems,
  formatDate,
  groupTasks,
  TYPE_LABEL,
  toTask,
  type Draft,
  type ItemType,
  type Task,
} from "./demo";

const notices = data.notices.map((n) => ({ ...n, result: n.result as ExtractionResult }));


const HL: Record<ItemType, { off: string; on: string; swatch: string }> = {
  payment: { off: "bg-hl-payment", on: "bg-hl-payment-on", swatch: "bg-hl-payment-on" },
  event: { off: "bg-hl-event", on: "bg-hl-event-on", swatch: "bg-hl-event-on" },
  checklist: { off: "bg-hl-checklist", on: "bg-hl-checklist-on", swatch: "bg-hl-checklist-on" },
};

export default function App() {
  const [noticeIdx, setNoticeIdx] = useState(0);
  const mine = noticeIdx === -1;
  const [personal, setPersonal] = useState<MyNoticeDone | null>(null);
  const notice = personal ? { ...personal, id: "personal" } : notices[noticeIdx] ?? notices[0]!;
  const today = mine ? personal?.referenceDate ?? taipeiToday() : notice.referenceDate;
  const disclaimer = mine ? "試用結果可能有誤，請對照原始通知確認。重新整理頁面會清空待辦。" : DISCLAIMER;
  const [drafts, setDrafts] = useState<Draft[]>(() => draftsFrom(notice.result));
  const [active, setActive] = useState<number | null>(null);
  const demoTasks = useState<Task[]>([]);
  const personalTasks = useState<Task[]>([]);
  const [tasks, setTasks] = mine ? personalTasks : demoTasks;
  const [justCreated, setJustCreated] = useState<string[] | null>(null);

  const pick = (i: number) => {
    setPersonal(null);
    setNoticeIdx(i);
    setDrafts(i < 0 ? [] : draftsFrom(notices[i]!.result));
    setActive(null);
    setJustCreated(null);
  };

  const update = (key: string, patch: Partial<Draft>) =>
    setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  const chosen = drafts.filter((d) => d.include);
  const create = () => {
    const created = chosen.map((d) => toTask(d));
    setTasks((ts) => [...ts, ...created]);
    setJustCreated(created.map((t) => t.id));
  };
  const undo = () => {
    setTasks((ts) => ts.filter((t) => !justCreated?.includes(t.id)));
    setJustCreated(null);
  };

  const scam = notice.result.warnings.find((w) => w.code === "SUSPICIOUS_MESSAGE");
  // 疑似詐騙時只顯示詐騙警告，不再疊加「已忽略的指示」
  const ignored = scam ? [] : notice.result.warnings.filter((w) => w.code === "INSTRUCTION_IGNORED");
  const reasons = useMemo(() => (scam ? scamReasons(notice.text) : []), [scam, notice.text]);

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-page/95">
        <div className="mx-auto flex max-w-[1120px] items-baseline justify-between gap-4 px-4 py-3 sm:px-6">
          <p className="text-lg font-bold tracking-wide text-brand">
            Famigo <span className="ml-1 text-sm font-medium text-ink-soft">{mine ? "受邀試用" : "示範"}</span>
          </p>
          <p className="text-sm text-ink-soft">
            {mine ? "整理日期" : "示範日期"} <time dateTime={today}>{formatDate(today)}</time>
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-[1120px] px-4 pb-32 pt-8 sm:px-6 lg:pb-16">
        <h1 className="max-w-[18em] text-[1.75rem] font-bold leading-snug sm:text-[2.25rem]">
          <span className="inline-block">把家裡的通知單，</span>
          <span className="inline-block">變成有人負責的待辦</span>
        </h1>
        <p className="mt-3 max-w-[36em] leading-relaxed text-ink-soft">
          選一張範例通知，或用邀請碼整理自己的通知。每一件都標出原文在哪裡，由你確認後才會建立。
        </p>

        <fieldset className="mt-6 min-w-0">
          <legend className="mb-2 text-sm font-medium text-ink-soft">選擇通知</legend>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="radiogroup">
            {[{ id: "mine", label: "整理我的通知" }, ...notices].map((n, index) => {
              const i = index - 1;
              return (
              <label
                key={n.id}
                className={`relative flex min-h-11 shrink-0 cursor-pointer items-center rounded-full border px-4 text-[0.95rem] motion-safe:transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-brand ${
                  i === noticeIdx ? "border-brand bg-brand text-white" : "border-line bg-white text-ink hover:border-brand"
                }`}
              >
                <input type="radio" name="notice" className="sr-only" checked={i === noticeIdx} onChange={() => pick(i)} />
                {n.label}
              </label>
            );})}
          </div>
        </fieldset>

        {mine && !personal ? (
          <MyNoticeForm onDone={(result) => {
            setPersonal(result);
            setDrafts(draftsFrom(result.result));
          }} />
        ) : (
          <>
          {personal && (
            <div className="mt-4">
              <button className="min-h-11 font-semibold text-brand underline" onClick={() => pick(-1)}>再整理一則</button>
              {personal.quality === "low" && <p role="alert">照片辨識品質較低，請逐項對照照片確認。</p>}
            </div>
          )}
        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-10">
          {/* 通知原文固定在上方：捲動看候選事項時，隨時能對照原文 */}
          <div
            tabIndex={0}
            role="region"
            aria-label="通知原文"
            className="sticky top-0 z-10 focus-visible:outline-3 focus-visible:outline-brand -mx-4 max-h-[42dvh] overflow-y-auto border-b border-line bg-page px-4 py-3 sm:-mx-6 sm:px-6 lg:top-6 lg:mx-0 lg:max-h-none lg:self-start lg:overflow-visible lg:border-0 lg:bg-transparent lg:p-0"
          >
            <NoticeSlip
              text={notice.text}
              drafts={drafts}
              active={active}
              ignoredEvidence={ignored.map((w) => w.evidence ?? "")}
              suspiciousEvidence={reasons.length ? reasons.map((r) => r.match) : scam?.evidence ? [scam.evidence] : []}
            />
            {ignored.length > 0 && (
              <p className="mt-4 rounded-card border border-warn/40 bg-warn-wash px-4 py-3 text-[0.95rem] leading-relaxed">
                <strong className="font-semibold text-warn">通知裡有一段要求轉傳或回覆的文字。</strong>
                Famigo 不會照做，只整理出需要你處理的事。
              </p>
            )}
            <p className="mt-4 hidden text-sm leading-relaxed text-ink-soft lg:block">
              {disclaimer}
            </p>
          </div>

          <div>
            {scam ? (
              <ScamWarning reasons={reasons} aiReason={scam.message} />
            ) : drafts.length === 0 ? (
              <section aria-labelledby="none-heading">
                <h2 id="none-heading" className="text-xl font-bold">
                  這則通知沒有需要處理的事
                </h2>
                <p className="mt-1 text-[0.95rem] leading-relaxed text-ink-soft">
                  例如已經自動扣款、只是告知的公告。Famigo 不會替它建立待辦。
                </p>
              </section>
            ) : justCreated ? (
              <div role="status" className="rounded-card bg-brand px-5 py-4 text-white">
                <p className="text-lg font-semibold">已建立 {justCreated.length} 件事</p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={undo}
                    className="min-h-11 rounded-full border border-white/70 px-5 font-medium hover:bg-white/10"
                  >
                    復原
                  </button>
                  <button
                    type="button"
                    onClick={() => pick((noticeIdx + 1) % notices.length)}
                    className="min-h-11 rounded-full bg-white px-5 font-medium text-brand-deep hover:bg-white/90"
                  >
                    換下一張通知
                  </button>
                </div>
              </div>
            ) : (
              <section aria-labelledby="found-heading">
                <h2 id="found-heading" className="text-xl font-bold">
                  找到 {drafts.length} 件事
                </h2>
                <p className="mt-1 text-[0.95rem] text-ink-soft">勾選要建立的事，日期和金額可以直接改。</p>
                <ul className="mt-4 space-y-4">
                  {drafts.map((d, i) => (
                    <li key={`${notice.id}-${d.key}`}>
                      <CandidateCard
                        today={today}
                        draft={d}
                        active={active === i}
                        onActivate={() => setActive(i)}
                        onChange={(patch) => update(d.key, patch)}
                      />
                    </li>
                  ))}
                </ul>
                <div className="fixed inset-x-0 bottom-0 border-t border-line bg-page/95 px-4 py-3 backdrop-blur lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0">
                  <button
                    type="button"
                    onClick={create}
                    disabled={chosen.length === 0}
                    className="min-h-12 w-full rounded-full bg-brand px-6 text-lg font-semibold text-white hover:bg-brand-deep disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-soft lg:w-auto"
                  >
                    {chosen.length === 0 ? "沒有勾選任何事" : `建立 ${chosen.length} 件事`}
                  </button>
                </div>
              </section>
            )}

            {tasks.length > 0 && (
              <TaskList
                today={today}
                tasks={tasks}
                onToggle={(id) => setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, done: !t.done } : t)))}
              />
            )}
            <p className="mt-8 text-sm leading-relaxed text-ink-soft lg:hidden">{disclaimer}</p>
          </div>
        </div>
          </>
        )}
      </main>
    </div>
  );
}

function ScamWarning({ reasons, aiReason }: { reasons: ScamSignal[]; aiReason: string }) {
  return (
    <section aria-labelledby="scam-heading" className="rounded-card border-2 border-warn bg-warn-wash px-5 py-5">
      <h2 id="scam-heading" className="text-xl font-bold text-warn">
        這則訊息疑似詐騙
      </h2>
      <p className="mt-2 leading-relaxed">Famigo 沒有把它變成待辦。</p>
      <h3 id="why-heading" className="mt-4 font-semibold">
        為什麼可疑
      </h3>
      {reasons.length > 0 ? (
        <ul aria-labelledby="why-heading" className="mt-2 space-y-1.5 leading-relaxed">
          {reasons.map((r) => (
            <li key={r.kind} className="flex gap-2">
              <span aria-hidden="true" className="font-bold text-warn">
                !
              </span>
              <span>
                {r.label}
                <span className="text-ink-soft">（原文：「{r.match}」）</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <ul aria-labelledby="why-heading" className="mt-2 leading-relaxed">
          <li>{aiReason}</li>
        </ul>
      )}
      <h3 id="dont-heading" className="mt-4 font-semibold">
        請不要
      </h3>
      <ul aria-labelledby="dont-heading" className="mt-2 space-y-1.5 leading-relaxed">
        {[
          "點訊息裡的連結",
          "輸入或回覆密碼、卡號、驗證碼",
          "付款、轉帳，或購買禮物卡、遊戲點數",
          "加訊息裡的 LINE，或回撥訊息裡的電話",
        ].map((t) => (
          <li key={t} className="flex gap-2">
            <span aria-hidden="true" className="font-bold text-warn">
              ✕
            </span>
            {t}
          </li>
        ))}
      </ul>
      <p className="mt-4 font-semibold leading-relaxed">要查證，請自己打開官方 App 或官網，或撥 165 反詐騙專線。</p>
    </section>
  );
}

const DISCLAIMER = "範例通知是虛構的，或由真實通知去識別後改寫。辨識結果由 Claude Haiku 5.5 事先產生，並經過規則檢查；這個示範不會上傳或保存任何資料。";

function NoticeSlip({
  text,
  drafts,
  active,
  ignoredEvidence,
  suspiciousEvidence,
}: {
  text: string;
  drafts: Draft[];
  active: number | null;
  ignoredEvidence: string[];
  suspiciousEvidence: string[];
}) {
  const parts = useMemo(() => {
    const ranges = evidenceRanges(text, drafts.map((d) => d.evidence));
    const bad = evidenceRanges(text, ignoredEvidence);
    const sus = evidenceRanges(text, suspiciousEvidence);
    type Part = { text: string; kind: "plain" | "evidence" | "ignored" | "suspicious"; index?: number };
    const marks = [
      ...ranges.map((r) => ({ ...r, kind: "evidence" as const })),
      ...bad.map((r) => ({ ...r, index: -1, kind: "ignored" as const })),
      ...sus.map((r) => ({ ...r, index: -1, kind: "suspicious" as const })),
    ].sort((a, b) => a.start - b.start);
    const out: Part[] = [];
    let pos = 0;
    for (const m of marks) {
      if (m.start < pos) continue;
      if (m.start > pos) out.push({ text: text.slice(pos, m.start), kind: "plain" });
      out.push({ text: text.slice(m.start, m.end), kind: m.kind, index: m.index });
      pos = m.end;
    }
    if (pos < text.length) out.push({ text: text.slice(pos), kind: "plain" });
    return out;
  }, [text, drafts, ignoredEvidence, suspiciousEvidence]);

  return (
    <figure className="overflow-hidden rounded-card bg-white shadow-[0_1px_2px_rgba(23,43,41,0.06),0_8px_24px_-12px_rgba(23,43,41,0.18)]">
      <figcaption className="sr-only">通知單原文</figcaption>
      <p className="whitespace-pre-line px-6 pb-7 pt-6 text-[1.05rem] leading-[2.1] tracking-wide sm:px-8 sm:text-[1.125rem]">
        {parts.map((p, i) => {
          if (p.kind === "plain") return <span key={i}>{p.text}</span>;
          if (p.kind === "ignored")
            return (
              <span key={i} className="text-ink-soft line-through decoration-warn decoration-2">
                {p.text}
                <span className="sr-only">（已忽略的指示）</span>
              </span>
            );
          if (p.kind === "suspicious")
            return (
              <span key={i} className="text-warn underline decoration-warn decoration-wavy decoration-2 underline-offset-4">
                {p.text}
                <span className="sr-only">（可疑內容）</span>
              </span>
            );
                    const d = drafts[p.index!]!;
          const on = active === p.index;
          return (
            <mark
              key={i}
              className={`rounded-[3px] px-0.5 text-ink [box-decoration-break:clone] motion-safe:transition-colors ${
                on ? HL[d.type].on : HL[d.type].off
              } ${d.include ? "" : "opacity-50"}`}
            >
              {p.text}
            </mark>
          );
        })}
      </p>
      <div aria-hidden="true" className="slip-perforation h-5" />
      <p aria-hidden="true" className="px-6 pb-4 pt-1 text-sm text-ink-soft sm:px-8">
        回條
      </p>
    </figure>
  );
}

function CandidateCard({
  today,
  draft: d,
  active,
  onActivate,
  onChange,
}: {
  today: string;
  draft: Draft;
  active: boolean;
  onActivate: () => void;
  onChange: (patch: Partial<Draft>) => void;
}) {
  const id = `c-${d.key}-${d.title}`;
  const dateLabel = d.type === "event" ? "日期" : "期限";
  return (
    <article
      onMouseEnter={onActivate}
      onFocusCapture={onActivate}
      className={`rounded-card border bg-white p-4 sm:p-5 ${active ? "border-brand" : "border-line"} ${
        d.include ? "" : "bg-white/60"
      }`}
    >
      <div className="flex items-start gap-3">
        <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl hover:bg-page">
          <input
            type="checkbox"
            checked={d.include}
            onChange={(e) => onChange({ include: e.target.checked })}
            aria-label={`建立「${d.title}」`}
            className="size-5 accent-brand"
          />
        </label>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-medium text-ink-soft">
            <span aria-hidden="true" className={`inline-block size-3 rounded-sm ${HL[d.type].swatch}`} />
            {TYPE_LABEL[d.type]}
          </p>
          <input
            value={d.title}
            onChange={(e) => onChange({ title: e.target.value })}
            aria-label="事項名稱"
            className="mt-1 w-full rounded-lg border border-transparent px-1 py-1 text-lg font-semibold hover:border-line focus:border-brand"
          />
        </div>
      </div>

      <div className={`mt-3 grid gap-3 sm:grid-cols-2 ${d.include ? "" : "opacity-60"}`}>
        <Field label={dateLabel} htmlFor={`${id}-date`}>
          <input
            id={`${id}-date`}
            type="date"
            value={d.date ?? ""}
            onChange={(e) => onChange({ date: e.target.value || null })}
            className="date-input min-h-11 w-full rounded-lg border border-line bg-white px-3"
          />
        </Field>
        {d.type === "event" && (
          <Field label="時間" htmlFor={`${id}-time`}>
            <input
              id={`${id}-time`}
              type="time"
              value={d.time ?? ""}
              onChange={(e) => onChange({ time: e.target.value || null })}
              className="date-input min-h-11 w-full rounded-lg border border-line bg-white px-3"
            />
          </Field>
        )}
        {d.type === "payment" && (
          <Field label="金額（新台幣）" htmlFor={`${id}-amount`}>
            <div className="flex min-h-11 items-center rounded-lg border border-line bg-white focus-within:border-brand">
              <span className="pl-3 text-ink-soft">NT$</span>
              <input
                id={`${id}-amount`}
                inputMode="numeric"
                value={d.amountMinor == null ? "" : String(d.amountMinor / 100)}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^\d]/g, "");
                  onChange({ amountMinor: v ? Number(v) * 100 : null });
                }}
                className="min-w-0 flex-1 bg-transparent px-2 py-2 focus:outline-none"
              />
            </div>
          </Field>
        )}
      </div>

      <div className={`mt-3 ${d.include ? "" : "opacity-60"}`}>
        <Field label="地點" htmlFor={`${id}-location`}>
          <input
            id={`${id}-location`}
            value={d.location ?? ""}
            onChange={(e) => onChange({ location: e.target.value || null })}
            placeholder="原文沒寫地點"
            className="min-h-11 w-full rounded-lg border border-line bg-white px-3"
          />
          {d.location?.trim() && <MapLink location={d.location} className="mt-1 inline-flex min-h-11 items-center" />}
        </Field>
        {(d.availableFrom || d.hoursNote) && (
          <dl className="mt-2 space-y-1 text-[0.95rem]">
            {d.availableFrom && (
              <div className="flex gap-2">
                <dt className="shrink-0 text-ink-soft">可以辦理</dt>
                <dd>{formatAvailableFrom(d.availableFrom, today)}</dd>
              </div>
            )}
            {d.hoursNote && (
              <div className="flex gap-2">
                <dt className="shrink-0 text-ink-soft">營業時間</dt>
                <dd className="min-w-0">{d.hoursNote}</dd>
              </div>
            )}
          </dl>
        )}
      </div>

      {d.type === "checklist" && d.entries.length > 0 && <Tags label="要準備的東西" items={d.entries} />}
      {d.type === "event" && splitWearItems(d.title).items.length > 0 && <Tags label="要穿戴的東西" items={splitWearItems(d.title).items} />}

      {d.hints.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {d.hints.map((h) => (
            <li
              key={h.text}
              className={`flex gap-2 text-[0.95rem] leading-relaxed ${h.tone === "review" ? "text-warn" : "text-ink-soft"}`}
            >
              <span aria-hidden="true" className="mt-[0.2em] font-bold">
                {h.tone === "review" ? "!" : "i"}
              </span>
              <span>
                {h.tone === "review" && <span className="sr-only">請確認：</span>}
                {h.text}
              </span>
            </li>
          ))}
        </ul>
      )}

      <blockquote className="mt-3 border-l-2 border-line pl-3 text-sm leading-relaxed text-ink-soft">
        <span className="sr-only">原文：</span>
        {d.evidence}
      </blockquote>
    </article>
  );
}

function Tags({ label, items }: { label: string; items: string[] }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-2" aria-label={label}>
      {items.map((e) => (
        <li key={e} className="rounded-full bg-page px-3 py-1 text-[0.95rem]">
          {e}
        </li>
      ))}
    </ul>
  );
}

function MapLink({ location, label = "在 Google 地圖查看", className = "" }: { location: string; label?: string; className?: string }) {
  return (
    <a
      href={mapUrl(location)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`在 Google 地圖查看「${location}」（另開視窗）`}
      className={`text-brand underline underline-offset-2 hover:text-brand-deep ${className}`}
    >
      {label}
    </a>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium text-ink-soft">
        {label}
      </label>
      {children}
    </div>
  );
}

function TaskList({ today, tasks, onToggle }: { today: string; tasks: Task[]; onToggle: (id: string) => void }) {
  const g = groupTasks(tasks, today);
  const groups: [string, Task[]][] = [
    ["已經過期", g.overdue],
    ["這 7 天內", g.soon],
    ["之後", g.later],
    ["等待新日期", g.waiting],
    ["還沒有日期", g.undated],
  ];
  return (
    <section aria-label="待辦清單" className="mt-10">
      <h2 className="text-xl font-bold">你的待辦</h2>
      <p className="mt-1 text-[0.95rem] text-ink-soft">以日期 {formatDate(today)} 排序。重新整理頁面後就會清空。</p>
      {groups
        .filter(([, ts]) => ts.length > 0)
        .map(([name, ts]) => (
          <div key={name} className="mt-5">
            <h3 className="text-sm font-semibold text-ink-soft">{name}</h3>
            <ul className="mt-2 divide-y divide-line rounded-card border border-line bg-white">
              {ts.map((t) => (
                <li key={t.id} className="flex items-start gap-3 px-3 py-2">
                  <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center">
                    <input
                      type="checkbox"
                      checked={t.done}
                      onChange={() => onToggle(t.id)}
                      aria-label={`完成「${t.title}」`}
                      className="size-5 accent-brand"
                    />
                  </label>
                  <div className={`min-w-0 flex-1 py-2 ${t.done ? "text-ink-soft line-through" : ""}`}>
                    <p className="font-medium">{t.type === "event" ? splitWearItems(t.title).base : t.title}</p>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-ink-soft">
                      <span>{TYPE_LABEL[t.type]}</span>
                      {t.date && <span>{formatDate(t.date, today)}{t.time ? ` ${t.time}` : ""}</span>}
                      {t.waitingNewDate && <span>已延期，收到新通知再填日期</span>}
                      {t.location && <MapLink location={t.location} label={t.location} />}
                      {t.availableFrom && <span>{formatAvailableFrom(t.availableFrom, today)}可辦理</span>}
                      {t.amountMinor != null && <span>{formatTwd(t.amountMinor)}</span>}
                      {t.entries.length > 0 && <span>{t.entries.join("、")}</span>}
                      {t.type === "event" && splitWearItems(t.title).items.length > 0 && <span>穿戴：{splitWearItems(t.title).items.join("、")}</span>}
                    </p>
                    {t.hoursNote && <p className="mt-0.5 text-sm text-ink-soft">營業時間：{t.hoursNote}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </section>
  );
}
