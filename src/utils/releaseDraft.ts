import { AppNotification } from '../types';

export interface ReleaseDraftManifest {
  version: string;
  commitSha: string;
  title: string;
  highlights: string[];
  pushedAt: string;
}

export function buildReleaseKey(manifest: Pick<ReleaseDraftManifest, 'version' | 'commitSha'>): string {
  const safeVersion = String(manifest.version || '').trim().toLowerCase();
  const safeSha = String(manifest.commitSha || 'initial').trim().toLowerCase().slice(0, 12);
  return `${safeVersion}::${safeSha}`;
}

export async function fetchReleaseDraftManifest(): Promise<ReleaseDraftManifest | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  try {
    const res = await fetch('/release-draft.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const raw = await res.json();
    if (!raw || typeof raw !== 'object') return null;

    const version = String(raw.version || '').trim();
    const title = String(raw.title || '').trim();
    if (!version || !title) return null;

    const commitSha = String(raw.commitSha || 'initial').trim().slice(0, 40);
    const highlights = Array.isArray(raw.highlights)
      ? raw.highlights
          .map((item: unknown) => String(item || '').trim())
          .filter(Boolean)
          .slice(0, 8)
      : [];
    const pushedAt = String(raw.pushedAt || '').trim() || new Date().toISOString();

    return {
      version,
      commitSha,
      title,
      highlights,
      pushedAt,
    };
  } catch {
    return null;
  }
}

const DISMISSED_RELEASE_KEYS_STORAGE = 'founder_dismissed_release_drafts_v1';

export function getDismissedReleaseKeys(): string[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = localStorage.getItem(DISMISSED_RELEASE_KEYS_STORAGE);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.map((k) => String(k || '').trim().toLowerCase()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export function dismissReleaseKey(releaseKey?: string, releaseVersion?: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const next = new Set(getDismissedReleaseKeys());
    const cleanKey = String(releaseKey || '').trim().toLowerCase();
    const cleanVersion = String(releaseVersion || '').trim().toLowerCase();
    if (cleanKey) next.add(cleanKey);
    if (cleanVersion) next.add(`version::${cleanVersion}`);
    const bounded = Array.from(next).slice(-100);
    localStorage.setItem(DISMISSED_RELEASE_KEYS_STORAGE, JSON.stringify(bounded));
  } catch {
    // Ignore storage errors
  }
}

export function clearDismissedReleaseKey(manifest: Pick<ReleaseDraftManifest, 'version' | 'commitSha'>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const targetKey = buildReleaseKey(manifest);
    const versionToken = `version::${String(manifest.version || '').trim().toLowerCase()}`;
    const filtered = getDismissedReleaseKeys().filter(
      (entry) => entry !== targetKey && entry !== versionToken
    );
    localStorage.setItem(DISMISSED_RELEASE_KEYS_STORAGE, JSON.stringify(filtered));
  } catch {
    // Ignore storage errors
  }
}

export function isReleaseDraftDismissed(
  manifest: Pick<ReleaseDraftManifest, 'version' | 'commitSha'>
): boolean {
  const dismissed = getDismissedReleaseKeys();
  if (dismissed.length === 0) return false;
  const targetKey = buildReleaseKey(manifest);
  const versionToken = `version::${String(manifest.version || '').trim().toLowerCase()}`;
  return dismissed.includes(targetKey) || dismissed.includes(versionToken);
}

export function isReleaseDraftAlreadySynced(
  manifest: ReleaseDraftManifest,
  notifications: AppNotification[],
  options?: { matchVersionOnly?: boolean }
): boolean {
  const targetKey = buildReleaseKey(manifest);
  const targetVersion = manifest.version.trim().toLowerCase();
  const targetShaShort = manifest.commitSha.trim().toLowerCase().slice(0, 12);
  const matchVersionOnly = Boolean(options?.matchVersionOnly);

  return notifications.some((n) => {
    if (n.releaseKey && n.releaseKey.trim().toLowerCase() === targetKey) {
      return true;
    }
    const existingVersion = String(n.releaseVersion || '').trim().toLowerCase();
    const existingSha = String(n.commitSha || '').trim().toLowerCase().slice(0, 12);
    if (existingVersion && existingVersion === targetVersion) {
      if (matchVersionOnly) {
        return true;
      }
      if (!existingSha || !targetShaShort || existingSha === targetShaShort) {
        return true;
      }
    }
    return false;
  });
}

export function buildReleaseDraftNotificationPayload(
  manifest: ReleaseDraftManifest,
  createdBy: string
): Partial<AppNotification> {
  const releaseKey = buildReleaseKey(manifest);
  const bulletLines = manifest.highlights.map((line) => `• ${line}`).join('\n');
  const message = bulletLines
    ? `${manifest.title}\n\n${bulletLines}`
    : manifest.title;

  return {
    title: `Update ${manifest.version}: ${manifest.title}`,
    message,
    type: 'system_update',
    targetType: 'all',
    status: 'draft',
    createdBy,
    releaseKey,
    releaseVersion: manifest.version,
    commitSha: manifest.commitSha.slice(0, 12),
    source: 'github_release_draft',
  };
}
