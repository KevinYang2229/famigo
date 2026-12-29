import { ChildContext, ChildPicker, ChildManager, Welcome } from "./src/FamilySetup";
import { childFor, tasksForChild, linkChildren, type ChildProfile } from "./src/childProfiles";
import { ReminderSettings } from "./src/ReminderSettings";
import { defaults } from "./src/reminders";
import { eventBatch, frequencies, repeatDates, type Frequency } from "./src/repeat";
import { colors as C, cardSurface } from "./src/theme";
import { MascotHeader } from "./src/MascotHeader";
import { MascotSettings, useMascot } from "./src/Mascot";
import { DayBanner } from "./src/DayBanner";
import Ionicons from "@expo/vector-icons/Ionicons";
/**
 * Famigo 自用版（D-14，docs/poc/B-share-poc-plan.md）：
 * 待辦清單 → 整理新通知（分享進來／拍照／選照片／貼文字）→ 家長確認 → 存成待辦（預設存在手機，可逐筆同步）。
 * 會員逐次同意後由 Platform 整理。訪客保留原邀請碼試用流程。
 */
import { AppTabs, tabs, type Tab } from "./src/AppTabs";
import { MonthGrid, useToday } from "./src/MonthGrid";
import { byDate } from "./src/calendar";
import { toTask } from "@famigo/core/src/review";
import { homeSummary } from "./src/homeSummary";
import { noticeError, type NoticeResult } from "./src/memberNotice";
import { extractMemberNotice, MemberPanel, useMembership } from "./src/MemberPanel";
import { StatusBar } from "expo-status-bar";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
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
import { CONSENT_POINTS, extractMyNotice, taipeiToday } from "@famigo/contracts/src/poc-client";
import { POC_CONSENT_VERSION } from "@famigo/contracts/src/poc-constants";
import { splitWearItems } from "@famigo/contracts/src/display";
import { draftsFrom, formatDate, groupTasks, mapUrl, TYPE_LABEL, type Draft, type Task } from "@famigo/core/src/review";
import { preparePhoto } from "./src/photo";
import { usePendingShare } from "./src/usePendingShare";
import { manualEvent, normTime, reviewNotice, addFromDrafts, editTask, removeTask, toggleTask, updateDraft } from "./src/taskStore";
import { rescheduleReminders } from "./src/notify";
import { workspace, workspaceKeys, type Scope } from "./src/workspace";
import { loadChildren, loadPreferences, savePreferences, loadTasks, saveTasks, legacyCount, importLegacy } from "./src/storage";

const GUEST_ENDPOINT = "https://famigo-demo.vercel.app/api/poc/extract";
type Member = ReturnType<typeof useMembership>;
type Source = Exclude<ShareClass, { kind: "unsupported" }>;
type Screen = { k: "list" } | { k: "new" } | { k: "review"; data: NoticeResult; drafts: Draft[] } | { k: "edit"; id: string } | { k: "create"; date: string; child?:string };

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
  const [profiles,setProfiles]=useState(()=>loadChildren(scope));
  const guideKey="famigo.welcome."+scope;
  const [guide,setGuide]=useState(()=>{
    try {return tasks?.length===0 && SecureStore.getItem(guideKey)!=="done";} catch{return false;}
  });
  function closeGuide(){
    setGuide(false);
    try { SecureStore.setItem(guideKey,"done"); } catch { Alert.alert("無法儲存指南狀態"); }
  }
  const [legacy, setLegacy] = useState(() => (scope === "guest" ? 0 : legacyCount()));
  const [prefs,setPrefs]=useState(()=>loadPreferences(scope));
  const [retry,setRetry]=useState(0);
  const [warning,setWarning]=useState("");
  const mascot = useMascot(scope);
  const [day, setDay] = useState<string | null>(null);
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
    let live = true;
    void rescheduleReminders(prefs && tasks ? tasks : [], prefs ?? defaults).then(
      () => {if(live)setWarning("");},
      () => {if(live)setWarning("無法排定提醒，請確認手機通知權限後再試。");}
    );
    return () => {live=false;};
  }, [tasks,prefs,retry]);
  useEffect(()=>{
    if (!warning) return;
    const sub=AppState.addEventListener("change",state=>{if(state==="active")setRetry(n=>n+1);});
    return ()=>sub.remove();
  },[warning]);
  if (!tasks || !profiles)
    return (
      <SafeAreaView style={s.page}>
        <View style={s.body}>
          <Text style={s.p}>無法讀取待辦，已保留原檔。請重試或切換帳號。</Text>
          <Pressable accessibilityRole="button" onPress={() => {setTasks(loadTasks(scope));setProfiles(loadChildren(scope));}}>
            <Text style={s.brand}>重試</Text>
          </Pressable>
          <MemberPanel member={member} locked tasks={[]} onChange={() => false} onAdd={() => false} />
        </View>
      </SafeAreaView>
    );
  const commit = (next: Task[], change: "local" | "download" = "local", children=profiles) => {
    if (!alive.current) return false;
    try {
      const linked=linkChildren(children,next);
      saveTasks(scope, next, change,linked);
      setProfiles(linked);
      setTasks(next);
      return true;
    } catch {
      Alert.alert("手機儲存失敗", "請檢查剩餘空間後重試。");
      return false;
    }
  };
  const createTagged = (drafts:Draft[],ids:string[])=>{
    const next=addFromDrafts(tasks,drafts);
    const fresh=next.slice(tasks.length);
    const links=new Map(fresh.map((t,i)=>[t.id,ids[i]??""]));
    return commit(next,"local",linkChildren(profiles,next,links));
  }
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
    <SafeAreaView style={s.page} edges={screen.k === "list" ? ["top", "left", "right"] : undefined}>
      <StatusBar style="dark" />
      <ChildContext.Provider value={profiles}>
      {screen.k === "list" && (
        <TaskScreen
          guide={guide} closeGuide={closeGuide} replay={()=>setGuide(true)}
          saveChildren={next=>commit(tasks,"local",next)}
          reminders={<ReminderSettings value={prefs ?? {eve:"",day:"",event:""}}
            warning={prefs ? warning : "無法讀取提醒設定，已暫停提醒。請重新選擇。"}
            save={next=>{try {savePreferences(scope,next);setPrefs(next);}catch{Alert.alert("無法儲存提醒設定");}}}/>}
          mascot={mascot}
          tab={tab}
          day={day}
          setDay={setDay}
          onCreate={(date,child) => setScreen({ k: "create", date,child })}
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
      {screen.k === "create" && (
        <EditScreen
          initialChild={screen.child}
          task={toTask(manualEvent({title:"", date:screen.date, time:"", location:""}), "preview")}
          onSave={(patch, frequency, count, child) => {
            const drafts = eventBatch(tasksForChild(tasks,profiles,child), patch, frequency, count);
            if (!drafts.length) return Alert.alert("沒有新增行程", "這些行程都已經在清單中。");
            if (!createTagged(drafts,drafts.map(()=>child))) return;
            if (frequency !== "不重複" && drafts.length < count)
              Alert.alert("已新增 " + drafts.length + " 筆行程", "略過 " + (count - drafts.length) + " 筆重複行程。");
            setDay(drafts[0].date);
            setScreen({ k: "list" });
          }}
          onCancel={() => setScreen({ k: "list" })}
        />
      )}
      {screen.k === "edit" && (
        <EditScreen
          task={tasks.find((t) => t.id === screen.id)}
          onSave={(patch,_frequency,_count,child) => {
            if (!commit(editTask(tasks, screen.id, patch),"local",linkChildren(profiles,tasks,new Map([[screen.id,child]])))) return;
            if (day) setDay(patch.date.trim() || null);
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
          connected={member.state === "connected" && !member.busy}
          scope={scope}
          source={source}
          setSource={setSource}
          onCancel={done}
          onResult={(data) => setScreen({ k: "review", data, drafts: reviewNotice(tasks, draftsFrom(data.result)) })}
        />
      )}
      {screen.k === "review" && (
        <ReviewScreen
          data={screen.data}
          drafts={screen.drafts}
          setDrafts={(drafts) => setScreen({ ...screen, drafts })}
          onCancel={done}
          onCreate={(ids) => {
            if (!createTagged(screen.drafts,ids)) return;
            setDay(null);
            setTab("tasks");
            done();
          }}
        />
      )}
      </ChildContext.Provider>
    </SafeAreaView>
  );
}

/* ───────── 待辦清單 ───────── */

function TaskScreen({
  guide,closeGuide,replay,saveChildren,
  reminders,
  day, setDay, onCreate,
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
  guide:boolean;
  closeGuide:()=>void;
  replay:()=>void;
  saveChildren:(next:ChildProfile[])=>boolean;
  reminders: React.ReactNode;
  mascot: ReturnType<typeof useMascot>;
  day: string | null;
  setDay: (day: string | null) => void;
  onCreate: (date: string,child?:string) => void;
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
  const today = useToday();
  const profiles=useContext(ChildContext);
  const [filter,setFilter]=useState("");
  const selected=profiles.find(p=>p.id===filter);
  const filtered=selected?tasks.filter(t=>selected.taskIds.includes(t.id)):tasks;
  const dates = byDate(filtered);
  const [showPayments, setShowPayments] = useState(false);
  const homeView=useRef<React.ComponentRef<typeof ScrollView>>(null);
  const tasksView = useRef<React.ComponentRef<typeof ScrollView>>(null);
  function viewDay(date: string | null) {
    setFilter("");
    setDay(date);
    select("tasks");
    tasksView.current?.scrollTo({ y: 0, animated: false });
  }
  const g = groupTasks(filtered.filter(t => !t.done), today);
  const groups: [string, Task[]][] = day ? [["當日安排", dates.get(day) ?? []]] : [
    ["已經過期", g.overdue],
    ["這 7 天內", g.soon],
    ["之後", g.later],
    ["等待新日期", g.waiting],
    ["沒有日期", g.undated],
    ["已完成", filtered.filter(t => t.done)],
  ];
  const confirmDelete = (t: Task) =>
    Alert.alert("刪除這件事？", t.title, [
      { text: "取消", style: "cancel" },
      { text: "刪除", style: "destructive", onPress: () => onChange(removeTask(tasks, t.id)) },
    ]);

  const [chatMotion, setChatMotion] = useState<"think" | "stream" | "reply">();
  const chatView = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const followChat = useRef(false);
  const handleChatMotion = useCallback((motion?: "think" | "stream" | "reply") => {
    if (motion === "think") {
      followChat.current = true;
      requestAnimationFrame(() => {
        if (followChat.current) chatView.current?.scrollToEnd({ animated: true });
      });
    } else if (!motion) followChat.current = false;
    setChatMotion(motion);
  }, []);
  useEffect(() => {
    if (chatMotion !== "reply") return;
    const timer = setTimeout(() => {followChat.current=false;setChatMotion(undefined);}, 1150);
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
  const panel = (section: "home" | "family" | "chat" | "account") => (
    <MemberPanel
      onMotion={handleChatMotion}
      profile={mascot.profile}
      section={section}
      home={section === "home" ? {active:tab === "home",today} : undefined}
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
        compact={tab === "home" || tab === "chat"}
        profile={mascot.profile}
        streaming={chatMotion === "stream"}
        motion={chatMotion === "stream" ? "reply" : chatMotion ?? reaction?.mode}
        offline={member.state === "offline"}
        onPress={() => {
          reactTo({ mode: "wave", tab });
          select("account");
        }}
      />
      <ScrollView ref={homeView} style={pageStyle("home")} contentContainerStyle={s.body}>
        <Pressable accessibilityRole="button" accessibilityHint="開啟今日行事曆" onPress={() => viewDay(today)}>
          <DayBanner profile={mascot.profile} motion={reaction?.mode} caption={formatDate(today,today) + " · 個人待辦"}
            title={summary.today ? "今天有 " + summary.today + " 件待辦" : summary.late ? "還有待辦要跟進" : "今天沒有待辦"}
            detail={summary.late ? summary.late + " 件逾期 · 共 " + summary.pending + " 件未完成" : summary.firstToday?.title ?? (summary.pending ? "共 " + summary.pending + " 件未完成" : "留點時間給自己吧")}/>
        </Pressable>
        <View style={s.row}>
          <Pressable accessibilityRole="button" onPress={onNew} style={[s.primary,s.quick]}>
            <Ionicons name="scan-outline" size={21} color="white"/><Text style={s.primaryText}>整理新通知</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={()=>{select("tasks");onCreate(today)}} style={[s.btn,s.quick]}>
            <Ionicons name="add" size={22} color={C.brand}/><Text style={s.btnText}>手動新增</Text>
          </Pressable>
        </View>
        {guide && <Welcome connected={member.state==="connected"} close={closeGuide} go={page=>page==="account" && member.state==="guest"?account():select(page)}/>}
        {member.state === "connected" && panel("home")}
        <Pressable accessibilityRole="button" onPress={()=>viewDay(summary.tomorrow)} style={[s.card,{flexDirection:"row",alignItems:"center",gap:12}]}>
          <View style={s.badge}><Ionicons name="calendar-outline" size={22} color={C.leaf}/></View>
          <View style={{flex:1,gap:4}}>
            <Text style={s.itemTitle}>明天的個人安排 · {summary.next.length} 件</Text>
            <Text numberOfLines={1} style={s.small}>{summary.next[0]?.title ?? "查看明天的行事曆"}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.brand}/>
        </Pressable>
        {!!summary.payments.length && (
          <View style={{gap:8}}>
            <Pressable accessibilityRole="button" accessibilityState={{expanded:showPayments}}
              onPress={() => setShowPayments(!showPayments)} style={s.card}>
              <Text style={s.link}>含今天 7 日內待繳 · {summary.payments.length} 筆　{showPayments ? "收合" : "查看"}</Text>
              {summary.unknownAmounts < summary.payments.length &&
                <Text style={s.itemTitle}>已知金額 NT${(summary.knownAmount / 100).toLocaleString("en-US")}</Text>}
              {!!summary.unknownAmounts && <Text style={s.small}>{summary.unknownAmounts} 筆金額待確認</Text>}
            </Pressable>
            {showPayments && summary.payments.map(t => (
              <TaskRow key={t.id} t={t} today={today} onToggle={()=>toggle(t)} onEdit={()=>onEdit(t.id)} onDelete={()=>confirmDelete(t)} />
            ))}
          </View>
        )}
        {member.state === "guest" && <Text style={s.small}>訪客清單及角色設定由此裝置共用。</Text>}
        {member.state !== "connected" && (
          <Pressable accessibilityRole="button" style={s.card} onPress={account}>
            <Text style={s.link}>
              {member.state === "guest" ? "登入會員，使用家庭共享與 AI 助理" : "目前離線，前往重新驗證"}
            </Text>
          </Pressable>
        )}
        <View style={s.header}>
          <Text style={s.groupTitle}>個人待辦</Text>
          <Pressable accessibilityRole="button" onPress={() => viewDay(null)}>
            <Text style={s.link}>查看全部</Text>
          </Pressable>
        </View>
        {!summary.pending && (
          <View style={{alignItems:"center",paddingVertical:20,gap:8}}>
            <View style={s.badge}><Ionicons name="leaf-outline" size={24} color={C.leaf}/></View>
            <Text style={s.itemTitle}>{tasks.length ? "待辦都完成了" : "還沒有待辦"}</Text>
            <Text style={[s.small,{textAlign:"center"}]}>從 LINE 分享通知到 Famigo，就能整理成待辦。</Text>
          </View>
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
      <ScrollView ref={tasksView} style={pageStyle("tasks")} contentContainerStyle={s.body}>
        <View style={[s.header, {alignItems:"center"}]}>
          <SectionHeading page="tasks" />
          <Text style={s.small}>{filtered.filter(t=>!t.done).length} 件未完成</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={onNew}
          style={({ pressed }) => [s.primary, pressed && { opacity: 0.85 }]}
        >
          <Text style={s.primaryText}>整理新通知</Text>
        </Pressable>
        <View style={s.row}>
          <Pressable accessibilityRole="button" style={[s.btn,{flex:1}]} onPress={() => setDay(day ? null : today)}>
            <Text style={s.btnText}>{day ? "全部待辦" : "個人月曆"}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={[s.btn,{flex:1}]} onPress={() => onCreate(day ?? today,selected?.id)}>
            <Text style={s.btnText}>＋ 手動新增</Text>
          </Pressable>
        </View>
        <ChildPicker filter value={selected?.id??""} change={setFilter}/>
        {!!selected && !filtered.length && !day && <Text style={s.small}>這個孩子還沒有標記的待辦。</Text>}
        {day && <MonthGrid day={day} today={today} dates={dates} select={setDay} />}
        {!day && tasks.length === 0 && (
          <View style={[s.card, {alignItems:"center", paddingVertical:26}]}>
            <View style={s.badge}><Ionicons name="leaf-outline" size={24} color={C.leaf}/></View>
            <Text style={s.itemTitle}>記下家裡的大小事</Text>
            <Text style={[s.small, {textAlign:"center"}]}>點「整理新通知」，或從 LINE、照片分享通知給 Famigo，就能建立第一筆待辦。</Text>
          </View>
        )}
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
          {tasks.length > 0 && "點方框標示完成，點內容可以修改，長按可以刪除。"}未上傳的待辦預設存在手機，可逐筆同步，刪除 App
          將移除本機資料。可在「我的」設定提醒時間；通知不顯示事項名稱。
        </Text>
      </ScrollView>
      {(["family", "chat", "account"] as const).map((id) => (
        <ScrollView
          key={id}
          ref={id === "chat" ? chatView : undefined}
          onScrollBeginDrag={id === "chat" ? () => {followChat.current=false;} : undefined}
          onContentSizeChange={id === "chat" ? () => {
            if (followChat.current && tab === "chat") chatView.current?.scrollToEnd({ animated: false });
          } : undefined}
          style={pageStyle(id)}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={[s.body,id==="chat" && {flexGrow:1,paddingBottom:16}]}
        >
          {(id !== "chat" || member.state !== "connected") && <SectionHeading page={id} />}
          {id === "family" && member.state !== "guest" && <ChildManager save={saveChildren}/>}
          {id === "account" ? (
            <>
              <Pressable accessibilityRole="button" style={s.btn} onPress={()=>{replay();select("home");homeView.current?.scrollTo({y:0,animated:false})}}><Text style={s.btnText}>重新查看新手指南</Text></Pressable>
              {reminders}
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
  const child=childFor(useContext(ChildContext),t.id);
  const tags = [...(child?[child.icon+" "+child.name]:[]),...t.entries, ...wear.items];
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
  initialChild,
  task,
  onSave,
  onDelete,
  onCancel,
}: {
  initialChild?:string;
  task: Task | undefined;
  onSave: (p: { title: string; date: string; time: string; location: string }, frequency: Frequency, count: number, child:string) => void;
  onDelete?: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(onDelete ? task?.title ?? "" : "");
  const [date, setDate] = useState(task?.date ?? "");
  const [time, setTime] = useState(task?.time ?? "");
  const [location, setLocation] = useState(task?.location ?? "");
  const profiles=useContext(ChildContext);
  const [child,setChild]=useState(initialChild??childFor(profiles,task?.id??"")?.id??"");
  const [frequency, setFrequency] = useState<Frequency>("不重複");
  const [count, setCount] = useState(4);
  const dates = repeatDates(date, frequency, count);
  if (!task) return null;
  const valid = !!title.trim() && dates.length > 0 && normTime(time) !== undefined;
  return (
    <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>{onDelete ? "修改待辦" : "新增個人行程"}</Text>
      <View style={s.card}>
        <ChildPicker value={child} change={setChild}/>
        <Text style={s.label}>名稱</Text>
        <TextInput value={title} onChangeText={setTitle} placeholder="例如：週末家庭散步" style={[s.input, s.itemTitle]} accessibilityLabel="名稱" />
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
        {!onDelete && <>
          <Text style={s.label}>重複</Text>
          <View style={s.tags}>
            {frequencies.map(f => (
              <Pressable key={f} accessibilityRole="button" accessibilityState={{selected: frequency === f}}
                style={[s.repeatOption, frequency === f && {backgroundColor:C.peach}]} onPress={()=>setFrequency(f)}>
                <Text style={s.link}>{f}</Text>
              </Pressable>
            ))}
          </View>
          {frequency !== "不重複" && <>
            <View style={s.row}>
              <Pressable accessibilityRole="button" accessibilityLabel="減少次數" disabled={count<=2} style={s.repeatOption} onPress={()=>setCount(n=>Math.max(2,n-1))}><Text style={s.link}>−</Text></Pressable>
              <Text style={s.text}>共 {count} 次（含首次）</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="增加次數" disabled={count>=12} style={s.repeatOption} onPress={()=>setCount(n=>Math.min(12,n+1))}><Text style={s.link}>＋</Text></Pressable>
            </View>
            <Text style={s.small}>{dates.length ? "最後一次 " + dates[dates.length-1] + "。各次獨立儲存、修改及刪除，重複項目會略過。" : "重複行程需要有效的開始日期。"}</Text>
          </>}
        </>}
        {!valid && <Text style={s.small}>請確認名稱、日期和時間格式。</Text>}
      </View>
      <Pressable disabled={!valid} accessibilityRole="button" onPress={() => onSave({ title, date, time, location }, frequency, count,child)} style={({ pressed }) => [s.primary, !valid && {opacity:0.4}, pressed && { opacity: 0.85 }]}>
        <Text style={s.primaryText}>儲存</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onCancel} style={s.btn}>
        <Text style={s.btnText}>取消</Text>
      </Pressable>
      {onDelete && <Pressable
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
      </Pressable>}
    </ScrollView>
  );
}

/* ───────── 整理新通知 ───────── */

function NewScreen({
  connected,scope,source,
  setSource,
  onCancel,
  onResult,
}: {
  connected:boolean;
  scope:Scope;
  source: Source | null;
  setSource: (s: Source | null) => void;
  onCancel: () => void;
  onResult: (d: NoticeResult) => void;
}) {
  const [text, setText] = useState("");
  const guest = scope === "guest";
  const active=useRef<AbortController|null>(null);
  useEffect(()=>()=>{active.current?.abort();},[]);

  const [invite, setInvite] = useState("");
  const {invite:K_INVITE,consent:K_CONSENT}=workspaceKeys(scope);
  const [savedInvite, setSavedInvite] = useState<string | null>(null);
  const [consented, setConsented] = useState(false);
  const [consentSaved, setConsentSaved] = useState(false);
  useEffect(() => {
    if (!guest) setConsented(false);
  }, [guest, source, text, connected]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      if(!guest)return;
      setSavedInvite(await SecureStore.getItemAsync(K_INVITE));
      if ((await SecureStore.getItemAsync(K_CONSENT)) === POC_CONSENT_VERSION) {
        setConsentSaved(true);
        setConsented(true);
      }
    })();
  }, [guest,K_INVITE,K_CONSENT]);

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
  const canSend = !!input && (guest ? code.length >= 6 : connected) && consented && !busy;

  async function send() {
    if (!input || !canSend || active.current) return;
    const controller=new AbortController();
    active.current=controller;
    const timer=setTimeout(()=>controller.abort(),75000);
    if(!guest)setConsented(false);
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
      if(controller.signal.aborted)return;
      if(scope!=="guest"){
        const result=await extractMemberNotice(scope.slice(7),body,taipeiToday(),consented,controller.signal);
        if(!controller.signal.aborted)onResult(result);
        return;
      }
      const r = await extractMyNotice({ invite: code, input: body, referenceDate: taipeiToday() }, fetch, GUEST_ENDPOINT);
      if(controller.signal.aborted)return;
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
    } catch(e) {
      setErr(noticeError(e));
    } finally {
      clearTimeout(timer);
      active.current=null;
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>整理新通知</Text>
      <View style={s.noticeFields} pointerEvents={busy ? "none" : "auto"}>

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

      {!guest && !connected && <Text style={s.p}>請先重新驗證會員，再整理通知。</Text>}
      {guest && !savedInvite && (
        <View style={s.card}>
          <Text style={s.label}>邀請碼</Text>
          <TextInput value={invite} onChangeText={setInvite} autoCapitalize="none" autoCorrect={false} placeholder="輸入收到的邀請碼" style={s.input} accessibilityLabel="邀請碼" />
        </View>
      )}
      {!consentSaved && (
        <View style={s.card}>
          <Text style={s.label}>送出前請先了解</Text>
          {(guest ? CONSENT_POINTS : [
            "本次文字或照片會透過 Famigo Platform 傳給 Anthropic（Claude）辨識及整理，請先遮住姓名、證件號碼等個資。",
            "平台不保存原始通知與照片，Anthropic 可能依其條款暫存。確認草稿後才建立待辦。",
            "與家庭助理共用額度，每次整理扣 1 次，開始處理後失敗或取消仍可能扣次。",
          ]).map((p) => (
            <Text key={p} style={s.text}>
              • {p}
            </Text>
          ))}
          <View style={s.row}>
            <Switch disabled={busy || (!guest && (!input || !connected))} value={consented} onValueChange={setConsented} trackColor={{ true: C.brand }} accessibilityLabel="我已了解並同意" />
            <Text style={s.text}>我已了解並同意</Text>
          </View>
        </View>
      )}

      </View>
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
  data: NoticeResult;
  drafts: Draft[];
  setDrafts: (d: Draft[]) => void;
  onCancel: () => void;
  onCreate: (ids:string[]) => void;
}) {
  const [assign,setAssign]=useState<string[]>([]);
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
        <DraftCard key={d.key} child={assign[i]??""} change={id=>setAssign(prev=>{const next=prev.slice();next[i]=id;return next})} d={d} onEdit={(p) => edit(i, p)} />
      ))}

      <Text style={s.small}>{ "remaining" in data ? `今日剩餘 ${data.remaining} 次。` : `這次花費約 NT$${data.usage.costNtd.toFixed(2)}。` }結果可能有誤，請對照原文確認。</Text>
      {drafts.length > 0 && (
        <Pressable accessibilityRole="button" disabled={n === 0} onPress={()=>onCreate(drafts.flatMap((d,i)=>d.include?[assign[i]??""]:[]))} style={({ pressed }) => [s.primary, n === 0 && { opacity: 0.4 }, pressed && { opacity: 0.85 }]}>
          <Text style={s.primaryText}>建立 {n} 件事</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" onPress={onCancel} style={s.btn}>
        <Text style={s.btnText}>{drafts.length ? "不要建立" : "完成"}</Text>
      </Pressable>
    </ScrollView>
  );
}

function DraftCard({ d, onEdit,child,change }: { child:string;change:(id:string)=>void;d: Draft; onEdit: (p: Parameters<typeof updateDraft>[1]) => void }) {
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
      <ChildPicker value={child} change={change}/>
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

function SectionHeading({ page }: { page: Exclude<Tab, "home"> }) {
  const icons = { tasks: "checkbox-outline", family: "heart-outline", account: "person-outline", chat: "sparkles-outline" } as const;
  return (
    <View style={s.row}>
      <View style={[s.badge, { backgroundColor: C.peach }]}>
        <Ionicons name={icons[page]} size={22} color={C.brand} />
      </View>
      <Text style={s.title}>{page === "family" ? "我們的家" : tabs[page]}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg },
  badge: {width:44,height:44,borderRadius:16,alignItems:"center",justifyContent:"center",backgroundColor:C.sage},
  quick: {flex:1,flexDirection:"row",gap:6,borderRadius:16,minHeight:52},
  repeatOption: { minWidth:44, minHeight:44, alignItems:"center", justifyContent:"center", borderRadius:14, paddingHorizontal:8, backgroundColor:C.bg },
  noticeFields: { gap: 16 },
  body: { padding: 20,paddingTop:10, gap: 16, paddingBottom: 48 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  brand: { color: C.brand, fontSize: 26, fontWeight: "700" },
  title: { color: C.ink, fontSize: 26, fontWeight: "700" },
  groupTitle: { color: C.ink, fontSize: 18, fontWeight: "700", marginTop: 4 },
  p: { color: C.soft, fontSize: 17, lineHeight: 26, flexShrink: 1 },
  small: { color: C.soft, fontSize: 14, lineHeight: 20 },
  card: { ...cardSurface, padding: 16, gap: 8 },
  taskRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  check: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: C.outline, alignItems: "center", justifyContent: "center", marginTop: 2 },
  checkMark: { color: "#fff", fontSize: 16, fontWeight: "700" },
  doneText: { color: C.soft, textDecorationLine: "line-through" },
  label: { color: C.soft, fontSize: 15, fontWeight: "600" },
  text: { color: C.ink, fontSize: 17, lineHeight: 26, flexShrink: 1 },
  evidence: { color: C.soft, fontSize: 14, lineHeight: 20, backgroundColor: C.bg, borderRadius: 8, padding: 8 },
  itemTitle: { color: C.ink, fontSize: 18, fontWeight: "700" },
  link: { color: C.brand, fontSize: 16, fontWeight:"600", paddingVertical: 8 },
  photo: { width: "100%", height: 320, borderRadius: 8, backgroundColor: C.bg },
  input: { minHeight: 48, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, fontSize: 17, color: C.ink, backgroundColor: C.surface },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { backgroundColor: C.bg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, fontSize: 15, color: C.ink, overflow: "hidden" },
  primary: { minHeight: 52, borderRadius: 16, backgroundColor: C.brand, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#fff", fontSize: 18, fontWeight: "700" },
  btn: { minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: C.outline, alignItems: "center", justifyContent: "center", backgroundColor: C.surface },
  btnText: { color: C.brand, fontSize: 17, fontWeight: "600" },
});
