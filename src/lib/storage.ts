import {
  DEFAULT_API_SETTINGS,
  DEFAULT_AVATAR_CONFIG,
  estimateSceneDuration,
  resolveBackgroundUrl,
  STARTER_ASSETS,
} from './constants';
import {
  DEFAULT_GEMINI_TEXT_MODEL,
  isRetiredGeminiModel,
} from './modelDirectory';
import {
  ApiSettings,
  AvatarConfig,
  StoryProject,
  StudioAsset,
  StudioMode,
  TimelineScene,
} from '../types/studio';

const KEYS = {
  apiSettings: 'inkframe_api_settings_v1',
  assets: 'inkframe_assets_v1',
  avatar: 'inkframe_avatar_v1',
  story: 'inkframe_story_v2',
};

export function loadApiSettings(): ApiSettings {
  try {
    const raw = localStorage.getItem(KEYS.apiSettings);
    if (!raw) return { ...DEFAULT_API_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ApiSettings>;
    const merged: ApiSettings = { ...DEFAULT_API_SETTINGS, ...parsed };
    const model = (merged.openrouterTextModel || '').trim();
    if (
      !model ||
      model === 'meta-llama/llama-3.3-70b-instruct:free' ||
      model === 'deepseek/deepseek-r1:free'
    ) {
      merged.openrouterTextModel = 'openrouter/free';
    }
    const gModel = (merged.geminiTextModel || '').trim();
    if (!gModel || isRetiredGeminiModel(gModel)) {
      merged.geminiTextModel = DEFAULT_GEMINI_TEXT_MODEL;
    }
    return merged;
  } catch {
    return { ...DEFAULT_API_SETTINGS };
  }
}

export function saveApiSettings(settings: ApiSettings): void {
  try {
    localStorage.setItem(KEYS.apiSettings, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

export function clearSavedApiKeys(): ApiSettings {
  const cleared: ApiSettings = {
    ...DEFAULT_API_SETTINGS,
    freeBrowserMode: true,
    activeTextProvider: 'browser',
    activeImageProvider: 'browser',
  };
  saveApiSettings(cleared);
  return cleared;
}

export function loadSavedAssets(): StudioAsset[] {
  try {
    const raw = localStorage.getItem(KEYS.assets);
    if (!raw) return [...STARTER_ASSETS];
    const parsed = JSON.parse(raw) as StudioAsset[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [...STARTER_ASSETS];
    return parsed;
  } catch {
    return [...STARTER_ASSETS];
  }
}

export function saveAssets(assets: StudioAsset[]): boolean {
  try {
    localStorage.setItem(KEYS.assets, JSON.stringify(assets));
    return true;
  } catch {
    try {
      localStorage.setItem(KEYS.assets, JSON.stringify(assets.slice(0, 12)));
      return true;
    } catch {
      return false;
    }
  }
}

export function loadAvatarConfig(): AvatarConfig {
  try {
    const raw = localStorage.getItem(KEYS.avatar);
    if (!raw) return { ...DEFAULT_AVATAR_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AvatarConfig> & { styleId?: string };
    const safeStyle =
      parsed.styleId === 'webcomic' || parsed.styleId === 'flash' ? parsed.styleId : 'manhwa';
    return { ...DEFAULT_AVATAR_CONFIG, ...parsed, styleId: safeStyle };
  } catch {
    return { ...DEFAULT_AVATAR_CONFIG };
  }
}

export function saveAvatarConfig(config: AvatarConfig): void {
  try {
    localStorage.setItem(KEYS.avatar, JSON.stringify(config));
  } catch {
    // Ignore quota errors
  }
}

export interface PersistedCreatorPrefs {
  mode?: StudioMode;
  freeBrowserMode?: boolean;
  consistentSeed?: number;
  lengthMinutes?: number;
}

const PREFS_KEY = 'inkframe_creator_prefs_v1';

export function loadCreatorPrefs(): PersistedCreatorPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as PersistedCreatorPrefs;
  } catch {
    return {};
  }
}

export function saveCreatorPrefs(prefs: PersistedCreatorPrefs): void {
  try {
    const prev = loadCreatorPrefs();
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...prev, ...prefs }));
  } catch {
    // Ignore quota errors
  }
}

export function loadStoryProject(avatarFallback: AvatarConfig): StoryProject | null {
  try {
    const raw = localStorage.getItem(KEYS.story);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoryProject;
    if (!parsed || !Array.isArray(parsed.scenes)) return null;
    const scenes: TimelineScene[] = parsed.scenes.map((s) => {
      const bg = s.backgroundUrl || resolveBackgroundUrl(s.backgroundPreset);
      return {
        ...s,
        backgroundUrl: bg,
        spriteUrl: s.spriteUrl || bg,
        durationSec: s.durationSec || estimateSceneDuration(s.narration),
        cameraMotion: s.cameraMotion || 'zoom-in',
        characterX: typeof s.characterX === 'number' ? s.characterX : 0,
        characterScale: typeof s.characterScale === 'number' ? s.characterScale : 1,
        flipHorizontal: Boolean(s.flipHorizontal),
        lipSync: s.lipSync !== false,
        useVectorArt: false,
      };
    });
    const safeStyle =
      parsed.styleId === 'webcomic' || parsed.styleId === 'flash' ? parsed.styleId : 'manhwa';
    const prefs = loadCreatorPrefs();
    return {
      ...parsed,
      styleId: safeStyle,
      protagonistName: parsed.protagonistName || 'Kai',
      lengthMinutes: Number(parsed.lengthMinutes) || prefs.lengthMinutes || 5,
      consistentSeed: parsed.consistentSeed ?? prefs.consistentSeed,
      paperGrainInkContrast: parsed.paperGrainInkContrast !== false,
      scenes,
    };
  } catch {
    return null;
  }
}

export function saveStoryProject(story: StoryProject): void {
  const clean: StoryProject = {
    ...story,
    scenes: story.scenes.map((s) => ({
      ...s,
      audioUrl: s.audioUrl?.startsWith('blob:') ? undefined : s.audioUrl,
    })),
  };
  try {
    localStorage.setItem(KEYS.story, JSON.stringify(clean));
  } catch {
    try {
      // If data:audio/base64 payloads exceed localStorage 5MB quota, keep lightweight URLs (IndexedDB stores full data URLs)
      const light: StoryProject = {
        ...clean,
        posePack: undefined,
        scenes: clean.scenes.map((s) => ({
          ...s,
          audioUrl: s.audioUrl?.startsWith('data:') ? undefined : s.audioUrl,
          spriteUrl:
            s.spriteUrl?.startsWith('data:') && s.spriteUrl.length > 90000
              ? s.backgroundUrl
              : s.spriteUrl,
        })),
      };
      localStorage.setItem(KEYS.story, JSON.stringify(light));
    } catch {
      // Ignore quota errors gracefully
    }
  }
  saveCreatorPrefs({
    consistentSeed: story.consistentSeed,
    lengthMinutes: story.lengthMinutes,
  });
}
