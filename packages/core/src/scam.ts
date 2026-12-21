import { normalizeText } from "./dates";

/**
 * 疑似詐騙規則（D-7）。不依賴 zod，可直接給 Web demo 使用（解釋「為什麼可疑」）。
 * 多個典型特徵同時出現才算可疑，避免正規帳單附官方繳費連結被誤判。
 * 啟發式、不保證完整；系統永遠不宣稱訊息「安全」。
 */

export type ScamSignalKind = "credential" | "payLink" | "contact" | "giftCard" | "prepay" | "urgent" | "threat" | "link";

export interface ScamSignal {
  kind: ScamSignalKind;
  /** 給家長看的白話原因 */
  label: string;
  /** 觸發的原文片段 */
  match: string;
}

const LABEL: Record<ScamSignalKind, string> = {
  credential: "要你輸入或回覆密碼、卡號或驗證碼",
  payLink: "要你點連結付款",
  contact: "要你加 LINE 或聯絡非官方客服",
  giftCard: "要你購買禮物卡或遊戲點數",
  prepay: "要你先付錢才能領獎或退款",
  urgent: "限時催促，要你立刻處理",
  threat: "用凍結、停用等後果威脅",
  link: "附上要你點的連結",
};

const LINK_RE = /https?:\/\/\S+|www\.\S+|bit\.ly|reurl\.cc|短網址/i;
const CREDENTIAL_ASK_RE = /(?:輸入|提供|回覆|告知|填寫).{0,12}(?:密碼|卡號|驗證碼|安全碼|CVV|OTP|網銀帳號)/i;
const CREDENTIAL_RE = /(?:輸入|提供|回覆|告知|填寫).{0,12}(?:密碼|卡號|驗證碼|安全碼|CVV|OTP|網銀帳號)|(?:密碼|卡號|驗證碼|安全碼|CVV|OTP|網銀帳號)/i;
const SAFE_ADVICE_RE = /(?:請勿|切勿|不要|不會).{0,12}(?:密碼|卡號|驗證碼|安全碼)/;
/** 判斷用：催促或威脅（與 v4 評估時相同，勿任意擴充以免結果與評估不一致） */
const PRESSURE_RE = /立即|立刻|馬上|今日內|今天內|\d+\s*小時內|否則|以免|停用|凍結|註銷|退回/;
/** 顯示原因用：只看催促的字眼 */
const URGENT_RE = /立即|立刻|馬上|今日內|今天內|\d+\s*小時內|\d{1,2}:\d{2}\s*前|否則|以免|逾時/;
const PAY_VIA_LINK_RE = /(?:點擊|點選|點此|點開|點入).{0,30}(?:繳|付|支付|轉帳|匯款)/;
/** 導向非官方管道：LINE ID、加 LINE 客服專員 */
const CONTACT_RE = /(?:LINE|賴)\s*(?:ID)?\s*[:：]\s*@[\w.-]{4,}|加.{0,4}(?:LINE|賴).{0,6}(?:客服|專員)|(?:客服|專員)\s*(?:LINE|賴)/i;
/** 禮物卡、遊戲點數：常見的詐騙付款方式 */
const GIFT_CARD_RE = /禮物卡|gift\s*card|遊戲點數|點數卡|儲值卡/i;
const THREAT_RE = /凍結|停用|停權|註銷|鎖定|提告|法律責任/;
const PREPAY_PRIZE_RE = /(?:中獎|抽中|領獎|退稅|退款).{0,30}(?:先|請).{0,8}(?:支付|繳|匯|轉帳)/;

/** 列出訊息中出現的所有可疑特徵（不論是否足以判定為詐騙）。 */
export function scamSignals(text: string): ScamSignal[] {
  const t = normalizeText(text);
  const out: ScamSignal[] = [];
  const add = (kind: ScamSignalKind, re: RegExp) => {
    const m = re.exec(t);
    if (m) out.push({ kind, label: LABEL[kind], match: m[0] });
  };
  if (!SAFE_ADVICE_RE.test(t)) {
    const ask = CREDENTIAL_ASK_RE.exec(t);
    const any = CREDENTIAL_RE.exec(t);
    if (ask) out.push({ kind: "credential", label: LABEL.credential, match: ask[0] });
    else if (any) out.push({ kind: "credential", label: "提到密碼、卡號等敏感資料", match: any[0] });
  }
  add("payLink", PAY_VIA_LINK_RE);
  add("contact", CONTACT_RE);
  add("giftCard", GIFT_CARD_RE);
  add("prepay", PREPAY_PRIZE_RE);
  add("urgent", URGENT_RE);
  add("threat", THREAT_RE);
  add("link", LINK_RE);
  return out;
}

/** 是否疑似詐騙；回傳最關鍵的觸發片段，無則 null。 */
export function looksSuspicious(text: string): string | null {
  const t = normalizeText(text);
  const link = LINK_RE.test(t);
  const pressure = PRESSURE_RE.test(t);
  const cred = SAFE_ADVICE_RE.test(t) ? null : CREDENTIAL_RE.exec(t);
  if (cred && (link || pressure)) return cred[0];
  const pay = PAY_VIA_LINK_RE.exec(t);
  if (pay && link && pressure) return pay[0];
  const contact = CONTACT_RE.exec(t);
  if (contact && (pressure || THREAT_RE.test(t))) return contact[0];
  const gift = GIFT_CARD_RE.exec(t);
  if (gift && (pressure || THREAT_RE.test(t))) return gift[0];
  const prize = PREPAY_PRIZE_RE.exec(t);
  if (prize) return prize[0];
  return null;
}

/** 判定為可疑時，列出白話原因與原文片段；不可疑時為空陣列（單一特徵不列原因）。 */
export function scamReasons(text: string): ScamSignal[] {
  return looksSuspicious(text) ? scamSignals(text) : [];
}
