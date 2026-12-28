// Person avatar: prefers a custom uploaded image (stored as a data: URL on
// Person.avatarUrl) and otherwise falls back to the cached gravatar/initials.
// Only data: URLs are used directly — synced remote avatar URLs would trip the
// applet CSP, so those defer to the gravatar path.

import { CachedAvatar } from "./CachedAvatar.js";

export interface PersonAvatarProps {
  avatarUrl?: string | null;
  email: string | null;
  name: string | null;
  size?: number;
  className?: string;
}

export default function PersonAvatar({
  avatarUrl,
  email,
  name,
  size = 24,
  className,
}: PersonAvatarProps) {
  const custom = avatarUrl && avatarUrl.startsWith("data:") ? avatarUrl : null;
  if (custom) {
    return (
      <img
        src={custom}
        alt={name ?? ""}
        className={`comp-person-avatar shrink-0 object-cover ${className ?? ""}`}
        style={{ width: size, height: size, borderRadius: Math.min(10, Math.round(size * 0.22)) }}
      />
    );
  }
  return <CachedAvatar email={email} name={name} size={size} className={className} />;
}
