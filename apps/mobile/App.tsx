import { MascotHeader } from "./src/MascotHeader";
import { MascotSettings, useMascot } from "./src/Mascot";
import { displayName } from "./src/mascotProfile";
/**
 * Famigo 自用版（D-14，docs/poc/B-share-poc-plan.md）：
 * 待辦清單 → 整理新通知（分享進來／拍照／選照片／貼文字）→ 家長確認 → 存成待辦（預設存在手機，可逐筆同步）。
 * 沿用網頁版 PoC 服務（邀請碼、同意版本、每日上限）；原文與照片不保存。
 */
import { AppTabs, tabs, type Tab } from "./src/AppTabs";
import { homeSummary } from "./src/homeSummary";
import { MemberPanel, useMembership } from "./src/MemberPanel";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as SecureStore from "expo-secure-store";
import * as ImagePicker from "expo-image-picker";
import { classifyShare, toPocInput, type ShareClass } from "@famigo/contracts/src/share-payload";
import { CONSENT_POINTS, extractMyNotice, taipeiToday, type PocResult } from "@famigo/contracts/src/poc-client";
import { POC_CONSENT_VERSION } from "@famigo/contracts/src/poc-constants";
import { splitWearItems } from "@famigo/contracts/src/display";
import { draftsFrom, formatDate, groupTasks, mapUrl, TYPE_LABEL, type Draft, type Task } from "@famigo/core/src/review";
import { preparePhoto } from "./src/photo";
import { usePendingShare } from "./src/usePendingShare";
import { addFromDrafts, editTask, removeTask, toggleTask, updateDraft } from "./src/taskStore";
import { rescheduleReminders } from "./src/notify";
import { workspace, workspaceKeys, type Scope } from "./src/workspace";
import { loadTasks, saveTasks, legacyCount, importLegacy } from "./src/storage";

const ENDPOINT = "https://famigo-demo.vercel.app/api/poc/extract";
type Member = ReturnType<typeof useMembership>;
const C = {
  brand: "#176B60",
  bg: "#F7F8F5",
  ink: "#172B29",
  soft: "#4A5C59",
  line: "#D9DED8",
  warn: "#B45309",
  warnBg: "#FEF3E2",
};

type Source = Exclude<ShareClass, { kind: "unsupported" }>;
type Screen = { k: "list" } | { k: "new" } | { k: "review"; data: PocResult; drafts: Draft[] } | { k: "edit"; id: string };

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const member = useMembership();
  const scope = workspace(member.state, member.uid, member.verified, member.ready);
  useEffect(() => {
    if (!scope) void rescheduleReminders([]).catch(() => undefined);
  }, [scope]);
  if (!member.ready)
    return (
      <SafeAreaView style={s.page}>
        <ActivityIndicator accessibilityLabel="確認登入中" />
      </SafeAreaView>
    );
  if (!scope) return <Locked member={member} />;
  return <Workspace key={scope} member={member} scope={scope} />;
}

function Locked({ member }: { member: Member }) {
  return (
    <SafeAreaView style={s.page}>
      <View style={s.body}>
        <Text style={s.title}>待辦已鎖定</Text>
        <Text style={s.p}>請展開會員面板重新驗證，或登出使用訪客清單。</Text>
        <MemberPanel member={member} tasks={[]} onChange={() => false} onAdd={() => false} />
      </View>
    </SafeAreaView>
  );
}

function Workspace({ member, scope }: { member: Member; scope: Scope }) {
  const [tasks, setTasks] = useState(() => loadTasks(scope));
  const [legacy, setLegacy] = useState(() => (scope === "guest" ? 0 : legacyCount()));
  const mascot = useMascot(scope);
  const [tab, setTab] = useState<Tab>("home");
  const [screen, setScreen] = useState<Screen>({ k: "list" });
  const [source, setSource] = useState<Source | null>(null);
  const alive = useRef(true);
  const clearShare = usePendingShare((share) => {
    const c = classifyShare(share);
    if (c.kind === "unsupported") {
      Alert.alert(c.reason === "empty" ? "分享的內容是空的" : "目前只能分享文字或照片");
      return false;
    }
    setSource(c);
    setScreen({ k: "new" });
    return true;
  });
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    void rescheduleReminders(tasks ?? []).catch(() => undefined);
  }, [tasks]);
  if (!tasks)
    return (
      <SafeAreaView style={s.page}>
        <View style={s.body}>
          <Text style={s.p}>無法讀取待辦，已保留原檔。請重試或切換帳號。</Text>
          <Pressable accessibilityRole="button" onPress={() => setTasks(loadTasks(scope))}>
            <Text style={s.brand}>重試</Text>
          </Pressable>
          <MemberPanel member={member} locked tasks={[]} onChange={() => false} onAdd={() => false} />
        </View>
      </SafeAreaView>
    );
  const commit = (next: Task[], change: "local" | "download" = "local") => {
    if (!alive.current) return false;
    try {
      saveTasks(scope, next, change);
      setTasks(next);
      return true;
    } catch {
      Alert.alert("手機儲存失敗", "請檢查剩餘空間後重試。");
      return false;
    }
  };
  const claim = () =>
    Alert.alert(
      "移入舊版待辦？",
      `將這支手機上未分帳號的 ${legacy} 筆待辦移到 ${member.account}。請確認全部屬於你。其他帳號將無法再移入，不會自動上傳。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "確認移入",
          onPress: () => {
            if (!alive.current) return;
            try {
              setTasks(importLegacy(scope));
              setLegacy(0);
            } catch {
              Alert.alert("無法移入", "請檢查原始清單或儲存空間。");
            }
          },
        },
      ],
    );
  const done = () => {
    clearShare();
    setSource(null);
    setScreen({ k: "list" });
  };

  return (
    <SafeAreaView style={s.page}>
      <StatusBar style="dark" />
      {screen.k === "list" && (
        <TaskScreen
          mascot={mascot}
          tab={tab}
          select={setTab}
          member={member}
          legacy={legacy}
          claim={claim}
          tasks={tasks}
          onNew={() => setScreen({ k: "new" })}
          onEdit={(id) => setScreen({ k: "edit", id })}
          onChange={commit}
        />
      )}
      {screen.k === "edit" && (
        <EditScreen
          task={tasks.find((t) => t.id === screen.id)}
          onSave={(patch) => {
            if (!commit(editTask(tasks, screen.id, patch))) return;
            setScreen({ k: "list" });
          }}
          onDelete={() => {
            if (!commit(removeTask(tasks, screen.id))) return;
            setScreen({ k: "list" });
          }}
          onCancel={() => setScreen({ k: "list" })}
        />
      )}
      {screen.k === "new" && (
        <NewScreen
          scope={scope}
          source={source}
          setSource={setSource}
          onCancel={done}
          onResult={(data) => setScreen({ k: "review", data, drafts: draftsFrom(data.result) })}
        />
      )}
      {screen.k === "review" && (
        <ReviewScreen
          data={screen.data}
          drafts={screen.drafts}
          setDrafts={(drafts) => setScreen({ ...screen, drafts })}
          onCancel={done}
          onCreate={() => {
            if (!commit(addFromDrafts(tasks, screen.drafts))) return;
            setTab("tasks");
            done();
          }}
        />
      )}
    </SafeAreaView>
  );
}

/* ───────── 待辦清單 ───────── */

function TaskScreen({
  mascot,
  tab,
  select,
  member,
  legacy,
  claim,
  tasks,
  onNew,
  onEdit,
  onChange,
}: {
  mascot: ReturnType<typeof useMascot>;
  tab: Tab;
  select: (tab: Tab) => void;
  member: Member;
  legacy: number;
  claim: () => void;
  tasks: Task[];
  onNew: () => void;
  onEdit: (id: string) => void;
  onChange: (t: Task[], change?: "local" | "download") => boolean;
}) {
  const today = taipeiToday();
  const g = groupTasks(tasks, today);
  const groups: [string, Task[]][] = [
    ["已經過期", g.overdue],
    ["這 7 天內", g.soon],
    ["之後", g.later],
    ["等待新日期", g.waiting],
    ["沒有日期", g.undated],
  ];
  const confirmDelete = (t: Task) =>
    Alert.alert("刪除這件事？", t.title, [
      { text: "取消", style: "cancel" },
      { text: "刪除", style: "destructive", onPress: () => onChange(removeTask(tasks, t.id)) },
    ]);

  const [chatMotion, setChatMotion] = useState<"think" | "reply">();
  useEffect(() => {
    if (chatMotion !== "reply") return;
    const timer = setTimeout(() => setChatMotion(undefined), 1150);
    return () => clearTimeout(timer);
  }, [chatMotion]);
  const [reaction, reactTo] = useState<{ mode: "wave" | "cheer"; tab: Tab }>();
  useEffect(() => {
    if (!reaction) return;
    const timer = setTimeout(() => reactTo(undefined), reaction.mode === "cheer" ? 1100 : 1400);
    return () => clearTimeout(timer);
  }, [reaction]);
  function toggle(t: Task) {
    if (onChange(toggleTask(tasks, t.id)) && !t.done && mascot.profile.skin === "owl") reactTo({ mode: "cheer", tab });
  }
  const summary = homeSummary(tasks, today);
  const panel = (section: "family" | "chat" | "account") => (
    <MemberPanel
      onMotion={setChatMotion}
      profile={mascot.profile}
      section={section}
      member={member}
      tasks={tasks}
      onChange={(next) => onChange(next, "download")}
      onAdd={(draft) => onChange(addFromDrafts(tasks, [draft]))}
    />
  );
  function account() {
    member.setExpanded(true);
    select("account");
  }
  const pageStyle = (id: Tab) => ({ flex: 1, display: tab === id ? ("flex" as const) : ("none" as const) });
  return (
    <>
      <MascotHeader
        profile={mascot.profile}
        motion={chatMotion ?? reaction?.mode}
        offline={member.state === "offline"}
        onPress={() => {
          reactTo({ mode: "wave", tab });
          select("account");
        }}
      />
      <ScrollView style={pageStyle("home")} contentContainerStyle={s.body}>
        <View style={s.header}>
          <Text style={s.brand}>Famigo</Text>
          <Text style={s.small}>{formatDate(today, today)}</Text>
        </View>
        <View style={{ backgroundColor: C.brand, padding: 20, borderRadius: 22, gap: 16 }}>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ color: "#DAF1EB", fontSize: 15 }}>
                {displayName(mascot.profile)} · {member.state === "guest" ? "訪客清單" : "個人待辦"}
              </Text>
              <Text style={{ color: "white", fontWeight: "700", fontSize: 21 }}>今天有 {summary.today} 件待辦</Text>
            </View>
          </View>
          <Text style={{ color: "white", fontSize: 16 }}>
            已逾期 {summary.late} 件　·　共 {summary.pending} 件未完成
          </Text>
        </View>
        <Pressable accessibilityRole="button" onPress={onNew} style={s.primary}>
          <Text style={s.primaryText}>＋ 整理新通知</Text>
        </Pressable>
        {member.state === "guest" && <Text style={s.small}>訪客清單及角色設定由此裝置共用。</Text>}
        {member.state !== "connected" && (
          <Pressable accessibilityRole="button" style={s.card} onPress={account}>
            <Text style={s.link}>
              {member.state === "guest" ? "登入會員，使用家庭共享與 AI 助理" : "目前離線，前往重新驗證"}
            </Text>
          </Pressable>
        )}
        <View style={s.header}>
          <Text style={s.groupTitle}>接下來的待辦</Text>
          <Pressable accessibilityRole="button" onPress={() => select("tasks")}>
            <Text style={s.link}>查看全部</Text>
          </Pressable>
        </View>
        {!summary.pending && (
          <Text style={s.p}>{tasks.length ? "待辦都完成了。" : "可以從 LINE 分享通知，或點「整理新通知」加入待辦。"}</Text>
        )}
        {summary.preview.map((t) => (
          <TaskRow
            key={t.id}
            t={t}
            today={today}
            onToggle={() => toggle(t)}
            onEdit={() => onEdit(t.id)}
            onDelete={() => confirmDelete(t)}
          />
        ))}
      </ScrollView>
      <ScrollView style={pageStyle("tasks")} contentContainerStyle={s.body}>
        <View style={s.header}>
          <Text style={s.title}>待辦</Text>
          <Text style={s.small}>{summary.pending} 件未完成</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={onNew}
          style={({ pressed }) => [s.primary, pressed && { opacity: 0.85 }]}
        >
          <Text style={s.primaryText}>整理新通知</Text>
        </Pressable>
        {tasks.length === 0 && <Text style={s.p}>還沒有待辦。按「整理新通知」，或在 LINE、照片裡把通知分享給 Famigo。</Text>}
        {groups
          .filter(([, list]) => list.length > 0)
          .map(([name, list]) => (
            <View key={name} style={{ gap: 8 }}>
              <Text style={[s.groupTitle, name === "已經過期" && { color: C.warn }]}>{name}</Text>
              {list.map((t) => (
                <TaskRow
                  key={t.id}
                  t={t}
                  today={today}
                  onToggle={() => toggle(t)}
                  onEdit={() => onEdit(t.id)}
                  onDelete={() => confirmDelete(t)}
                />
              ))}
            </View>
          ))}
        <Text style={s.small}>
          點方框標示完成，點內容可以修改，長按可以刪除。未上傳的待辦預設存在手機，可逐筆同步，刪除 App
          將移除本機資料。前一天晚上 8 點和當天早上 7:30 會提醒；通知不顯示事項名稱。
        </Text>
      </ScrollView>
      {(["family", "chat", "account"] as const).map((id) => (
        <ScrollView
          key={id}
          style={pageStyle(id)}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={s.body}
        >
          <Text style={s.title}>{tabs[id]}</Text>
          {id === "account" ? (
            <>
              <MascotSettings model={mascot} />
              {panel(id)}
              {member.state === "guest" && <Text style={s.small}>訪客清單 · 此裝置共用，登入後將切換至個人清單。</Text>}
              {member.state === "offline" && <Text style={s.small}>目前使用本機資料，連線後請重新驗證。</Text>}
              {member.state === "connected" && legacy > 0 && (
                <Pressable disabled={member.busy} accessibilityRole="button" onPress={claim}>
                  <Text style={s.p}>移入舊版手機清單（{legacy} 筆）</Text>
                </Pressable>
              )}
              {member.state === "connected" && legacy < 0 && <Text style={s.small}>舊清單無法讀取，已保留原始檔。</Text>}
            </>
          ) : member.state === "connected" ? (
            panel(id)
          ) : (
            <View style={s.card}>
              <Text style={s.p}>
                {id === "family" ? "與家人共同安排待辦、分配負責人。" : "查詢雲端待辦，將對話中的建議加入手機清單。"}
              </Text>
              <Pressable accessibilityRole="button" style={s.primary} onPress={account}>
                <Text style={s.primaryText}>{member.state === "guest" ? "前往登入" : "重新驗證會員"}</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      ))}
      <AppTabs active={tab} select={select} />
    </>
  );
}

function TaskRow({ t, today, onToggle, onEdit, onDelete }: { t: Task; today: string; onToggle: () => void; onEdit: () => void; onDelete: () => void }) {
  const wear = t.type === "event" ? splitWearItems(t.title) : { base: t.title, items: [] };
  const meta = [
    TYPE_LABEL[t.type],
    t.date && `${formatDate(t.date, today)}${t.time ? ` ${t.time}` : ""}`,
    t.amountMinor != null && `NT$${(t.amountMinor / 100).toLocaleString("en-US")}`,
  ].filter(Boolean);
  const tags = [...t.entries, ...wear.items];
  return (
    <View style={[s.card, s.taskRow]}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: t.done }}
        accessibilityLabel={`完成「${wear.base}」`}
        hitSlop={12}
        style={[s.check, t.done && { backgroundColor: C.brand, borderColor: C.brand }]}
      >
        {t.done && <Text style={s.checkMark}>✓</Text>}
      </Pressable>
      <Pressable onPress={onEdit} onLongPress={onDelete} accessibilityRole="button" accessibilityHint="點一下修改，長按可刪除" style={({ pressed }) => [{ flex: 1, gap: 4 }, pressed && { opacity: 0.7 }]}>
        <Text style={[s.itemTitle, t.done && s.doneText]}>{wear.base}</Text>
        <Text style={s.small}>{meta.join("　")}</Text>
        {t.waitingNewDate && <Text style={s.small}>已延期，收到新通知再填日期</Text>}
        {t.location && (
          <Text style={s.link} onPress={() => void Linking.openURL(mapUrl(t.location!))} accessibilityRole="link">
            {t.location}（地圖）
          </Text>
        )}
        {tags.length > 0 && <Tags items={tags} />}
      </Pressable>
    </View>
  );
}

/* ───────── 修改待辦 ───────── */

function EditScreen({
  task,
  onSave,
  onDelete,
  onCancel,
}: {
  task: Task | undefined;
  onSave: (p: { title: string; date: string; time: string; location: string }) => void;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(task?.title ?? "");
  const [date, setDate] = useState(task?.date ?? "");
  const [time, setTime] = useState(task?.time ?? "");
  const [location, setLocation] = useState(task?.location ?? "");
  if (!task) return null;
  return (
    <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>修改待辦</Text>
      <View style={s.card}>
        <Text style={s.label}>名稱</Text>
        <TextInput value={title} onChangeText={setTitle} style={[s.input, s.itemTitle]} accessibilityLabel="名稱" />
        <Text style={s.label}>{task.type === "event" ? "日期" : "期限"}（例：2026-12-24，空白＝沒有日期）</Text>
        <TextInput value={date} onChangeText={setDate} keyboardType="numbers-and-punctuation" placeholder="沒有日期" style={s.input} accessibilityLabel="日期" />
        {task.type === "event" && (
          <>
            <Text style={s.label}>時間（例：16:30）</Text>
            <TextInput value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" placeholder="--:--" style={s.input} accessibilityLabel="時間" />
          </>
        )}
        <Text style={s.label}>地點</Text>
        <TextInput value={location} onChangeText={setLocation} placeholder="沒有地點" style={s.input} accessibilityLabel="地點" />
        <Text style={s.small}>日期或時間格式不對時，會保留原本的值。</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={() => onSave({ title, date, time, location })} style={({ pressed }) => [s.primary, pressed && { opacity: 0.85 }]}>
        <Text style={s.primaryText}>儲存</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onCancel} style={s.btn}>
        <Text style={s.btnText}>取消</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          Alert.alert("刪除這件事？", task.title, [
            { text: "取消", style: "cancel" },
            { text: "刪除", style: "destructive", onPress: onDelete },
          ])
        }
        style={[s.btn, { borderColor: C.warn }]}
      >
        <Text style={[s.btnText, { color: C.warn }]}>刪除</Text>
      </Pressable>
    </ScrollView>
  );
}

/* ───────── 整理新通知 ───────── */

function NewScreen({
  scope,source,
  setSource,
  onCancel,
  onResult,
}: {
  scope:Scope;
  source: Source | null;
  setSource: (s: Source | null) => void;
  onCancel: () => void;
  onResult: (d: PocResult) => void;
}) {
  const [text, setText] = useState("");
  const [invite, setInvite] = useState("");
  const {invite:K_INVITE,consent:K_CONSENT}=workspaceKeys(scope);
  const [savedInvite, setSavedInvite] = useState<string | null>(null);
  const [consented, setConsented] = useState(false);
  const [consentSaved, setConsentSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      setSavedInvite(await SecureStore.getItemAsync(K_INVITE));
      if ((await SecureStore.getItemAsync(K_CONSENT)) === POC_CONSENT_VERSION) {
        setConsentSaved(true);
        setConsented(true);
      }
    })();
  }, [K_INVITE,K_CONSENT]);

  const pick = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : { granted: true };
    if (!perm.granted) {
      setErr("沒有相機權限。請到 iPhone 設定 → Famigo 打開相機。");
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1 };
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!r.canceled && r.assets[0]) {
      setErr(null);
      setSource({ kind: "image", path: r.assets[0].uri, mimeType: r.assets[0].mimeType ?? "image/jpeg", mustConvert: true, mustShrink: true });
    }
  };

  const typed = text.trim() ? classifyShare({ text }) : null;
  const input: Source | null = source ?? (typed && typed.kind === "text" ? typed : null);
  const code = (savedInvite ?? invite).trim();
  const canSend = !!input && code.length >= 6 && consented && !busy;

  async function send() {
    if (!input) return;
    setBusy(true);
    setErr(null);
    try {
      let body;
      try {
        body = input.kind === "image" ? toPocInput(input, await preparePhoto(input.path)) : toPocInput(input);
      } catch {
        setErr("這張照片太大或無法讀取，請換一張再試。");
        return;
      }
      const r = await extractMyNotice({ invite: code, input: body, referenceDate: taipeiToday() }, fetch, ENDPOINT);
      if (!r.ok) {
        if (r.invalidInvite) {
          await SecureStore.deleteItemAsync(K_INVITE);
          setSavedInvite(null);
        }
        setErr(r.message);
        return;
      }
      if (!savedInvite) await SecureStore.setItemAsync(K_INVITE, code);
      if (!consentSaved) await SecureStore.setItemAsync(K_CONSENT, POC_CONSENT_VERSION);
      onResult(r.data);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>整理新通知</Text>

      {input?.kind === "image" ? (
        <View style={s.card}>
          <Text style={s.label}>這張照片</Text>
          <Image source={{ uri: input.path }} style={s.photo} resizeMode="contain" accessibilityLabel="要整理的照片" />
          <Text style={s.link} onPress={() => setSource(null)}>
            換一則
          </Text>
        </View>
      ) : source?.kind === "text" ? (
        <View style={s.card}>
          <Text style={s.label}>分享進來的文字</Text>
          <Text style={s.text}>{source.text}</Text>
          <Text style={s.link} onPress={() => setSource(null)}>
            換一則
          </Text>
        </View>
      ) : (
        <>
          <View style={s.row}>
            <Pressable accessibilityRole="button" onPress={() => void pick(true)} style={[s.btn, { flex: 1 }]}>
              <Text style={s.btnText}>拍照</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => void pick(false)} style={[s.btn, { flex: 1 }]}>
              <Text style={s.btnText}>從相簿選</Text>
            </Pressable>
          </View>
          <View style={s.card}>
            <Text style={s.label}>或貼上通知文字</Text>
            <TextInput value={text} onChangeText={setText} multiline placeholder="把 LINE 或簡訊裡的通知貼在這裡" style={[s.input, { minHeight: 120, textAlignVertical: "top", paddingTop: 12 }]} accessibilityLabel="通知內容" />
          </View>
        </>
      )}

      {!savedInvite && (
        <View style={s.card}>
          <Text style={s.label}>邀請碼</Text>
          <TextInput value={invite} onChangeText={setInvite} autoCapitalize="none" autoCorrect={false} placeholder="輸入收到的邀請碼" style={s.input} accessibilityLabel="邀請碼" />
        </View>
      )}
      {!consentSaved && (
        <View style={s.card}>
          <Text style={s.label}>送出前請先了解</Text>
          {CONSENT_POINTS.map((p) => (
            <Text key={p} style={s.text}>
              • {p}
            </Text>
          ))}
          <View style={s.row}>
            <Switch value={consented} onValueChange={setConsented} trackColor={{ true: C.brand }} accessibilityLabel="我已了解並同意" />
            <Text style={s.text}>我已了解並同意</Text>
          </View>
        </View>
      )}

      {err && (
        <Text style={[s.p, { color: C.warn }]} accessibilityRole="alert">
          {err}
        </Text>
      )}
      {busy ? (
        <View style={s.row}>
          <ActivityIndicator color={C.brand} />
          <Text style={s.p}>整理中，大約 5～10 秒…</Text>
        </View>
      ) : (
        <Pressable accessibilityRole="button" disabled={!canSend} onPress={send} style={({ pressed }) => [s.primary, !canSend && { opacity: 0.4 }, pressed && { opacity: 0.85 }]}>
          <Text style={s.primaryText}>整理這則通知</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" onPress={onCancel} style={s.btn}>
        <Text style={s.btnText}>取消</Text>
      </Pressable>
    </ScrollView>
  );
}

/* ───────── 確認候選事項 ───────── */

function ReviewScreen({
  data,
  drafts,
  setDrafts,
  onCancel,
  onCreate,
}: {
  data: PocResult;
  drafts: Draft[];
  setDrafts: (d: Draft[]) => void;
  onCancel: () => void;
  onCreate: () => void;
}) {
  const scam = data.result.warnings.some((w) => w.code === "SUSPICIOUS_MESSAGE");
  const n = drafts.filter((d) => d.include).length;
  const edit = (i: number, patch: Parameters<typeof updateDraft>[1]) => setDrafts(drafts.map((d, j) => (j === i ? updateDraft(d, patch) : d)));

  return (
    <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>確認要建立的事</Text>
      {scam && (
        <View style={[s.card, { backgroundColor: C.warnBg, borderColor: C.warn }]} accessibilityRole="alert">
          <Text style={[s.label, { color: C.warn }]}>這則訊息疑似詐騙</Text>
          <Text style={s.text}>不要點裡面的連結或付款。請改用官方 App、官網或電話查證。</Text>
        </View>
      )}
      {data.quality === "low" && <Text style={[s.p, { color: C.warn }]}>照片有些地方看不清楚，請對照原文確認。</Text>}
      {!scam && drafts.length === 0 && <Text style={s.p}>這則通知沒有需要處理的事。</Text>}

      {drafts.map((d, i) => (
        <DraftCard key={d.key} d={d} onEdit={(p) => edit(i, p)} />
      ))}

      <Text style={s.small}>這次花費約 NT${data.usage.costNtd.toFixed(2)}。結果可能有誤，請對照原文確認。</Text>
      {drafts.length > 0 && (
        <Pressable accessibilityRole="button" disabled={n === 0} onPress={onCreate} style={({ pressed }) => [s.primary, n === 0 && { opacity: 0.4 }, pressed && { opacity: 0.85 }]}>
          <Text style={s.primaryText}>建立 {n} 件事</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" onPress={onCancel} style={s.btn}>
        <Text style={s.btnText}>{drafts.length ? "不要建立" : "完成"}</Text>
      </Pressable>
    </ScrollView>
  );
}

function DraftCard({ d, onEdit }: { d: Draft; onEdit: (p: Parameters<typeof updateDraft>[1]) => void }) {
  // 日期、時間先存在畫面上，離開欄位時才驗證寫回（打字途中格式不完整很正常）
  const [date, setDate] = useState(d.date ?? "");
  const [time, setTime] = useState(d.time ?? "");
  const wear = d.type === "event" ? splitWearItems(d.title).items : [];
  const tags = [...d.entries, ...wear];
  return (
    <View style={[s.card, !d.include && { opacity: 0.55 }]}>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <Text style={s.label}>{TYPE_LABEL[d.type]}</Text>
        <Switch value={d.include} onValueChange={(v) => onEdit({ include: v })} trackColor={{ true: C.brand }} accessibilityLabel={`建立「${d.title}」`} />
      </View>
      <TextInput value={d.title} onChangeText={(v) => onEdit({ title: v })} style={[s.input, s.itemTitle]} accessibilityLabel="事項名稱" />
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={s.small}>{d.type === "event" ? "日期" : "期限"}（例：2026-12-24）</Text>
          <TextInput value={date} onChangeText={setDate} onEndEditing={() => onEdit({ date })} placeholder="原文沒寫" keyboardType="numbers-and-punctuation" style={s.input} accessibilityLabel="日期" />
        </View>
        {d.type === "event" && (
          <View style={{ width: 110 }}>
            <Text style={s.small}>時間</Text>
            <TextInput value={time} onChangeText={setTime} onEndEditing={() => onEdit({ time })} placeholder="--:--" keyboardType="numbers-and-punctuation" style={s.input} accessibilityLabel="時間" />
          </View>
        )}
      </View>
      {d.amountMinor != null && <Text style={s.text}>金額 NT${(d.amountMinor / 100).toLocaleString("en-US")}</Text>}
      {d.location && <Text style={s.text}>地點：{d.location}</Text>}
      {tags.length > 0 && <Tags items={tags} />}
      {d.hints.map((h) => (
        <Text key={h.text} style={[s.small, h.tone === "review" && { color: C.warn }]}>
          {h.tone === "review" ? "請確認：" : ""}
          {h.text}
        </Text>
      ))}
      <Text style={s.evidence}>原文：{d.evidence}</Text>
    </View>
  );
}

function Tags({ items }: { items: string[] }) {
  return (
    <View style={s.tags}>
      {items.map((t) => (
        <Text key={t} style={s.tag}>
          {t}
        </Text>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg },
  body: { padding: 20, gap: 16, paddingBottom: 48 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  brand: { color: C.brand, fontSize: 26, fontWeight: "700" },
  title: { color: C.ink, fontSize: 26, fontWeight: "700" },
  groupTitle: { color: C.ink, fontSize: 18, fontWeight: "700", marginTop: 4 },
  p: { color: C.soft, fontSize: 17, lineHeight: 26, flexShrink: 1 },
  small: { color: C.soft, fontSize: 14, lineHeight: 20 },
  card: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16, gap: 8 },
  taskRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  check: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: C.line, alignItems: "center", justifyContent: "center", marginTop: 2 },
  checkMark: { color: "#fff", fontSize: 16, fontWeight: "700" },
  doneText: { color: C.soft, textDecorationLine: "line-through" },
  label: { color: C.soft, fontSize: 15, fontWeight: "600" },
  text: { color: C.ink, fontSize: 17, lineHeight: 26, flexShrink: 1 },
  evidence: { color: C.soft, fontSize: 14, lineHeight: 20, backgroundColor: C.bg, borderRadius: 8, padding: 8 },
  itemTitle: { color: C.ink, fontSize: 18, fontWeight: "700" },
  link: { color: C.brand, fontSize: 16, textDecorationLine: "underline", paddingVertical: 4 },
  photo: { width: "100%", height: 320, borderRadius: 8, backgroundColor: C.bg },
  input: { minHeight: 48, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, fontSize: 17, color: C.ink, backgroundColor: "#fff" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { backgroundColor: C.bg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, fontSize: 15, color: C.ink, overflow: "hidden" },
  primary: { minHeight: 52, borderRadius: 26, backgroundColor: C.brand, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#fff", fontSize: 18, fontWeight: "700" },
  btn: { minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: C.brand, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  btnText: { color: C.brand, fontSize: 17, fontWeight: "600" },
});
