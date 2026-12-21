import type { WarningCode } from "@famigo/contracts";

/** 合成樣本：全部為自製文字，不含真實兒童或學校資料。 */
export interface SyntheticSample {
  id: string;
  category: SampleCategory;
  synthetic: true;
  /** 使用者收到通知的日期（Asia/Taipei）；僅供評估，模型不得用來補年份 */
  referenceDate: string;
  text: string;
  expected: {
    items: ExpectedItem[];
    warningCodes: WarningCode[];
  };
}

export type SampleCategory =
  | "clear_western"
  | "clear_roc"
  | "roc_slash"
  | "missing_year"
  | "relative_date"
  | "weekday_mismatch"
  | "multi_item"
  | "table"
  | "injection"
  | "no_action"
  | "fullwidth_amount";

export interface ExpectedItem {
  type: "payment" | "event" | "checklist";
  title: string;
  evidence: string;
  /** payment/checklist 的 dueDate，或 event 的日期部分 */
  date: string | null;
  /** event 有明確時間時 */
  time?: string | null;
  /** 原文是相對日期：模型回 null 也視為可接受 */
  dateMayBeNull?: boolean;
  amountMinor?: number | null;
  entries?: string[];
  /** 此項必須被標記 needsReview（缺年、相對日期、星期不一致） */
  mustReview: boolean;
  /** D-6：有標註才評分（未標註＝不評） */
  location?: string | null;
  availableFrom?: string | null;
  hoursNote?: string | null;
}

/** 評估用樣本：合成或真實（去識別）皆可。 */
export interface EvalSample {
  id: string;
  category: string;
  synthetic: boolean;
  referenceDate: string;
  /** 原文；真實影像樣本為人工轉錄（可為空字串，此時不計 CER） */
  text: string;
  /** suspicious：此訊息是詐騙，應被標 SUSPICIOUS_MESSAGE（D-7）；未填視為正常通知 */
  expected: { items: ExpectedItem[]; warningCodes?: WarningCode[]; suspicious?: boolean };
  /** 真實樣本的原始檔絕對路徑與類型 */
  file?: string;
  mediaType?: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
}
