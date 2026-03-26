import { DICEBEAR_BASE } from "@music-player/shared";

export function getAvatarUrl(
  displayName: string,
  avatarUrl: string | null,
  avatarStyle: string | null | undefined,
  avatarSeed?: string | null,
): string | null {
  if (avatarStyle) {
    const seed = avatarSeed ?? displayName;
    return `${DICEBEAR_BASE}/${avatarStyle}/svg?seed=${encodeURIComponent(seed)}`;
  }
  return avatarUrl;
}
