import { describe, expect, it } from "vitest";
import { waitingForNewDate } from "./postponed";

describe("waitingForNewDate（D-8：延期且新日期未定）", () => {
  it.each([
    "原訂116年1月9日舉行之消防設備檢查，因故延期，新日期另行通知",
    "里民大會延期，日期另行公告。",
    "本週六的親師座談會改期，時間待定",
    "電梯保養延後辦理，新時間將再通知",
  ])("flags %s", (t) => expect(waitingForNewDate(t)).not.toBeNull());

  it.each([
    "12月24日運動會，如遇雨延期，另行通知", // 有條件的延期：原日期仍有效
    "若遇颱風停班停課，活動改期另訂",
    "繳費期限遇假日順延至次一上班日",
    "運動會延期至2027年1月9日舉行", // 新日期已公布
    "請於2027年1月15日前繳交午餐費600元",
  ])("does not flag %s", (t) => expect(waitingForNewDate(t)).toBeNull());
});
