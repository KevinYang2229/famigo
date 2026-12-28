/**
 * 讀取分享入口存好的內容（計畫 B）。分享入口不再直接跳回 App（會讓 LINE 卡住，見 patches/expo-share-intent），
 * 所以 App 每次打開或回到前景時，主動向原生模組要「文字／照片／網址」三種，有內容就顯示。
 */
import { useCallback, useEffect, useRef, useEffectEvent } from "react";
import { AppState } from "react-native";
import { ShareIntentModule, parseShareIntent, type ShareIntent } from "expo-share-intent";

const SCHEME = "famigo";
const KEY = `${SCHEME}ShareKey`;
const KINDS = ["media", "text", "weburl"] as const;

const hasContent = (s: ShareIntent | null) => Boolean(s && (s.text?.trim() || s.webUrl || (s.files && s.files.length > 0)));

export function usePendingShare(onShare: (share: ShareIntent) => boolean) {
  const last = useRef("");
  const receive = useEffectEvent(onShare);
  const clear = useCallback(() => {
    ShareIntentModule?.clearShareIntent(KEY);
    last.current = "";
  }, []);

  const check = useCallback(() => {
    // 三種都問；沒有該類型的內容時原生模組不會送事件，或送出空內容（由 hasContent 過濾）
    for (const k of KINDS) void ShareIntentModule?.getShareIntent(`${SCHEME}://dataUrl=${KEY}#${k}`);
  }, []);

  useEffect(() => {
    const sub = ShareIntentModule?.addListener("onChange", (e: { value?: unknown }) => {
      try {
        const parsed = parseShareIntent(e.value as string, { scheme: SCHEME });
        // 回到前景會重讀同一份內容；內容沒變就不更新，避免把已顯示的整理結果清掉
        if (parsed && hasContent(parsed) && last.current !== JSON.stringify(parsed)) {
          last.current = JSON.stringify(parsed);
          if (!receive(parsed)) clear();
        }
      } catch {
        // 解析失敗代表不是這種類型，忽略
      }
    });
    check();
    const app = AppState.addEventListener("change", (s) => s === "active" && check());
    return () => {
      sub?.remove();
      if (last.current) clear();
      app.remove();
    };
  }, [check, clear]);

  return clear;
}
