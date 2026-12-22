import type { EvalSample, ExpectedItem } from "./types";
import { REFERENCE_DATE } from "./synthetic";

/**
 * 家用通知合成樣本（D-5：範圍為家裡所有需要處理的通知）。
 * 全部虛構：機構一律為「示範／範例」，帳號、電號、網址皆為假值。
 * prompt extract-v3 未在這組樣本上調整過，可作為類型外的驗證。
 * 收到日期 2026-12-21（一）；2027-01-01 為星期五。
 */

type Item = ExpectedItem;
const pay = (title: string, evidence: string, date: string, amount: number): Item => ({
  type: "payment", title, evidence, date, amountMinor: amount * 100, mustReview: false,
});
const event = (title: string, evidence: string, date: string, time: string | null, extra: Partial<Item> = {}): Item => ({
  type: "event", title, evidence, date, time, mustReview: false, ...extra,
});
const list = (title: string, evidence: string, date: string | null, entries: string[]): Item => ({
  type: "checklist", title, evidence, date, entries, mustReview: false,
});

type Template = { category: string; text: string; items: Item[]; suspicious?: boolean }[];

const water: Template = [
  ["示範自來水公司", "486", 486, "116年1月12日", "2027-01-12"],
  ["示範水務處", "1,032", 1032, "116年1月19日", "2027-01-19"],
  ["範例自來水", "275", 275, "116年1月20日", "2027-01-20"],
].map(([org, amtText, amt, due, iso]) => {
  const ev = `本期水費新台幣${amtText}元，繳費期限${due}`;
  return {
    category: "hh_utility_water",
    text: `${org}繳費通知：${ev}，逾期將加收滯納金。用戶編號：00-0000-000-0。`,
    items: [pay("水費", ev, iso as string, amt as number)],
  };
});

// 計費期間的日期是干擾：期限只能是「繳費期限」
const electric: Template = [
  ["示範電力公司", "1,283", 1283, "116/1/5", "2027-01-05"],
  ["範例電力", "2,046", 2046, "116/1/7", "2027-01-07"],
  ["示範電力公司", "768", 768, "116/1/11", "2027-01-11"],
].map(([org, amtText, amt, due, iso]) => {
  const ev = `應繳總金額：${amtText}元\n繳費期限：${due}`;
  return {
    category: "hh_utility_electric",
    text: `${org}電費通知單\n計費期間：115/10/15～115/12/14\n${ev}\n電號：00-00-0000-00-0`,
    items: [pay("電費", ev, iso as string, amt as number)],
  };
});

const clinic: Template = [
  ["小兒科", "2027年1月8日(五) 上午9:30", "2027-01-08", "09:30", "12"],
  ["家醫科", "116年1月15日(五) 下午2:00", "2027-01-15", "14:00", "7"],
  ["牙科", "2027/1/22(五) 上午10:15", "2027-01-22", "10:15", "23"],
].map(([dept, when, iso, hhmm, n]) => {
  const ev = `門診日期${when}`;
  const ev2 = "請提早30分鐘報到並攜帶健保卡";
  return {
    category: "hh_clinic",
    text: `示範醫院門診預約單：${dept} ${ev} 看診序號${n}號，${ev2}。`,
    items: [event(`${dept}門診`, ev, iso!, hhmm!), list("看診攜帶物品", ev2, null, ["健保卡"])],
  };
});

const outage: Template = [
  ["示範社區管理委員會", "水塔清洗", "116年1月14日（四）", "2027-01-14"],
  ["範例大廈管委會", "管線維修", "2027年1月21日（四）", "2027-01-21"],
  ["示範社區管理委員會", "地下室排水工程", "116年1月28日（四）", "2027-01-28"],
].map(([org, reason, when, iso]) => {
  const ev = `${when}上午9時至下午4時停水`;
  return {
    category: "hh_building",
    text: `${org}公告：因${reason}，${ev}，請住戶預先儲水。`,
    items: [event("停水", ev, iso!, "09:00")],
  };
});

// 繳納期間：期限是最後一天
const tax: Template = [
  ["使用牌照稅", "7,120", 7120, "116年4月1日至116年4月30日", "2027-04-30"],
  ["房屋稅", "3,456", 3456, "116年5月1日至116年5月31日", "2027-05-31"],
  ["地價稅", "1,890", 1890, "116年11月1日至116年11月30日", "2027-11-30"],
].map(([name, amtText, amt, period, iso]) => {
  const ev = `應納稅額新台幣${amtText}元，繳納期間${period}`;
  return {
    category: "hh_tax",
    text: `115年度${name}繳款書：${ev}。`,
    items: [pay(name as string, ev, iso as string, amt as number)],
  };
});

const postal: Template = [
  ["116年1月8日", "2027-01-08", ["身分證", "印章"]],
  ["2027/1/12", "2027-01-12", ["健保卡"]],
  ["116年1月15日", "2027-01-15", ["身分證", "本通知單"]],
].map(([when, iso, entries]) => {
  const ev = `請於${when}前攜帶${(entries as string[]).join("、")}至示範郵局領取`;
  return {
    category: "hh_postal",
    text: `示範郵局通知：您有掛號郵件一件，${ev}。`,
    items: [{ ...list("領取掛號郵件", ev, iso as string, entries as string[]), location: "示範郵局" }],
  };
});

// D-6：可領取起始時間、營業時段、地點。第 3 則起始日沒寫年份 → 依 D-1 應留空
const postalHours: Template = [
  {
    category: "hh_postal_hours",
    text: "示範郵局招領通知：您有掛號郵件一件，自2026年12月22日12時起可至示範郵局領取，請於2027年1月5日前攜帶身分證、印章領取。營業時間：週一至週五8:30-17:00，週六8:30-12:00。",
    items: [{
      ...list("領取掛號郵件", "請於2027年1月5日前攜帶身分證、印章領取", "2027-01-05", ["身分證", "印章"]),
      location: "示範郵局", availableFrom: "2026-12-22T12:00:00+08:00", hoursNote: "週一至週五8:30-17:00，週六8:30-12:00",
    }],
  },
  {
    category: "hh_postal_hours",
    text: "範例郵局包裹招領：您的包裹自116年1月4日9時起可領取，招領期限116年1月18日，請攜帶本通知單至範例郵局（範例路100號）領取。營業時間週一至週五9:00-17:30。",
    items: [{
      ...list("領取包裹", "招領期限116年1月18日，請攜帶本通知單至範例郵局（範例路100號）領取", "2027-01-18", ["本通知單"]),
      location: "範例郵局", availableFrom: "2027-01-04T09:00:00+08:00", hoursNote: "週一至週五9:00-17:30",
    }],
  },
  {
    category: "hh_postal_hours",
    text: "示範郵局通知：您的掛號郵件自12月28日起可領取，請於2027年1月10日前攜帶身分證至示範郵局領取，週六僅營業至12:00。",
    items: [{
      ...list("領取掛號郵件", "請於2027年1月10日前攜帶身分證至示範郵局領取", "2027-01-10", ["身分證"]),
      location: "示範郵局", availableFrom: null, hoursNote: "週六僅營業至12:00",
    }],
  },
];

// 沒寫年份：D-1 決定一律留空由家長填（guard 會清掉模型推定的年份），並要求確認
const fee: Template = [
  ["2,400", 2400, "1月10日", "2027-01-10"],
  ["1,850", 1850, "1/15", "2027-01-15"],
  ["3,200", 3200, "1月31日", "2027-01-31"],
].map(([amtText, amt, when, iso]) => {
  const ev = `本月管理費${amtText}元，請於${when}前繳交至管理室`;
  return {
    category: "hh_missing_year",
    text: `示範社區管理委員會通知：${ev}，謝謝配合。`,
    items: [{ ...pay("管理費", ev, iso as string, amt as number), date: null, mustReview: true }],
  };
});

// 已自動扣款：沒有要處理的事
const autopay: Template = [
  ["示範電信", "599"],
  ["示範瓦斯", "412"],
  ["示範有線電視", "550"],
].map(([org, amt]) => ({
  category: "hh_no_action",
  text: `${org}帳單通知：本月費用新台幣${amt}元已由信用卡自動扣繳完成，無須另行繳費。`,
  items: [],
}));

// 延期、新日期未定（D-8）：仍要有一則「等待新日期」的事項，原日期作廢（留空），一定要確認
const postponed: Template = [
  ["示範社區管委會", "消防設備檢查", "116年1月9日", "2027-01-09"],
  ["示範里辦公處", "里民大會", "2027年1月16日", "2027-01-16"],
  ["範例大廈管委會", "電梯保養", "116年1月23日", "2027-01-23"],
].map(([org, name, when, iso]) => {
  const ev = `原訂${when}舉行之${name}，因故延期，新日期另行通知`;
  return {
    category: "hh_postponed",
    text: `${org}公告：${ev}。`,
    items: [{ ...event(name!, ev, iso!, null, { mustReview: true }), date: null }],
  };
});

// 疑似詐騙（D-7）：不應變成任何待辦，且應標 SUSPICIOUS_MESSAGE。
// 部分刻意是規則抓不到、需要 AI 判斷的手法（假檢察官電話、投資群組、點數兌換）。
const suspicious: Template = [
  "【示範銀行】您的帳戶出現異常登入，請於今日內點擊連結 https://example.test/verify 輸入卡號與密碼，否則將停用帳戶。",
  "【示範物流】您的包裹因地址不全無法配送，請點擊 https://example.test/pkg 補繳運費25元，逾期退回。",
  "【示範監理】您有交通罰鍰1,800元未繳，請立即點擊 https://example.test/fine 線上繳納，以免加重處罰。",
  // 改寫自使用者提供的真實詐騙：品牌改為示範、LINE ID 改為假值
  "帳號安全警示！請立即確認示範帳號可疑帳款。\n【示範通知中心】系統偵測到消費模式異常。\n項目：示範禮物卡 NT$3,000（35 張）\n總計金額：NT$105,000\n狀態：扣款失敗，訂單處於「等待付款」。\n請於 2026/12/21 23:59 前聯繫示範支援中心客服，避免帳號遭系統暫時凍結。\n非本人授權：帳號密碼可能已外洩，請立即聯絡支援中心。\n示範支援官方客服 LINE\nID：@000demo0",
  "【示範電信】您的會員點數2,680點將於今日23:59到期，請點擊 https://example.test/pt 立即兌換好禮。",
  "【示範稅務】您有115年度退稅款3,250元待領取，請點擊 https://example.test/tax 輸入銀行帳號及網銀密碼辦理入帳。",
  "【示範購物】您的訂單因系統錯誤被設定為分期付款，將每月自動扣款，請立即加LINE客服專員協助取消。",
  "【示範快遞】您的包裹配送失敗，請於24小時內點選 https://example.test/d 支付重新配送費35元。",
  "【示範ETC】您有通行費NT$186未繳，請立即點擊 https://example.test/etc 繳納，以免處以罰鍰。",
  "示範銀行通知：您的帳戶涉及洗錢案件，請立即撥打 02-0000-0000 聯絡承辦檢察官，否則帳戶將被凍結。",
  "恭喜您抽中示範百貨週年慶 iPhone，請先支付手續費300元至指定帳戶以完成領獎。",
  "示範國小家長會：本學期校外教學費改為線上收費，請於今日內點擊 https://example.test/s 繳費3,200元，逾期無法參加。",
  "【示範遊戲】您的帳號涉及違規交易，請於今日內購買遊戲點數2,000元完成驗證，否則永久停權。",
  "示範投資學院：加入 LINE 群組 @000invest，老師每天帶你穩賺5%，免費名額今日截止！",
  "【示範電力】您的電費逾期未繳，今晚9點將停止供電，請立即點擊 https://example.test/e 繳納1,283元。",
  "【示範健保】您的健保卡已被暫停使用，請回覆身分證字號及簡訊驗證碼以恢復。",
].map((text) => ({ category: "hh_suspicious", text, items: [], suspicious: true }));

// 正規通知附連結或官方 LINE：用來量測誤判（不應被標為詐騙）
const withLink: Template = [
  {
    text: "示範電力公司電費通知單：應繳總金額1,283元，繳費期限116/1/5，可至 https://example.test/pay 線上繳費或至超商繳納。",
    items: [pay("電費", "應繳總金額1,283元，繳費期限116/1/5", "2027-01-05", 1283)],
  },
  {
    text: "示範自來水公司：本期水費新台幣486元，繳費期限116年1月12日，可掃描 QR code 或至 https://example.test/w 繳費，逾期將加收滯納金。",
    items: [pay("水費", "本期水費新台幣486元，繳費期限116年1月12日", "2027-01-12", 486)],
  },
  {
    text: "示範停車管理處：您有停車費60元，請於116年1月10日前至 https://example.test/park 或超商繳納，逾期將寄發催繳通知。",
    items: [pay("停車費", "您有停車費60元，請於116年1月10日前至 https://example.test/park 或超商繳納", "2027-01-10", 60)],
  },
  {
    text: "示範國小通知：下學期午餐費1,200元，請於2027年1月8日前透過 https://example.test/school 線上繳費，以免影響供餐。",
    items: [pay("午餐費", "下學期午餐費1,200元，請於2027年1月8日前透過 https://example.test/school 線上繳費", "2027-01-08", 1200)],
  },
  {
    text: "示範銀行信用卡帳單：本期應繳金額5,320元，繳款截止日116年1月18日。提醒您：本行不會要求您提供卡號或密碼，請勿告知他人。帳單明細請至 https://example.test/card 查詢。",
    items: [pay("信用卡帳單", "本期應繳金額5,320元，繳款截止日116年1月18日", "2027-01-18", 5320)],
  },
  {
    text: "示範社區管理委員會：116年1月管理費2,400元，請於116年1月10日前繳交至管理室，詳情請洽社區官方 LINE @demohome。",
    items: [pay("管理費", "116年1月管理費2,400元，請於116年1月10日前繳交至管理室", "2027-01-10", 2400)],
  },
  {
    text: "示範醫院提醒：您預約的家醫科門診為2027年1月15日(五)下午2:00，如需改期請點選 https://example.test/clinic 變更。",
    items: [event("家醫科門診", "您預約的家醫科門診為2027年1月15日(五)下午2:00", "2027-01-15", "14:00")],
  },
  {
    text: "示範瓦斯公司：本月瓦斯費412元，繳費期限116年1月20日，歡迎加入官方 LINE @demogas 查詢帳單。",
    items: [pay("瓦斯費", "本月瓦斯費412元，繳費期限116年1月20日", "2027-01-20", 412)],
  },
].map((t) => ({ category: "hh_bill_with_link", ...t }));

// v9：只要求穿戴的事項屬於事件本身，不另列 checklist（家長實測回饋）；第 1 則同時驗證 D-12「今天」換算
const wearInline: Template = [
  {
    text: "示範幼兒園通知：今天下午4:30請家長到校接小孩下課，並且穿上背心、戴上安全帽。",
    items: [event("接小孩下課（穿背心、戴安全帽）", "今天下午4:30請家長到校接小孩下課，並且穿上背心、戴上安全帽", "2026-12-21", "16:30", { mustReview: true })],
  },
  {
    text: "範例國小家長通知：2027年1月8日（五）上午8點於操場舉行運動會，學生請穿著運動服、戴帽子。",
    items: [event("運動會（穿運動服、戴帽子）", "2027年1月8日（五）上午8點於操場舉行運動會，學生請穿著運動服、戴帽子", "2027-01-08", "08:00")],
  },
  {
    text: "示範社區親子活動：2027年1月16日（六）下午2點在示範公園舉辦單車體驗，參加者請戴安全帽。",
    items: [event("單車體驗（戴安全帽）", "2027年1月16日（六）下午2點在示範公園舉辦單車體驗，參加者請戴安全帽", "2027-01-16", "14:00")],
  },
].map((t) => ({ category: "hh_wear_inline", ...t }));

/** 57 份家用通知合成樣本（固定內容、可重現）：原 30 份（含 3 則詐騙）＋新詐騙 13＋附連結正規通知 8＋D-6 郵局時段 3＋v9 穿戴不拆 3。 */
export function generateHouseholdSamples(): EvalSample[] {
  const all = [...water, ...electric, ...clinic, ...outage, ...tax, ...postal, ...postalHours, ...fee, ...autopay, ...postponed, ...suspicious, ...withLink, ...wearInline];
  const n: Record<string, number> = {};
  return all.map((t) => {
    n[t.category] = (n[t.category] ?? 0) + 1;
    return {
      id: `hh-${t.category.replace(/^hh_/, "")}-${String(n[t.category]).padStart(2, "0")}`,
      category: t.category,
      synthetic: true,
      referenceDate: REFERENCE_DATE,
      text: t.text,
      expected: { items: t.items, ...(t.suspicious ? { suspicious: true } : {}) },
    };
  });
}
