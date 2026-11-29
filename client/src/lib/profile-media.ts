/**
 * P78 — Telegram-style profile media (photo/video gallery) shared helpers.
 *
 * Model: users/{uid}/profile/media = { [id]: ProfileMediaItem } — a scrollable
 * gallery (like Telegram's profile media grid). Every upload APPENDS to the
 * gallery; the circular avatar/hero keeps showing the latest item via the
 * existing avatar/avatarVideo fields.
 *
 * Trim: a posted video plays only its [trimStart, trimEnd] segment (like a
 * Telegram profile clip) instead of the full original file. The range is
 * stored alongside the item and enforced on playback — no re-encoding, works
 * with the content-addressed media store.
 */
export const MAX_PROFILE_VIDEO_SECONDS = 60;

export interface ProfileMediaItem {
  kind: "image" | "video";
  /** media:{hash} id, https URL or a compressed data URL (images) */
  src: string;
  trimStart?: number;
  trimEnd?: number;
  duration?: number;
  at: number;
}

export type ProfileMediaMap = Record<string, ProfileMediaItem>;

/** `media:{hash}` ids resolve to the public media endpoint (Phase 33). */
export function resolveProfileMediaSrc(v?: string | null): string | null {
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  const m = /^media:([a-f0-9]{8,64})$/.exec(v);
  if (m) return `/api/admin?action=media-get&id=${m[1]}`;
  return v; // legacy data URL
}

/** Gallery items oldest-first (Telegram order). */
export function sortedMediaList(media?: ProfileMediaMap | null): (ProfileMediaItem & { id: string })[] {
  if (!media) return [];
  return Object.entries(media)
    .map(([id, item]) => ({ ...item, id }))
    .filter((m) => m && m.src && m.kind)
    .sort((a, b) => (a.at || 0) - (b.at || 0));
}

/**
 * Keep a video playing inside its [trimStart, trimEnd] window: jump to the
 * start on load, loop back when the end is reached. Returns a cleanup fn.
 */
export function bindTrimLoop(
  el: HTMLVideoElement | null,
  trimStart?: number,
  trimEnd?: number,
): () => void {
  if (!el || trimEnd == null || !(trimEnd > 0)) return () => {};
  const start = trimStart && trimStart > 0 ? trimStart : 0;
  const seekToStart = () => {
    if (el.currentTime < start || el.currentTime > trimEnd!) el.currentTime = start;
  };
  const onTime = () => {
    if (el.currentTime >= trimEnd!) el.currentTime = start;
  };
  el.addEventListener("loadedmetadata", seekToStart);
  el.addEventListener("timeupdate", onTime);
  if (el.readyState >= 1) seekToStart();
  return () => {
    el.removeEventListener("loadedmetadata", seekToStart);
    el.removeEventListener("timeupdate", onTime);
  };
}

/** Read a video file's duration without uploading it (object URL, off-DOM). */
export function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    const done = (d: number | null) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(d as number) && (d as number) > 0 ? (d as number) : null);
    };
    video.onloadedmetadata = () => done(video.duration);
    video.onerror = () => done(null);
    setTimeout(() => done(video.duration || null), 4000); // never hang the picker
    video.src = url;
  });
}
