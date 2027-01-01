import { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  AvatarConfig,
  HandDrawnStyleId,
  ImageProvider,
  NarratorPresetId,
  StoryProject,
  StudioAsset,
  SubtitleStyleId,
  TextProvider,
  TimelineScene,
} from '../types/studio';
import { ProfileAvatarId, SavedProjectRecord } from '../types/vault';
import { resolveBackgroundUrl } from './constants';

const VALID_AVATARS: ProfileAvatarId[] = [
  'amber-ink',
  'cobalt-hero',
  'crimson-scarf',
  'emerald-sage',
  'slate-director',
  'gold-power',
];

const VALID_TEXT_PROVIDERS: TextProvider[] = [
  'browser',
  'gemini',
  'openrouter',
  'openai',
  'anthropic',
  'groq',
  'requesty',
  'nvidia',
];

const VALID_IMAGE_PROVIDERS: ImageProvider[] = ['browser', 'gemini', 'openrouter', 'openai', 'fal'];
const VALID_LENGTH_MINUTES = [1, 5, 10, 20, 30, 60, 80] as const;
type ValidCloudLengthMinutes = (typeof VALID_LENGTH_MINUTES)[number];

function normalizeLengthMinutes(raw: number | undefined): ValidCloudLengthMinutes {
  if (typeof raw === 'number' && (VALID_LENGTH_MINUTES as readonly number[]).includes(raw)) {
    return raw as ValidCloudLengthMinutes;
  }
  return 5;
}

export interface CloudUserProfileDoc {
  ownerId: string;
  displayName: string;
  email: string;
  avatarId: ProfileAvatarId;
  freeBrowserMode: boolean;
  activeTextProvider: TextProvider;
  activeImageProvider: ImageProvider;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CompactCloudScene {
  id: string;
  chapterNumber: number;
  chapterTitle: string;
  narration: string;
  expression: TimelineScene['expression'];
  backgroundPreset: string;
  backgroundUrl: string;
  durationSec: number;
  cameraMotion: TimelineScene['cameraMotion'];
  characterX: number;
  characterScale: number;
  flipHorizontal: boolean;
  lipSync: boolean;
  cameraNote: string;
}

export interface CloudProjectDoc {
  id: string;
  ownerId: string;
  title: string;
  protagonistName: string;
  mode: 'offline' | 'api';
  styleId: HandDrawnStyleId;
  lengthMinutes: ValidCloudLengthMinutes;
  narratorPreset: NarratorPresetId;
  subtitleStyle: SubtitleStyleId;
  sceneCount: number;
  thumbnailUrl: string;
  scenes: CompactCloudScene[];
  avatarConfig: AvatarConfig;
  createdAtMs: number;
  updatedAtMs: number;
}

function safeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `id-${Date.now()}`;
}

function sanitizeHttpOrRelativeUrl(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim().slice(0, 2000);
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? trimmed : '';
  } catch {
    return '';
  }
}

function timestampToMs(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

export async function ensureCloudUserProfile(
  user: User,
  defaults: {
    displayName: string;
    avatarId: ProfileAvatarId;
    freeBrowserMode: boolean;
    activeTextProvider: TextProvider;
    activeImageProvider: ImageProvider;
  }
): Promise<CloudUserProfileDoc | null> {
  const uid = safeId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as CloudUserProfileDoc;
    }
    if (!user.emailVerified) {
      return null;
    }
    const payload = {
      ownerId: uid,
      displayName: (user.displayName || defaults.displayName || 'Creator').trim().slice(0, 60),
      email: (user.email || '').trim().slice(0, 160),
      avatarId: VALID_AVATARS.includes(defaults.avatarId) ? defaults.avatarId : 'amber-ink',
      freeBrowserMode: Boolean(defaults.freeBrowserMode),
      activeTextProvider: VALID_TEXT_PROVIDERS.includes(defaults.activeTextProvider)
        ? defaults.activeTextProvider
        : 'browser',
      activeImageProvider: VALID_IMAGE_PROVIDERS.includes(defaults.activeImageProvider)
        ? defaults.activeImageProvider
        : 'browser',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      ...payload,
      createdAt: undefined,
      updatedAt: undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudUserProfile(
  user: User,
  patch: {
    displayName?: string;
    avatarId?: ProfileAvatarId;
    freeBrowserMode?: boolean;
    activeTextProvider?: TextProvider;
    activeImageProvider?: ImageProvider;
  }
): Promise<void> {
  if (!user.emailVerified) return;
  const uid = safeId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.displayName?.trim()) clean.displayName = patch.displayName.trim().slice(0, 60);
    if (patch.avatarId && VALID_AVATARS.includes(patch.avatarId)) clean.avatarId = patch.avatarId;
    if (typeof patch.freeBrowserMode === 'boolean') clean.freeBrowserMode = patch.freeBrowserMode;
    if (patch.activeTextProvider && VALID_TEXT_PROVIDERS.includes(patch.activeTextProvider)) {
      clean.activeTextProvider = patch.activeTextProvider;
    }
    if (patch.activeImageProvider && VALID_IMAGE_PROVIDERS.includes(patch.activeImageProvider)) {
      clean.activeImageProvider = patch.activeImageProvider;
    }
    await updateDoc(ref, clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertCloudProject(
  user: User,
  record: SavedProjectRecord
): Promise<void> {
  if (!user.emailVerified) {
    throw new Error('Please verify your email address before syncing to the cloud.');
  }
  const uid = safeId(user.uid);
  const projectId = safeId(record.id);
  const path = `users/${uid}/projects/${projectId}`;
  const ref = doc(db, 'users', uid, 'projects', projectId);

  const compactScenes: CompactCloudScene[] = record.project.scenes.slice(0, 40).map((s) => ({
    id: safeId(s.id),
    chapterNumber: s.chapterNumber,
    chapterTitle: (s.chapterTitle || `Scene ${s.chapterNumber}`).slice(0, 100),
    narration: (s.narration || '').slice(0, 2000),
    expression: s.expression,
    backgroundPreset: (s.backgroundPreset || 'night-rooftop').slice(0, 60),
    backgroundUrl: sanitizeHttpOrRelativeUrl(s.backgroundUrl),
    durationSec: Math.max(1, Math.min(600, Math.round(s.durationSec || 6))),
    cameraMotion: s.cameraMotion || 'zoom-in',
    characterX: typeof s.characterX === 'number' ? s.characterX : 0,
    characterScale: typeof s.characterScale === 'number' ? s.characterScale : 0.92,
    flipHorizontal: Boolean(s.flipHorizontal),
    lipSync: s.lipSync !== false,
    cameraNote: (s.cameraNote || '').slice(0, 200),
  }));

  const safeTitle = (record.title || record.project.title || 'Untitled Story').trim().slice(0, 120);
  const safeProtagonist = (record.project.protagonistName || 'Kai').trim().slice(0, 60);
  const safeMode: 'offline' | 'api' = record.mode === 'api' ? 'api' : 'offline';
  const safeThumb = sanitizeHttpOrRelativeUrl(record.thumbnailUrl);

  const normalizedStyle =
    record.project.styleId === 'webcomic' || record.project.styleId === 'flash'
      ? record.project.styleId
      : 'manhwa';

  const safeLengthMinutes = normalizeLengthMinutes(record.project.lengthMinutes);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        title: safeTitle,
        protagonistName: safeProtagonist,
        mode: safeMode,
        styleId: normalizedStyle,
        lengthMinutes: safeLengthMinutes,
        narratorPreset: record.project.narratorPreset || 'storyteller',
        subtitleStyle: record.project.subtitleStyle || 'youtube',
        sceneCount: compactScenes.length,
        thumbnailUrl: safeThumb,
        scenes: compactScenes,
        avatarConfig: record.avatarConfig,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        title: safeTitle,
        protagonistName: safeProtagonist,
        mode: safeMode,
        styleId: normalizedStyle,
        lengthMinutes: safeLengthMinutes,
        narratorPreset: record.project.narratorPreset || 'storyteller',
        subtitleStyle: record.project.subtitleStyle || 'youtube',
        sceneCount: compactScenes.length,
        thumbnailUrl: safeThumb,
        scenes: compactScenes,
        avatarConfig: record.avatarConfig,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudProjects(user: User): Promise<CloudProjectDoc[]> {
  const uid = safeId(user.uid);
  const path = `users/${uid}/projects`;
  try {
    const q = query(
      collection(db, 'users', uid, 'projects'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          title: String(data.title || 'Untitled Story'),
          protagonistName: String(data.protagonistName || 'Kai'),
          mode: data.mode === 'api' ? 'api' : 'offline',
          styleId: (data.styleId === 'webcomic' || data.styleId === 'flash'
            ? data.styleId
            : 'manhwa') as HandDrawnStyleId,
          lengthMinutes: normalizeLengthMinutes(
            typeof data.lengthMinutes === 'number' ? data.lengthMinutes : undefined
          ),
          narratorPreset: (data.narratorPreset || 'storyteller') as NarratorPresetId,
          subtitleStyle: (data.subtitleStyle || 'youtube') as SubtitleStyleId,
          sceneCount: typeof data.sceneCount === 'number' ? data.sceneCount : 0,
          thumbnailUrl: sanitizeHttpOrRelativeUrl(
            typeof data.thumbnailUrl === 'string' ? data.thumbnailUrl : ''
          ),
          scenes: Array.isArray(data.scenes) ? (data.scenes as CompactCloudScene[]) : [],
          avatarConfig: data.avatarConfig as AvatarConfig,
          createdAtMs: timestampToMs(data.createdAt),
          updatedAtMs: timestampToMs(data.updatedAt),
        } satisfies CloudProjectDoc;
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudProject(user: User, projectId: string): Promise<void> {
  if (!user.emailVerified) return;
  const uid = safeId(user.uid);
  const safeProjId = safeId(projectId);
  const path = `users/${uid}/projects/${safeProjId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', safeProjId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function hydrateCloudProjectToLocal(
  cloudDoc: CloudProjectDoc,
  localProfileId: string,
  assets: StudioAsset[],
  fallbackAvatar: AvatarConfig
): SavedProjectRecord {
  const avatarCfg = cloudDoc.avatarConfig?.hairStyle ? cloudDoc.avatarConfig : fallbackAvatar;
  const scenes: TimelineScene[] = cloudDoc.scenes.map((s) => {
    const bg = s.backgroundUrl || resolveBackgroundUrl(s.backgroundPreset, assets);
    return {
      ...s,
      backgroundUrl: bg,
      spriteUrl: bg,
      spriteOpenUrl: bg,
      useVectorArt: false,
    };
  });

  const project: StoryProject = {
    title: cloudDoc.title,
    protagonistName: cloudDoc.protagonistName,
    lengthMinutes: cloudDoc.lengthMinutes,
    styleId: cloudDoc.styleId,
    narratorPreset: cloudDoc.narratorPreset,
    subtitleStyle: cloudDoc.subtitleStyle,
    scenes,
    updatedAt: cloudDoc.updatedAtMs,
  };

  return {
    id: cloudDoc.id,
    profileId: localProfileId,
    title: cloudDoc.title,
    mode: cloudDoc.mode,
    thumbnailUrl: cloudDoc.thumbnailUrl || scenes[0]?.backgroundUrl || resolveBackgroundUrl('night-rooftop', assets),
    sceneCount: scenes.length,
    project,
    assets: [],
    avatarConfig: avatarCfg,
    createdAt: cloudDoc.createdAtMs,
    updatedAt: cloudDoc.updatedAtMs,
  };
}
