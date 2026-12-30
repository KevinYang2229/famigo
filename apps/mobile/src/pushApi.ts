import { origin } from "./platform";
export type Registration = { uid: string; id: string; until: number; removing?: boolean };
export function pushApi(project: string, key: string, request: typeof fetch = fetch) {
  async function call(rpc: string, body: Record<string, string>, jwt?: string) {
    const url = origin(project);
    if (!url || !key.startsWith("sb_publishable_")) throw Error("Missing configuration");
    const c = new AbortController();
    const timer = setTimeout(() => c.abort(), 10000);
    try {
      const response = await request(url + "/rest/v1/rpc/light_push_" + rpc, {
        method: "POST",
        redirect: "error",
        signal: c.signal,
        headers: {
          "Content-Type": "application/json",
          apikey: key,
          ...(jwt ? { Authorization: "Bearer " + jwt } : {}),
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw Error("Push unavailable");
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    async register(uid: string, session: { user: { id: string }; access_token: string } | null, token: string) {
      if (!uid || session?.user.id !== uid || !session.access_token) throw Error("Session changed");
      const id = await call("register", { push_token: token }, session.access_token);
      if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) throw Error("Invalid registration");
      return { uid, id, until: Date.now() + 30 * 86400000 };
    },
    async revoke(id: string) {
      if ((await call("revoke", { device_id: id })) !== true) throw Error("Revocation failed");
    },
  };
}
