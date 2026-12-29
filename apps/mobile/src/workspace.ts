import type { Membership } from "./platform";

export type Scope = "guest" | `member-${string}`;
export function workspace(state: Membership | "guest", uid: string, verified: string, ready: boolean): Scope | null {
  if (!ready) return null;
  if (state === "guest") return "guest";
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(uid) || verified !== uid) return null;
  return state === "connected" || state === "offline" ? `member-${uid}` : null;
}

export function workspaceKeys(scope: Scope) {
  return {
    mascot: `famigo.mascot.${scope}`,
    file: `famigo-tasks-${scope}.json`,
    invite: `famigo.invite.${scope}`,
    consent: `famigo.consent.${scope}`,
  };
}
