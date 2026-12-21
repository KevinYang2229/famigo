import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { AnthropicProvider } from "../../../packages/ai/src/anthropic-provider";
import { AnthropicImageProvider } from "../../../packages/ai/src/image-provider";
import { handlePocExtract, type PocDeps } from "../../../packages/ai/src/poc/handler";
import { CLAUDE_HAIKU_5_5, claudeCostNtd } from "../../../packages/core/src/claude-pricing";
import { HYPOTHETICAL_RATES } from "../../../packages/core/src/cost";

/**
 * Vercel 函式：POST /api/poc/extract（計畫 A，暫時性 PoC，非 API v1）。
 * 環境變數（只在伺服器，不加 VITE_）：
 *   ANTHROPIC_API_KEY   PoC 專用金鑰（Anthropic 端設每月花費上限）
 *   POC_INVITE_CODES    以逗號分隔的邀請碼（每組至少 6 字）
 *   POC_DAILY_LIMIT     每組碼每日次數（預設 20；同一實例內計數）
 * 不記錄原文、照片、轉錄或邀請碼。
 */
const MAX_BODY_BYTES = 4_400_000;
const counter = new Map<string, number>();
let text: AnthropicProvider | null = null;
let image: AnthropicImageProvider | null = null;

const todayTaipei = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage & { body?: unknown }): Promise<unknown | "TOO_LARGE"> {
  if (req.body !== undefined) return req.body; // Vercel 已解析 JSON
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY_BYTES) return "TOO_LARGE";
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  const requestId = randomUUID();
  if (req.method !== "POST") {
    res.setHeader("allow", "POST");
    return send(res, 405, { code: "VALIDATION_FAILED", message: "只接受 POST", requestId });
  }
  const codes = new Set(
    (process.env.POC_INVITE_CODES ?? "").split(",").map((s) => s.trim()).filter((s) => s.length >= 6),
  );
  if (!process.env.ANTHROPIC_API_KEY || codes.size === 0) {
    console.log(JSON.stringify({ requestId, status: 503, errorCode: "UNAVAILABLE", reason: "not_configured" }));
    return send(res, 503, { code: "UNAVAILABLE", message: "試用服務尚未開放。", requestId });
  }
  const body = await readBody(req);
  if (body === "TOO_LARGE") return send(res, 413, { code: "PAYLOAD_TOO_LARGE", message: "內容太大：照片請在 3MB 以內。", requestId });

  text ??= new AnthropicProvider();
  image ??= new AnthropicImageProvider();
  const deps: PocDeps = {
    inviteCodes: codes,
    extractText: (i) => text!.extract(i),
    extractImage: (i) => image!.extractImage(i),
    costNtd: (u) => claudeCostNtd(u, CLAUDE_HAIKU_5_5, HYPOTHETICAL_RATES.fxUsdToNtd),
    log: (e) => console.log(JSON.stringify(e)),
    newRequestId: () => requestId,
    timeoutMs: 50_000,
    dailyLimit: Number(process.env.POC_DAILY_LIMIT ?? 20) || 20,
    counter,
    today: todayTaipei,
  };
  const r = await handlePocExtract({ headers: req.headers, body }, deps);
  return send(res, r.status, r.body);
}
