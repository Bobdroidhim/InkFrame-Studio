import {
  AccountBackupPayload,
  CreatorProfile,
  ProfileAvatarId,
  SavedProjectRecord,
} from '../types/vault';
import type {
  AssetResolutionTier,
  ExpressionId,
  HandDrawnStyleId,
  MusicTrackMoodId,
  NarratorPresetId,
  StudioAsset,
  TimelineScene,
  VectorCastMember,
  VectorRoomAsset,
  VisualRenderMode,
} from '../types/studio';

const DB_NAME = 'inkframe_studio_vault_v1';
const DB_VERSION = 2;

const STORES = {
  profiles: 'profiles',
  projects: 'projects',
  meta: 'meta',
  autoBuildCheckpoints: 'autoBuildCheckpoints',
  mediaCache: 'mediaCache',
} as const;

export type PosePackKey = 'neutral' | 'talking' | 'shocked' | 'sad' | 'pointing' | 'laughing';

export interface AutoBuildLocation {
  id: string;
  name: string;
  description: string;
}

export interface AutoBuildBeat {
  narration: string;
  durationSec: number;
  locationId: string;
  pose: ExpressionId;
  cameraPreset: 'wide' | 'medium' | 'close-up' | 'slow-zoom' | 'punch-zoom' | 'subtle-shake';
  propOrCallout?: string;
  sfxCue: 'whoosh' | 'boom' | 'rain' | 'spark' | 'none';
}

export interface StructuredBeatPlan {
  videoTitle: string;
  hero: {
    name: string;
    outfit: string;
    colorDescription: string;
  };
  locations: AutoBuildLocation[];
  beats: AutoBuildBeat[];
  usedAi: boolean;
}

export interface VectorStoryBible {
  videoTitle: string;
  outline: string;
  protagonistName: string;
  acts: Array<{ actNumber: number; title: string; summary: string }>;
  cast: VectorCastMember[];
  rooms: Array<{ id: string; name: string; description: string }>;
  usedAi: boolean;
}

export interface AutoBuildCheckpoint {
  id: string;
  prompt: string;
  buildMode: 'quick' | 'complete-ai';
  visualRenderMode?: VisualRenderMode;
  lengthMinutes: number;
  styleId: HandDrawnStyleId;
  preferredQuality: AssetResolutionTier;
  narratorPreset: NarratorPresetId;
  bgmMood: MusicTrackMoodId;
  rateLimitDelayMs: number;
  consistentSeed: number;
  completedStep: 0 | 1 | 2 | 3 | 4 | 5;
  beatPlan?: StructuredBeatPlan;
  vectorBible?: VectorStoryBible;
  vectorCast?: VectorCastMember[];
  vectorRooms?: VectorRoomAsset[];
  vectorScenes?: TimelineScene[];
  vectorCompletedBatches?: number;
  vectorTotalBatches?: number;
  posePack: Partial<Record<PosePackKey, string>>;
  locationBackgrounds: Record<string, string>;
  audioByBeatIndex: Record<number, string>;
  voiceMode?: 'openai-tts' | 'device-fallback';
  createdAssets: StudioAsset[];
  updatedAt: number;
}

export interface CachedMediaRecord {
  key: string;
  kind: 'image' | 'audio';
  dataUrl: string;
  updatedAt: number;
}

export const PROFILE_AVATAR_OPTIONS: Array<{
  id: ProfileAvatarId;
  label: string;
  bg: string;
  accent: string;
  hair: string;
}> = [
  { id: 'amber-ink', label: 'Ink Amber', bg: '#262018', accent: '#f59e0b', hair: '#181a20' },
  { id: 'cobalt-hero', label: 'Cobalt', bg: '#182438', accent: '#38bdf8', hair: '#152033' },
  { id: 'crimson-scarf', label: 'Crimson', bg: '#2c181d', accent: '#f87171', hair: '#1f1418' },
  { id: 'emerald-sage', label: 'Forest', bg: '#162922', accent: '#34d399', hair: '#141f1b' },
  { id: 'slate-director', label: 'Slate', bg: '#1e222b', accent: '#e2e8f0', hair: '#111318' },
  { id: 'gold-power', label: 'Power Gold', bg: '#2b2514', accent: '#fde047', hair: '#1c180e' },
];

export async function hashPin(pin: string): Promise<string> {
  const clean = pin.trim();
  if (!clean) return '';
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(`inkframe:${clean}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return btoa(`inkframe:${clean}`);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.profiles)) {
        db.createObjectStore(STORES.profiles, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.projects)) {
        const ps = db.createObjectStore(STORES.projects, { keyPath: 'id' });
        ps.createIndex('profileId', 'profileId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.meta)) {
        db.createObjectStore(STORES.meta, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORES.autoBuildCheckpoints)) {
        db.createObjectStore(STORES.autoBuildCheckpoints, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.mediaCache)) {
        db.createObjectStore(STORES.mediaCache, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Unable to open IndexedDB.'));
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'));
  });
}

export function createDefaultProfile(username = 'Creator'): CreatorProfile {
  return {
    id: 'profile-default',
    username,
    avatarId: 'amber-ink',
    freeBrowserMode: true,
    activeTextProvider: 'browser',
    activeImageProvider: 'browser',
    activeVideoProvider: 'none',
    apiKeys: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export async function getAllProfiles(): Promise<CreatorProfile[]> {
  const db = await openDb();
  const tx = db.transaction(STORES.profiles, 'readonly');
  const list = await reqToPromise<CreatorProfile[]>(tx.objectStore(STORES.profiles).getAll());
  db.close();
  return list.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveProfile(profile: CreatorProfile): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORES.profiles, 'readwrite');
  await reqToPromise(tx.objectStore(STORES.profiles).put({ ...profile, updatedAt: Date.now() }));
  db.close();
}

export async function deleteProfile(profileId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORES.profiles, STORES.projects], 'readwrite');
  tx.objectStore(STORES.profiles).delete(profileId);
  const index = tx.objectStore(STORES.projects).index('profileId');
  const keysReq = index.getAllKeys(IDBKeyRange.only(profileId));
  const keys = await reqToPromise(keysReq);
  for (const key of keys) {
    tx.objectStore(STORES.projects).delete(key);
  }
  await new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  db.close();
}

export async function getActiveProfileId(): Promise<string | null> {
  const db = await openDb();
  const tx = db.transaction(STORES.meta, 'readonly');
  const row = await reqToPromise<{ key: string; value: string } | undefined>(
    tx.objectStore(STORES.meta).get('activeProfileId')
  );
  db.close();
  return row?.value ?? null;
}

export async function setActiveProfileId(profileId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORES.meta, 'readwrite');
  await reqToPromise(
    tx.objectStore(STORES.meta).put({ key: 'activeProfileId', value: profileId })
  );
  db.close();
}

export async function getProjectsForProfile(profileId: string): Promise<SavedProjectRecord[]> {
  const db = await openDb();
  const tx = db.transaction(STORES.projects, 'readonly');
  const index = tx.objectStore(STORES.projects).index('profileId');
  const list = await reqToPromise<SavedProjectRecord[]>(
    index.getAll(IDBKeyRange.only(profileId))
  );
  db.close();
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getAllProjects(): Promise<SavedProjectRecord[]> {
  const db = await openDb();
  const tx = db.transaction(STORES.projects, 'readonly');
  const list = await reqToPromise<SavedProjectRecord[]>(tx.objectStore(STORES.projects).getAll());
  db.close();
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveProjectRecord(record: SavedProjectRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORES.projects, 'readwrite');
  await reqToPromise(tx.objectStore(STORES.projects).put({ ...record, updatedAt: Date.now() }));
  db.close();
}

export async function deleteProjectRecord(projectId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORES.projects, 'readwrite');
  await reqToPromise(tx.objectStore(STORES.projects).delete(projectId));
  db.close();
}

export async function exportAccountBackupJson(): Promise<string> {
  const [profiles, projects] = await Promise.all([getAllProfiles(), getAllProjects()]);
  const payload: AccountBackupPayload = {
    version: 1,
    exportedAt: Date.now(),
    profiles,
    projects,
  };
  return JSON.stringify(payload, null, 2);
}

export async function importAccountBackupJson(jsonText: string): Promise<{
  profileCount: number;
  projectCount: number;
}> {
  const parsed = JSON.parse(jsonText) as Partial<AccountBackupPayload>;
  if (!parsed || !Array.isArray(parsed.profiles)) {
    throw new Error('Invalid backup file format.');
  }
  const db = await openDb();
  const tx = db.transaction([STORES.profiles, STORES.projects], 'readwrite');
  const pStore = tx.objectStore(STORES.profiles);
  const prStore = tx.objectStore(STORES.projects);

  for (const profile of parsed.profiles) {
    if (profile && profile.id && profile.username) {
      pStore.put(profile);
    }
  }
  const projList = Array.isArray(parsed.projects) ? parsed.projects : [];
  for (const proj of projList) {
    if (proj && proj.id && proj.profileId) {
      prStore.put(proj);
    }
  }

  await new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  db.close();

  return {
    profileCount: parsed.profiles.length,
    projectCount: projList.length,
  };
}

export async function saveAutoBuildCheckpoint(checkpoint: AutoBuildCheckpoint): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORES.autoBuildCheckpoints, 'readwrite');
  await reqToPromise(
    tx.objectStore(STORES.autoBuildCheckpoints).put({
      ...checkpoint,
      id: checkpoint.id || 'active',
      updatedAt: Date.now(),
    })
  );
  db.close();
}

export async function loadAutoBuildCheckpoint(
  id = 'active'
): Promise<AutoBuildCheckpoint | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORES.autoBuildCheckpoints, 'readonly');
    const row = await reqToPromise<AutoBuildCheckpoint | undefined>(
      tx.objectStore(STORES.autoBuildCheckpoints).get(id)
    );
    db.close();
    return row ?? null;
  } catch {
    return null;
  }
}

export async function clearAutoBuildCheckpoint(id = 'active'): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORES.autoBuildCheckpoints, 'readwrite');
    await reqToPromise(tx.objectStore(STORES.autoBuildCheckpoints).delete(id));
    db.close();
  } catch {
    // Ignore storage delete errors
  }
}

export async function putCachedMedia(
  key: string,
  dataUrl: string,
  kind: 'image' | 'audio'
): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORES.mediaCache, 'readwrite');
    await reqToPromise(
      tx.objectStore(STORES.mediaCache).put({
        key,
        kind,
        dataUrl,
        updatedAt: Date.now(),
      } satisfies CachedMediaRecord)
    );
    db.close();
  } catch {
    // Ignore quota errors gracefully
  }
}

export async function getCachedMedia(key: string): Promise<string | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORES.mediaCache, 'readonly');
    const row = await reqToPromise<CachedMediaRecord | undefined>(
      tx.objectStore(STORES.mediaCache).get(key)
    );
    db.close();
    return row?.dataUrl ?? null;
  } catch {
    return null;
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}
