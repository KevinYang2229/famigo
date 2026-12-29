export const memberIcons = ["", "🦉", "🦊", "🐻", "🐰", "🐱", "🐶", "🐼", "🐨"] as const;
export function ownerIcons(members: { id: string; nickname: string }[], read: (id: string) => string) {
  const icons = new Map<string, string>();
  for (const member of members) {
    const owner = member.nickname + " · " + member.id.slice(-6);
    icons.set(owner, icons.has(owner) ? "" : read(member.id));
  }
  return icons;
}
