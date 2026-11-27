// Person avatar: prefers a custom uploaded image (stored as a data: URL on
// Person.avatarUrl) and otherwise falls back to the cached gravatar/initials.
// Only data: URLs are used directly — synced remote avatar URLs would trip the
// applet CSP, so those defer to the gravatar path.

import { CachedAvatar } from "@/components/CachedAvatar";

export interface PersonAvatarProps {
  avatarUrl?: string | null;
  email: string | null;
  name: string | null;
  size?: number;
  shape?: "circle" | "square";
  className?: string;
}

export default function PersonAvatar({
  avatarUrl,
  email,
  name,
  size = 24,
  shape = "circle",
  className,
}: PersonAvatarProps) {
  const custom = avatarUrl && avatarUrl.startsWith("data:") ? avatarUrl : null;
  if (custom) {
    const radius = shape === "square" ? "rounded-md" : "rounded-full";
    return (
      <img
        src={custom}
        alt={name ?? ""}
        className={`comp-person-avatar shrink-0 ${radius} object-cover ${className ?? ""}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return <CachedAvatar email={email} name={name} size={size} shape={shape} className={className} />;
}
