export type Membership = "connected" | "expired" | "suspended" | "offline";

export function origin(value?: string) {
  if (!value || !/^https:\/\/[a-z\d.-]+(:\d+)?\/?$/i.test(value)) return "";
  return value.replace(/\/$/, "");
}

// Expo development bundles on the iOS simulator can use the Mac loopback service.
export function platformOrigin(value?: string, dev = typeof __DEV__ !== "undefined" && __DEV__) {
  if (dev && value && /^http:\/\/(127\.0\.0\.1|localhost):3001\/?$/.test(value)) return value.replace(/\/$/, "");
  return origin(value);
}

// Only accept the authenticated user's own UID. Never upload device tasks or the PoC invite.
export async function checkMembership(
  base: string,
  token: string,
  uid: string,
  request: typeof fetch = fetch,
): Promise<Membership> {
  const url = platformOrigin(base);
  if (!url || !token || !uid) return "offline";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await request(url + "/api/me", {
      headers: { Authorization: "Bearer " + token },
      signal: controller.signal,
      redirect: "error",
    });
    if (res.status === 401) return "expired";
    if (res.status === 403) return "suspended";
    if (!res.ok) return "offline";
    const body = await res.json();
    return body?.id === uid ? "connected" : "offline";
  } catch {
    return "offline";
  } finally {
    clearTimeout(timer);
  }
}
