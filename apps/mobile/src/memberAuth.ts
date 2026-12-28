import { AuthClient, type SupportedStorage } from "@supabase/auth-js";
import { origin } from "./platform";

export function createMemberAuth(
  project: string,
  key: string | undefined,
  storage: SupportedStorage,
  request: typeof fetch = fetch,
) {
  if (!origin(project) || !key?.startsWith("sb_publishable_")) return null;
  return new AuthClient({
    url: origin(project) + "/auth/v1",
    headers: { apikey: key },
    storageKey: "famigo.auth." + origin(project).slice(8).replace(/:/g, "-"),
    storage,
    userStorage: storage,
    persistSession: true,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    fetch: request,
  });
}
