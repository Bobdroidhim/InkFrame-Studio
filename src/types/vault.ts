import {
  AvatarConfig,
  ImageProvider,
  StoryProject,
  StudioAsset,
  TextProvider,
  VideoProvider,
} from './studio';

export type KeyProviderId =
  | 'gemini'
  | 'openrouter'
  | 'openai'
  | 'anthropic'
  | 'groq'
  | 'requesty'
  | 'nvidia'
  | 'fal'
  | 'runway'
  | 'luma';

export type KeyTestStatus = 'untested' | 'valid' | 'invalid' | 'quota';

export interface VaultApiKey {
  id: string;
  provider: KeyProviderId;
  label: string;
  key: string;
  textModel?: string;
  imageModel?: string;
  videoModel?: string;
  isDefault: boolean;
  status: KeyTestStatus;
  statusMessage?: string;
  lastTestedAt?: number;
  createdAt: number;
}

export type ProfileAvatarId =
  | 'amber-ink'
  | 'cobalt-hero'
  | 'crimson-scarf'
  | 'emerald-sage'
  | 'slate-director'
  | 'gold-power';

export interface CreatorProfile {
  id: string;
  username: string;
  avatarId: ProfileAvatarId;
  pinHash?: string;
  freeBrowserMode: boolean;
  activeTextProvider: TextProvider;
  activeImageProvider: ImageProvider;
  activeVideoProvider?: VideoProvider;
  apiKeys: VaultApiKey[];
  createdAt: number;
  updatedAt: number;
}

export interface SavedProjectRecord {
  id: string;
  profileId: string;
  title: string;
  mode: 'offline' | 'api';
  thumbnailUrl: string;
  sceneCount: number;
  project: StoryProject;
  assets: StudioAsset[];
  avatarConfig: AvatarConfig;
  createdAt: number;
  updatedAt: number;
}

export interface AccountBackupPayload {
  version: 1;
  exportedAt: number;
  profiles: CreatorProfile[];
  projects: SavedProjectRecord[];
}
