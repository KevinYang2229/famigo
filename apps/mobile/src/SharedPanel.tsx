import { shoppingRows, shoppingTag } from "./shopping";
import { AvatarPicker } from "./MemberAvatar";
import { colors as C } from "./theme";
import { MonthGrid, useToday } from "./MonthGrid";
import { byDate } from "./calendar";
import { SharedFilters } from "./SharedFilters";
import { allTasks, sharedSummary } from "./sharedSummary";
import { SharedCreate } from "./SharedCreate";
import { InvitePanel } from "./InvitePanel";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View, StyleSheet } from "react-native";
import type { AuthClient } from "@supabase/auth-js";
import { changeMembership, type MembershipChange, type NewShared, sharedRequest, type Directory } from "./sharedTasks";
import type { CloudTask } from "./taskSync";

export function SharedPanel({
  uid,
  auth,
  base,
  disabled,
}: {
  uid: string;
  auth: InstanceType<typeof AuthClient>;
  base: string;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [directory, setDirectory] = useState<Directory>();
  const [family, setFamily] = useState("");
  const [rows, setRows] = useState<CloudTask[]>();
  const [filters, setFilters] = useState(allTasks);
  const today = useToday();
  const [day, setDay] = useState<string | null>(null);
  const dates = byDate(rows ?? []);
  const summary = rows ? sharedSummary(rows, today, filters) : undefined;
  const [shopping, setShopping] = useState(false);
  const purchases = shoppingRows(rows ?? []);
  const visible = shopping ? purchases : day ? dates.get(day) : summary?.visible;
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const [confirm, setConfirm] = useState<(MembershipChange & { nickname: string }) | null>(null);
  async function load(id?: string, task?: CloudTask | NewShared, change?: MembershipChange) {
    setConfirm(null);
    if (disabled || active.current) return;
    const c = new AbortController();
    active.current = c;
    const timer = setTimeout(() => c.abort(), 15000);
    setBusy(true);
    setMessage("");
    if (!task) setRows(undefined);
    if (id !== family) {
      setShopping(false);
      setFilters(allTasks);
      setDay(null);
    }
    setFamily(id || "");
    if (!id) setDirectory(undefined);
    try {
      const { data } = await auth.getSession();
      if (data.session?.user.id !== uid || c.signal.aborted) throw Error("請重新登入。");
      if (change) {
        await changeMembership(base, uid, data.session.access_token, c.signal, change);
        if (c.signal.aborted) return;
        setMessage(change.action === "remove" ? "已移除成員。" : "已退出家庭。");
      }
      const result = await sharedRequest(base, uid, data.session.access_token, c.signal, id, task);
      if (c.signal.aborted) return;
      if (Array.isArray(result)) {
        if (task && "action" in task) {
          if (!shopping && day && task.action !== "delete") setDay(result[0].date || null);
          if (task.action !== "create") {
            setRows((prev) =>
              task.action === "delete"
                ? prev?.filter((r) => r.id !== result[0].id)
                : prev?.map((r) => (r.id === result[0].id ? result[0] : r)),
            );
            setMessage(
              {
                accept: "已接受指派。",
                decline: "已拒絕指派，其他成員重新整理後即可看到。",
                delete: "已刪除共享待辦。",
                edit: "已更新共享待辦。",
              }[task.action],
            );
            return true;
          }
          setRows((prev) => [result[0], ...(prev ?? []).filter((r) => r.id !== result[0].id)].slice(0, 100));
          setMessage("已新增共享待辦。");
          return true;
        }
        if (task) setRows((prev) => prev?.map((r) => (r.id === task.id ? result[0] : r)));
        else setRows(result);
      } else setDirectory(result);
    } catch (e) {
      if (!task || !("action" in task) || (e instanceof Error && e.message.includes("無權限"))) setRows(undefined);
      setMessage(e instanceof Error && /^[一-鿿]/.test(e.message) ? e.message : "無法確認結果，請重新整理。");
    } finally {
      if (c.signal.aborted) {
        setRows(undefined);
        setMessage("連線逾時，請重新整理。");
      }
      clearTimeout(timer);
      active.current = null;
      setBusy(false);
    }
  }
  const blocked = busy || disabled;
  const remove = confirm?.action === "remove";
  const confirmation = confirm && (
    <View style={s.confirm}>
      <Text style={s.title}>
        {remove
          ? "移除成員 " + confirm.nickname + " · " + confirm.target.slice(-6)
          : "退出家庭 " + confirm.target.slice(-6) + " · 我是 " + confirm.nickname}
        ？
      </Text>
      <Text style={s.note}>
        {remove ? "對方" : "你"}將無法再存取此家庭的共享待辦。家庭待辦會保留，重新加入需要新的邀請碼。
      </Text>
      <View style={s.wrap}>
        <Pressable accessibilityRole="button" disabled={blocked} onPress={() => setConfirm(null)}>
          <Text style={s.action}>取消</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={blocked}
          onPress={() => void load(undefined, undefined, confirm)}
        >
          <Text style={s.danger}>{remove ? "確認移除" : "確認退出"}</Text>
        </Pressable>
      </View>
    </View>
  );
  return (
    <View style={s.panel}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        disabled={blocked}
        onPress={() => {
          setOpen(!open);
          setConfirm(null);
          setMessage("");
          if (!open) void load();
          else {
            setDirectory(undefined);
            setRows(undefined);
          }
        }}
      >
        <Text style={s.title}>家庭共享待辦　{open ? "−" : "＋"}</Text>
      </Pressable>
      {open && (
        <>
          <InvitePanel uid={uid} base={base} auth={auth} disabled={blocked} onJoined={() => void load()} />
          <Text style={s.note}>勾選會直接更新家庭雲端清單。最新 100 筆，不會匯入手機。</Text>
          {directory && (
            <>
              <Text style={s.note}>
                我的家庭成員 ·{" "}
                {directory.memberDetails ? directory.members.length : directory.members.join("、") || "尚無其他成員"}
              </Text>
              {!!directory.memberDetails?.length && <Text style={s.note}>點頭像可為家人選擇角色。</Text>}
              {directory.memberDetails?.map((m) => (
                <View key={m.id} style={s.item}>
                  <AvatarPicker uid={uid} id={m.id} name={m.nickname} />
                  <Text style={[s.note, { flex: 1 }]}>
                    {m.nickname} · {m.id.slice(-6)}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={"移除 " + m.nickname + " " + m.id.slice(-6)}
                    disabled={blocked}
                    onPress={() => setConfirm({ action: "remove", target: m.id, nickname: m.nickname })}
                  >
                    <Text style={s.danger}>移除</Text>
                  </Pressable>
                </View>
              ))}
              {confirm?.action === "remove" && confirmation}

              <View style={s.wrap}>
                {[{ id: uid, nickname: "" }, ...directory.joined].map((f) => (
                  <Pressable
                    key={f.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: family === f.id }}
                    disabled={blocked}
                    onPress={() => void load(f.id)}
                    style={[s.chip, family === f.id && s.selected]}
                  >
                    <Text style={family === f.id ? s.white : s.action}>
                      {f.id === uid ? "我的家庭" : "家庭 " + f.id.slice(-6) + " · 我是 " + f.nickname}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {directory.joined
                .filter((f) => f.id === family)
                .map((f) => (
                  <View key={f.id}>
                    {confirm?.action === "leave" ? (
                      confirmation
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        disabled={blocked}
                        onPress={() => setConfirm({ action: "leave", target: f.id, nickname: f.nickname })}
                      >
                        <Text style={s.danger}>退出家庭 {f.id.slice(-6)}</Text>
                      </Pressable>
                    )}
                  </View>
                ))}
              {!family && (
                <Text style={s.note}>
                  {directory.joined.length ? "選擇家庭查看待辦。" : "尚未加入其他家庭，可查看自己的雲端待辦。"}
                </Text>
              )}
            </>
          )}
          {family && rows && (
            <>
              <Pressable
                accessibilityRole="button"
                disabled={blocked}
                style={[s.chip, shopping && s.selected]}
                onPress={() => {
                  setDay(null);
                  setShopping(!shopping);
                }}
              >
                <Text style={shopping ? s.white : s.action}>
                  {shopping ? "返回共享待辦" : "家庭購物清單 · 待買 " + purchases.filter((t) => !t.done).length + " 件"}
                </Text>
              </Pressable>
              {shopping && (
                <Text style={s.note}>
                  品項會以「【採買】」開頭，儲存在此家庭的共享待辦。勾選代表已買，取消勾選可再次採買。僅列出最新 100
                  筆共享待辦中的品項。
                </Text>
              )}
              {!shopping && (
                <Pressable
                  disabled={blocked}
                  accessibilityRole="button"
                  style={s.chip}
                  onPress={() => setDay(day ? null : today)}
                >
                  <Text style={s.action}>{day ? "返回篩選清單" : "查看家庭月曆"}</Text>
                </Pressable>
              )}
              {!shopping && day && (
                <>
                  <Text style={s.note}>
                    家庭月曆顯示最新 100 筆中有日期的事項，包含所有負責人。無日期事項請回清單查看。
                  </Text>
                  <MonthGrid day={day} today={today} dates={dates} select={setDay} disabled={blocked} />
                </>
              )}
            </>
          )}
          {family && directory && (
            <SharedCreate
              key={family + String(shopping)}
              shopping={shopping}
              initialDate={day ?? undefined}
              uid={uid}
              family={family}
              directory={directory}
              disabled={blocked || !rows}
              save={(draft) => load(family, draft)}
            />
          )}
          {!!message && (
            <Text accessibilityRole="alert" style={s.note}>
              {message}
            </Text>
          )}
          {shopping && rows && !purchases.length && <Text style={s.note}>購物清單還是空的。</Text>}
          {!shopping && rows?.length === 0 && <Text style={s.note}>目前沒有共享待辦。</Text>}
          {!shopping && !day && !!summary?.total && (
            <SharedFilters summary={summary} filters={filters} onChange={setFilters} disabled={blocked} />
          )}
          {visible?.map((t) => (
            <View key={t.id}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: t.done, disabled: blocked }}
                disabled={blocked}
                onPress={() => void load(family, t)}
                style={s.item}
              >
                <Text style={s.action}>{t.done ? "☑" : "☐"}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[s.title, t.done && s.done]}>
                    {shopping ? t.title.slice(shoppingTag.length) : t.title}
                  </Text>
                  <Text style={s.note}>
                    {t.date || "無日期"} · {t.owner || "未指派"}
                  </Text>
                </View>
              </Pressable>
              {t.assignment && !t.done && (
                <View style={s.wrap}>
                  <Text style={s.note}>
                    {t.assignment.mine ? "指派給我 · " : ""}
                    {{ pending: "等待回覆", accepted: "已接受", declined: "已拒絕，請重新指派" }[t.assignment.state]}
                  </Text>
                  {t.assignment.mine && t.assignment.state === "pending" && (
                    <>
                      <Pressable
                        disabled={blocked}
                        accessibilityRole="button"
                        accessibilityLabel={"接受「" + t.title + "」"}
                        style={[s.chip, s.selected]}
                        onPress={() => void load(family, { action: "accept", original: t })}
                      >
                        <Text style={s.white}>接受</Text>
                      </Pressable>
                      <Pressable
                        disabled={blocked}
                        accessibilityRole="button"
                        accessibilityLabel={"拒絕「" + t.title + "」"}
                        style={s.chip}
                        onPress={() => void load(family, { action: "decline", original: t })}
                      >
                        <Text style={s.danger}>拒絕</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              )}
              {!t.done && t.owner && !t.assignment && <Text style={s.note}>僅有負責人標記，重新指派後可回覆。</Text>}
              {directory && (
                <SharedCreate
                  key={String(shopping) + JSON.stringify(t)}
                  shopping={shopping}
                  original={t}
                  family={family}
                  uid={uid}
                  directory={directory}
                  disabled={blocked}
                  save={(draft) => load(family, draft)}
                />
              )}
            </View>
          ))}
          {busy ? (
            <Text style={s.note}>處理中…</Text>
          ) : (
            <View style={s.wrap}>
              {!!family && (
                <Pressable disabled={blocked} accessibilityRole="button" onPress={() => void load(family)}>
                  <Text style={s.action}>重新整理待辦</Text>
                </Pressable>
              )}
              <Pressable disabled={blocked} accessibilityRole="button" onPress={() => void load()}>
                <Text style={s.action}>重新載入家庭</Text>
              </Pressable>
            </View>
          )}
        </>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  danger: { fontSize: 16, color: C.danger, fontWeight: "600" },
  confirm: { padding: 14, gap: 12, borderRadius: 14, backgroundColor: "#FFF3EF" },
  panel: { gap: 10, paddingVertical: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  chip: { padding: 12, backgroundColor: C.peach, borderRadius: 16 },
  selected: { backgroundColor: C.brand },
  white: { color: "#fff" },
  action: { fontSize: 16, color: C.brand, fontWeight: "600" },
  title: { fontSize: 16, fontWeight: "600", color: C.ink },
  note: { fontSize: 14, lineHeight: 21, color: C.soft },
  item: { flexDirection: "row", gap: 10, paddingVertical: 10, borderTopWidth: 1, borderColor: C.line },
  done: { textDecorationLine: "line-through", color: C.soft },
});
