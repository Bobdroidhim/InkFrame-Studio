import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Clapperboard,
  Film,
  FolderOpen,
  Image as ImageIcon,
  MessageSquareText,
  Redo2,
  Save,
  Settings,
  SlidersHorizontal,
  Undo2,
  UserSquare2,
} from 'lucide-react';
import {
  ApiSettings,
  AvatarConfig,
  ExpressionId,
  StoryProject,
  StudioAsset,
  StudioMode,
  SubtitleStyleId,
  TimelineScene,
} from './types/studio';
import {
  CreatorProfile,
  KeyProviderId,
  ProfileAvatarId,
  SavedProjectRecord,
  VaultApiKey,
} from './types/vault';
import {
  loadApiSettings,
  loadAvatarConfig,
  loadCreatorPrefs,
  loadSavedAssets,
  loadStoryProject,
  saveApiSettings,
  saveAssets,
  saveAvatarConfig,
  saveCreatorPrefs,
  saveStoryProject,
} from './lib/storage';
import {
  createDefaultProfile,
  deleteProfile,
  deleteProjectRecord,
  getActiveProfileId,
  getAllProfiles,
  getProjectsForProfile,
  hashPin,
  saveProfile,
  saveProjectRecord,
  setActiveProfileId,
} from './lib/indexedDb';
import { User, onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase';
import {
  deleteCloudProject,
  ensureCloudUserProfile,
  fetchCloudProjects,
  hydrateCloudProjectToLocal,
  updateCloudUserProfile,
  upsertCloudProject,
} from './lib/firebaseSync';
import {
  CAMERA_MOTION_PRESETS,
  estimateSceneDuration,
  resolveBackgroundUrl,
} from './lib/constants';
import { buildLocalStoryBlueprint, generateVideoClipWithProvider } from './lib/providers';
import {
  buildAnimeScenePrompt,
  buildCharacterAnchor,
  computeStorySeed,
  resolvePreloadedAnimeImage,
} from './lib/animeImageEngine';
import { AccountVaultModal } from './components/AccountVaultModal';
import { ProjectsHub } from './components/ProjectsHub';
import { ProfileAvatarIcon } from './components/ProfileAvatarIcon';
import { ExportVideoModal } from './components/ExportVideoModal';
import { SettingsModal } from './components/SettingsModal';
import { BeginnerAutoStudio } from './components/BeginnerAutoStudio';
import { TabCharacterMaker } from './components/TabCharacterMaker';
import { TabBackgroundGenerator } from './components/TabBackgroundGenerator';
import { TabStoryWriter } from './components/TabStoryWriter';
import { StudioStage } from './components/StudioStage';
import { MultiTrackTimeline } from './components/MultiTrackTimeline';
import { RightInspectorDrawer } from './components/RightInspectorDrawer';
import { predecodeStarterImages } from './components/StudioImage';
import { ToastHost, ToastItem, ToastVariant } from './components/ToastHost';
import { applyIFNationDirectorPreset } from './lib/autoDirector';
import { regenerateSingleVectorScene } from './lib/vectorDirectorPipeline';
import { TabMediaStudio } from './components/TabMediaStudio';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  IntroLandingScreen,
  IntroShowcasePreset,
} from './components/IntroLandingScreen';

const RAIL_ITEMS: Array<{
  id: StudioMode;
  label: string;
  icon: typeof Clapperboard;
}> = [
  { id: 'beginner', label: 'Auto-Studio', icon: Clapperboard },
  { id: 'character', label: 'Character', icon: UserSquare2 },
  { id: 'backgrounds', label: 'Library', icon: ImageIcon },
  { id: 'media', label: 'Photo & Video', icon: Camera },
  { id: 'script', label: 'Script', icon: MessageSquareText },
  { id: 'timeline', label: 'Timeline', icon: Film },
  { id: 'projects', label: 'Projects', icon: FolderOpen },
];

const FALLBACK_PROFILE: CreatorProfile = createDefaultProfile('Creator');

function pickDefaultKey(profile: CreatorProfile, provider: KeyProviderId): VaultApiKey | undefined {
  return (
    profile.apiKeys.find((k) => k.provider === provider && k.isDefault) ??
    profile.apiKeys.find((k) => k.provider === provider)
  );
}

function buildMigratedKeysFromSettings(legacy: ApiSettings): VaultApiKey[] {
  const now = Date.now();
  const migrated: VaultApiKey[] = [];
  if (legacy.geminiKey?.trim()) {
    migrated.push({
      id: `key-migrated-gemini-${now}`,
      provider: 'gemini',
      label: 'Migrated Gemini Key',
      key: legacy.geminiKey.trim(),
      textModel: legacy.geminiTextModel,
      imageModel: legacy.geminiImageModel,
      isDefault: true,
      status: 'untested',
      createdAt: now,
    });
  }
  if (legacy.openrouterKey?.trim()) {
    migrated.push({
      id: `key-migrated-openrouter-${now + 1}`,
      provider: 'openrouter',
      label: 'Migrated OpenRouter Key',
      key: legacy.openrouterKey.trim(),
      textModel: legacy.openrouterTextModel,
      imageModel: legacy.openrouterImageModel,
      isDefault: true,
      status: 'untested',
      createdAt: now + 1,
    });
  }
  if (legacy.openaiKey?.trim()) {
    migrated.push({
      id: `key-migrated-openai-${now + 2}`,
      provider: 'openai',
      label: 'Migrated OpenAI Key',
      key: legacy.openaiKey.trim(),
      textModel: legacy.openaiTextModel,
      imageModel: legacy.openaiImageModel,
      isDefault: true,
      status: 'untested',
      createdAt: now + 2,
    });
  }
  if (legacy.anthropicKey?.trim()) {
    migrated.push({
      id: `key-migrated-anthropic-${now + 3}`,
      provider: 'anthropic',
      label: 'Migrated Claude Key',
      key: legacy.anthropicKey.trim(),
      textModel: legacy.anthropicTextModel,
      isDefault: true,
      status: 'untested',
      createdAt: now + 3,
    });
  }
  return migrated;
}

function createInitialStory(avatar: AvatarConfig): StoryProject {
  const title = 'What If You Were a God, But Raised by Humans?';
  const protagonistName = 'Kai';
  return {
    title,
    protagonistName,
    lengthMinutes: 5,
    styleId:
      avatar.styleId === 'webcomic' || avatar.styleId === 'flash' ? avatar.styleId : 'manhwa',
    narratorPreset: 'storyteller',
    subtitleStyle: 'youtube',
    characterAnchor: buildCharacterAnchor(avatar, protagonistName),
    consistentSeed: computeStorySeed(`${title}-${protagonistName}`),
    scenes: buildLocalStoryBlueprint(title, protagonistName, 5, avatar),
    updatedAt: Date.now(),
  };
}

export default function App() {
  const [mode, setMode] = useState<StudioMode>(() => loadCreatorPrefs().mode ?? 'beginner');
  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [vaultInitialTab, setVaultInitialTab] = useState<'cloud' | 'keys' | 'models' | 'video' | 'profile'>('cloud');
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  // Always open the full-screen Intro on every website launch
  const [introOpen, setIntroOpen] = useState<boolean>(true);

  const [settings, setSettings] = useState<ApiSettings>(() => loadApiSettings());
  const [avatarConfig, setAvatarConfig] = useState<AvatarConfig>(() => loadAvatarConfig());
  const [assets, setAssets] = useState<StudioAsset[]>(() => loadSavedAssets());
  const [story, setStory] = useState<StoryProject>(
    () => loadStoryProject(avatarConfig) ?? createInitialStory(avatarConfig)
  );
  const [referenceImage, setReferenceImage] = useState<string | null>(null);

  // Local Account, API Vault & IndexedDB Projects state
  const [profiles, setProfiles] = useState<CreatorProfile[]>([FALLBACK_PROFILE]);
  const [activeProfileId, setActiveProfileIdState] = useState<string>(FALLBACK_PROFILE.id);
  const [projects, setProjects] = useState<SavedProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [vaultReady, setVaultReady] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const savedTimerRef = useRef<number | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const historyPastRef = useRef<StoryProject[]>([]);
  const historyFutureRef = useRef<StoryProject[]>([]);
  const lastCommittedStoryRef = useRef<StoryProject>(story);
  const skipHistoryRef = useRef(false);
  const [autosaveTimeLabel, setAutosaveTimeLabel] = useState<string>(() => {
    const d = new Date(story.updatedAt || Date.now());
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });
  const [historyMeta, setHistoryMeta] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? FALLBACK_PROFILE,
    [profiles, activeProfileId]
  );

  // Firebase Auth & Cloud Sync state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [emailVerifiedTick, setEmailVerifiedTick] = useState(0);
  const [cloudProjectCount, setCloudProjectCount] = useState<number | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudSyncMessage, setCloudSyncMessage] = useState<string | null>(null);

  // Timeline playback state
  const [activeSceneId, setActiveSceneId] = useState<string | null>(
    () => story.scenes[0]?.id ?? null
  );
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [inspectorFocusNonce, setInspectorFocusNonce] = useState(0);
  const [animatingSceneId, setAnimatingSceneId] = useState<string | null>(null);
  const [sceneVideoError, setSceneVideoError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: { title: string; detail?: string; variant?: ToastVariant }) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const item: ToastItem = {
        id,
        title: toast.title,
        detail: toast.detail,
        variant: toast.variant ?? 'info',
      };
      setToasts((prev) => [...prev.slice(-3), item]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const pushSimpleToast = useCallback(
    (message: string, variant?: ToastVariant) => {
      pushToast({ title: message, variant });
    },
    [pushToast]
  );

  useEffect(() => {
    void predecodeStarterImages();
  }, []);

  useEffect(() => {
    if (!mobileInspectorOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileInspectorOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileInspectorOpen]);

  const openVault = (tab: 'cloud' | 'keys' | 'models' | 'video' | 'profile') => {
    setVaultInitialTab(tab);
    setVaultModalOpen(true);
  };

  // Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setAuthUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setCloudProjectCount(null);
        setCloudSyncMessage(null);
      }
    });
    return unsubscribe;
  }, []);

  // Load local profiles & projects from IndexedDB on mount (with one-time legacy key migration)
  useEffect(() => {
    let cancelled = false;
    const initVault = async () => {
      try {
        let list = await getAllProfiles();
        let selectedId = await getActiveProfileId();

        if (list.length === 0) {
          const legacy = loadApiSettings();
          const migratedKeys = buildMigratedKeysFromSettings(legacy);
          const starterProfile: CreatorProfile = {
            ...createDefaultProfile('Creator'),
            freeBrowserMode: migratedKeys.length === 0 ? true : legacy.freeBrowserMode,
            activeTextProvider:
              migratedKeys.length === 0 ? 'browser' : legacy.activeTextProvider,
            activeImageProvider:
              migratedKeys.length === 0 ? 'browser' : legacy.activeImageProvider,
            apiKeys: migratedKeys,
          };
          await saveProfile(starterProfile);
          await setActiveProfileId(starterProfile.id);
          list = [starterProfile];
          selectedId = starterProfile.id;
        }

        const rawCurrent = list.find((p) => p.id === selectedId) ?? list[0];
        const savedPrefs = loadCreatorPrefs();
        const current: CreatorProfile =
          typeof savedPrefs.freeBrowserMode === 'boolean' &&
          rawCurrent.freeBrowserMode !== savedPrefs.freeBrowserMode
            ? {
                ...rawCurrent,
                freeBrowserMode: savedPrefs.freeBrowserMode,
                activeTextProvider: savedPrefs.freeBrowserMode
                  ? 'browser'
                  : rawCurrent.activeTextProvider === 'browser'
                  ? 'gemini'
                  : rawCurrent.activeTextProvider,
                activeImageProvider: savedPrefs.freeBrowserMode
                  ? 'browser'
                  : rawCurrent.activeImageProvider === 'browser'
                  ? 'gemini'
                  : rawCurrent.activeImageProvider,
              }
            : rawCurrent;
        const profileProjects = await getProjectsForProfile(current.id);
        if (cancelled) return;

        setProfiles(
          list.map((p) => (p.id === current.id ? current : p))
        );
        setActiveProfileIdState(current.id);
        setProjects(profileProjects);
        setVaultReady(true);
      } catch {
        if (!cancelled) setVaultReady(true);
      }
    };
    void initVault();
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync active profile's vault keys and mode toggle into ApiSettings consumed by studio tabs
  useEffect(() => {
    if (!vaultReady) return;
    const gemini = pickDefaultKey(activeProfile, 'gemini');
    const openrouter = pickDefaultKey(activeProfile, 'openrouter');
    const openai = pickDefaultKey(activeProfile, 'openai');
    const anthropic = pickDefaultKey(activeProfile, 'anthropic');
    const groq = pickDefaultKey(activeProfile, 'groq');
    const requesty = pickDefaultKey(activeProfile, 'requesty');
    const nvidia = pickDefaultKey(activeProfile, 'nvidia');
    const fal = pickDefaultKey(activeProfile, 'fal');
    const runway = pickDefaultKey(activeProfile, 'runway');
    const luma = pickDefaultKey(activeProfile, 'luma');

    setSettings((prev) => ({
      ...prev,
      freeBrowserMode: activeProfile.freeBrowserMode,
      activeTextProvider: activeProfile.activeTextProvider,
      activeImageProvider: activeProfile.activeImageProvider,
      activeVideoProvider: activeProfile.freeBrowserMode
        ? 'none'
        : activeProfile.activeVideoProvider ?? 'none',
      geminiKey: gemini?.key ?? '',
      geminiTextModel: prev.geminiTextModel || gemini?.textModel || '',
      geminiImageModel: gemini?.imageModel || prev.geminiImageModel,
      openrouterKey: openrouter?.key ?? '',
      openrouterTextModel:
        !prev.openrouterTextModel &&
        (!openrouter?.textModel ||
          openrouter.textModel.includes('llama-3.3') ||
          openrouter.textModel.includes('deepseek-r1'))
          ? 'z-ai/glm-5.3:free'
          : prev.openrouterTextModel &&
            !prev.openrouterTextModel.includes('llama-3.3') &&
            !prev.openrouterTextModel.includes('deepseek-r1')
          ? prev.openrouterTextModel
          : openrouter?.textModel &&
            !openrouter.textModel.includes('llama-3.3') &&
            !openrouter.textModel.includes('deepseek-r1')
          ? openrouter.textModel
          : 'z-ai/glm-5.3:free',
      openrouterImageModel: openrouter?.imageModel || prev.openrouterImageModel,
      openaiKey: openai?.key ?? '',
      openaiTextModel: prev.openaiTextModel || openai?.textModel || '',
      openaiImageModel: openai?.imageModel || prev.openaiImageModel,
      anthropicKey: anthropic?.key ?? '',
      anthropicTextModel: prev.anthropicTextModel || anthropic?.textModel || '',
      groqKey: groq?.key ?? '',
      groqTextModel: prev.groqTextModel || groq?.textModel || '',
      requestyKey: requesty?.key ?? '',
      requestyTextModel: prev.requestyTextModel || requesty?.textModel || '',
      nvidiaKey: nvidia?.key ?? '',
      nvidiaTextModel: prev.nvidiaTextModel || nvidia?.textModel || '',
      falKey: fal?.key ?? '',
      falImageModel: fal?.imageModel || prev.falImageModel,
      falVideoModel: fal?.videoModel || prev.falVideoModel,
      runwayKey: runway?.key ?? '',
      runwayVideoModel: runway?.videoModel || prev.runwayVideoModel,
      lumaKey: luma?.key ?? '',
      lumaVideoModel: luma?.videoModel || prev.lumaVideoModel,
    }));
  }, [activeProfile, vaultReady]);

  // Persistence to localStorage for fast reload continuity
  useEffect(() => saveApiSettings(settings), [settings]);
  useEffect(() => saveAvatarConfig(avatarConfig), [avatarConfig]);
  useEffect(() => {
    saveAssets(assets);
  }, [assets]);
  useEffect(() => saveStoryProject(story), [story]);
  useEffect(() => {
    saveCreatorPrefs({ mode });
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [mode]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  const flashSaved = useCallback(() => {
    setSavedFeedback(true);
    if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setSavedFeedback(false), 1800);
  }, []);

  const buildProjectRecord = useCallback(
    (targetId?: string, overrideTitle?: string): SavedProjectRecord => {
      const now = Date.now();
      const id = targetId ?? activeProjectId ?? `proj-${now}`;
      const existing = projects.find((p) => p.id === id);
      const cleanScenes = story.scenes.map((s) => ({
        ...s,
        audioUrl: s.audioUrl?.startsWith('blob:') ? undefined : s.audioUrl,
      }));
      const title = overrideTitle?.trim() || story.title.trim() || 'Untitled Story';
      const thumb =
        cleanScenes[0]?.backgroundUrl || resolveBackgroundUrl('night-rooftop', assets);

      return {
        id,
        profileId: activeProfile.id,
        title,
        mode: activeProfile.freeBrowserMode ? 'offline' : 'api',
        thumbnailUrl: thumb,
        sceneCount: cleanScenes.length,
        project: { ...story, title, scenes: cleanScenes, updatedAt: now },
        assets,
        avatarConfig,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
    },
    [activeProjectId, projects, story, assets, avatarConfig, activeProfile]
  );

  // Debounced auto-save into IndexedDB whenever an active project is open
  useEffect(() => {
    if (!vaultReady || !activeProjectId) return;
    const timer = window.setTimeout(() => {
      const record = buildProjectRecord(activeProjectId);
      void saveProjectRecord(record).then(() => {
        setProjects((prev) => {
          const rest = prev.filter((p) => p.id !== record.id);
          return [record, ...rest].sort((a, b) => b.updatedAt - a.updatedAt);
        });
      });
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [story, assets, avatarConfig, activeProjectId, vaultReady, buildProjectRecord]);

  const activeScene = useMemo(
    () => story.scenes.find((s) => s.id === activeSceneId) ?? story.scenes[0] ?? null,
    [story.scenes, activeSceneId]
  );

  const handleSaveAsset = (asset: StudioAsset) => {
    setAssets((prev) => [asset, ...prev]);
  };

  const handleDeleteAsset = (id: string) => {
    setAssets((prev) => prev.filter((a) => a.id !== id));
  };

  const handleDownloadAsset = (asset: StudioAsset) => {
    const link = document.createElement('a');
    link.href = asset.url;
    link.download = `${asset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const updateScene = (sceneId: string, patch: Partial<TimelineScene>) => {
    setStory((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)),
      updatedAt: Date.now(),
    }));
  };

  const handleSwapExpression = (sceneId: string, expr: ExpressionId) => {
    const target = story.scenes.find((s) => s.id === sceneId);
    const isGod = expr === 'god-mode';
    const bgUrl = target?.backgroundUrl || resolveBackgroundUrl(target?.backgroundPreset || 'night-rooftop', assets);
    updateScene(sceneId, {
      expression: expr,
      backgroundUrl: bgUrl,
      powerAura: isGod,
      mood: isGod ? 'power' : target?.mood,
      useVectorArt: false,
    });
  };

  const handleApplyAssetToScene = (asset: StudioAsset, targetSceneId?: string) => {
    const id = targetSceneId ?? activeScene?.id;
    if (!id) return;
    if (asset.type === 'background') {
      updateScene(id, {
        backgroundUrl: asset.url,
        ...(asset.videoUrl ? { videoUrl: asset.videoUrl } : {}),
      });
    } else {
      updateScene(id, {
        spriteUrl: asset.url,
        spriteOpenUrl: asset.url,
        expression: asset.expression ?? 'neutral',
      });
    }
    setActiveSceneId(id);
    setMode('timeline');
    setMobileInspectorOpen(false);
    pushToast({
      title: `Applied ${asset.type === 'sprite' ? 'sprite' : 'background'} to scene`,
      detail: asset.name,
      variant: 'success',
    });
  };

  const handleReplaceSceneMedia = (
    sceneId: string,
    target: 'background' | 'sprite',
    asset: StudioAsset
  ) => {
    handleSaveAsset(asset);
    if (target === 'background') {
      updateScene(sceneId, {
        backgroundUrl: asset.url,
        videoUrl: asset.videoUrl,
      });
    } else {
      updateScene(sceneId, {
        spriteUrl: asset.url,
        spriteOpenUrl: asset.url,
      });
    }
  };

  const handleAddScene = () => {
    const nextNum = story.scenes.length + 1;
    const narration = 'You take a deep breath and step into the next twist of the story.';
    const bgUrl = resolveBackgroundUrl('night-rooftop', assets);
    const next: TimelineScene = {
      id: `scene-${Date.now()}`,
      chapterNumber: nextNum,
      chapterTitle: `Scene ${nextNum}`,
      narration,
      expression: 'talking',
      backgroundPreset: 'night-rooftop',
      backgroundUrl: bgUrl,
      spriteUrl: bgUrl,
      spriteOpenUrl: bgUrl,
      durationSec: Math.max(4.5, estimateSceneDuration(narration)),
      cameraMotion: 'zoom-in',
      characterX: 0,
      characterScale: 1,
      flipHorizontal: false,
      lipSync: false,
      cameraNote: 'Slow Push-In',
      mood: 'dramatic',
      transitionType: 'crossfade',
      useVectorArt: false,
    };
    setStory((prev) => ({
      ...prev,
      scenes: [...prev.scenes, next],
      updatedAt: Date.now(),
    }));
    setActiveSceneId(next.id);
  };

  const handleDuplicateScene = (sceneId: string) => {
    const idx = story.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return;
    const src = story.scenes[idx];
    const copy: TimelineScene = {
      ...src,
      id: `scene-${Date.now()}`,
      chapterTitle: `${src.chapterTitle} (copy)`,
    };
    const nextScenes = [
      ...story.scenes.slice(0, idx + 1),
      copy,
      ...story.scenes.slice(idx + 1),
    ].map((s, i) => ({ ...s, chapterNumber: i + 1 }));
    setStory((prev) => ({ ...prev, scenes: nextScenes, updatedAt: Date.now() }));
    setActiveSceneId(copy.id);
  };

  const handleDeleteScene = (sceneId: string) => {
    if (story.scenes.length <= 1) return;
    const nextScenes = story.scenes
      .filter((s) => s.id !== sceneId)
      .map((s, i) => ({ ...s, chapterNumber: i + 1 }));
    setStory((prev) => ({ ...prev, scenes: nextScenes, updatedAt: Date.now() }));
    setActiveSceneId(nextScenes[0]?.id ?? null);
    setCurrentTimeSec(0);
  };

  const handleMoveScene = (sceneId: string, dir: -1 | 1) => {
    const idx = story.scenes.findIndex((s) => s.id === sceneId);
    const targetIdx = idx + dir;
    if (idx === -1 || targetIdx < 0 || targetIdx >= story.scenes.length) return;
    const next = [...story.scenes];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    const renumbered = next.map((s, i) => ({ ...s, chapterNumber: i + 1 }));
    setStory((prev) => ({ ...prev, scenes: renumbered, updatedAt: Date.now() }));
  };

  const handleRegenSceneArt = async (sceneId: string) => {
    const target = story.scenes.find((s) => s.id === sceneId);
    if (!target) return;
    if (target.renderMode === 'vector-puppet' || story.visualRenderMode === 'vector-puppet') {
      try {
        const nextScene = await regenerateSingleVectorScene({
          scene: target,
          story,
          settings,
        });
        updateScene(sceneId, nextScene);
        pushToast({
          title: `Scene ${String(target.chapterNumber).padStart(2, '0')} vector beat re-rolled`,
          variant: 'success',
        });
      } catch (err) {
        pushToast({
          title: 'Could not regenerate scene',
          detail: err instanceof Error ? err.message : 'Unexpected error',
          variant: 'error',
        });
      }
      return;
    }

    const anchor =
      story.characterAnchor?.trim() ||
      buildCharacterAnchor(avatarConfig, story.protagonistName);
    const seed =
      (story.consistentSeed ?? computeStorySeed(`${story.title}-${story.protagonistName}`)) +
      target.chapterNumber * 17 +
      (Date.now() % 997);
    const isGod = target.expression === 'god-mode' || Boolean(target.powerAura);
    const fullPrompt = buildAnimeScenePrompt({
      characterAnchor: anchor,
      visualPrompt: target.visualPrompt,
      expression: target.expression,
      backgroundPreset: target.backgroundPreset || 'night-rooftop',
      mood: target.mood,
      powerAura: isGod,
    });
    const fallbackUrl = resolveBackgroundUrl(target.backgroundPreset || 'night-rooftop', assets);
    const resolved = await resolvePreloadedAnimeImage(fullPrompt, seed, fallbackUrl, {
      width: 1280,
      height: 720,
    });
    if (!resolved.rateLimited || !resolved.isFallback) {
      updateScene(sceneId, {
        backgroundUrl: resolved.url,
        spriteUrl: resolved.url,
        spriteOpenUrl: resolved.url,
        useVectorArt: false,
      });
      pushToast({
        title: `Scene ${String(target.chapterNumber).padStart(2, '0')} visual updated`,
        variant: 'success',
      });
    } else if (resolved.notice) {
      pushToast({
        title: 'Rate-limit cooldown active',
        detail: resolved.notice,
        variant: 'warning',
      });
    }
  };

  const handleAnimateSceneClip = async (sceneId: string) => {
    if (settings.freeBrowserMode || !settings.activeVideoProvider || settings.activeVideoProvider === 'none') {
      openVault('keys');
      return;
    }
    const target = story.scenes.find((s) => s.id === sceneId);
    if (!target) return;
    setAnimatingSceneId(sceneId);
    setSceneVideoError(null);
    try {
      const anchor =
        story.characterAnchor?.trim() ||
        buildCharacterAnchor(avatarConfig, story.protagonistName);
      const motionPrompt = buildAnimeScenePrompt({
        characterAnchor: anchor,
        visualPrompt: `${target.visualPrompt || target.narration}, cinematic camera motion, dynamic 2D anime sakuga motion clip`,
        expression: target.expression,
        backgroundPreset: target.backgroundPreset || 'night-rooftop',
        mood: target.mood,
        powerAura: target.expression === 'god-mode' || Boolean(target.powerAura),
      });
      const vidUrl = await generateVideoClipWithProvider(settings, motionPrompt, {
        imageUrl: target.backgroundUrl,
        durationSec: target.durationSec,
      });
      updateScene(sceneId, { videoUrl: vidUrl });
      pushToast({
        title: `Scene ${String(target.chapterNumber).padStart(2, '0')} video clip attached`,
        variant: 'success',
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Paid AI video clip generation failed. Verify API key and credits.';
      setSceneVideoError(msg);
      pushToast({ title: 'AI Video Clip Error', detail: msg, variant: 'error' });
    } finally {
      setAnimatingSceneId(null);
    }
  };

  const handleQuickSwapCamera = (sceneId: string) => {
    const target = story.scenes.find((s) => s.id === sceneId);
    if (!target) return;
    const idx = CAMERA_MOTION_PRESETS.findIndex((c) => c.id === target.cameraMotion);
    const nextCam = CAMERA_MOTION_PRESETS[(idx + 1) % CAMERA_MOTION_PRESETS.length].id;
    updateScene(sceneId, { cameraMotion: nextCam });
  };

  const handleProjectBuilt = (nextProject: StoryProject, newAssets: StudioAsset[]) => {
    setStory(nextProject);
    setAssets((prev) => {
      const incomingIds = new Set(newAssets.map((a) => a.id));
      return [...newAssets, ...prev.filter((a) => !incomingIds.has(a.id))];
    });
    setActiveSceneId(nextProject.scenes[0]?.id ?? null);
    setCurrentTimeSec(0);
    setIsPlaying(false);
  };

  const handleSelectSceneAndJump = (sceneId: string, startSec: number) => {
    setActiveSceneId(sceneId);
    setCurrentTimeSec(startSec);
    setIsPlaying(false);
    setInspectorFocusNonce((n) => n + 1);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileInspectorOpen(true);
    }
  };

  const handlePreviewSceneFromScript = (scene: TimelineScene) => {
    let start = 0;
    for (const s of story.scenes) {
      if (s.id === scene.id) break;
      start += Math.max(1, s.durationSec);
    }
    setActiveSceneId(scene.id);
    setCurrentTimeSec(start);
    setMode('timeline');
  };

  const handleScrub = (sec: number) => {
    setCurrentTimeSec(sec);
    let cursor = 0;
    for (let i = 0; i < story.scenes.length; i++) {
      const s = story.scenes[i];
      const dur = Math.max(1, s.durationSec);
      if (sec < cursor + dur || i === story.scenes.length - 1) {
        setActiveSceneId(s.id);
        break;
      }
      cursor += dur;
    }
  };

  // Profile & Vault handlers
  const handleUpdateProfile = (next: CreatorProfile) => {
    const updated: CreatorProfile = { ...next, updatedAt: Date.now() };
    setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    void saveProfile(updated);
  };

  const handleSwitchCreatorMode = (freeOffline: boolean) => {
    saveCreatorPrefs({ freeBrowserMode: freeOffline });
    const nextTextProvider = freeOffline
      ? 'browser'
      : activeProfile.activeTextProvider === 'browser'
      ? 'gemini'
      : activeProfile.activeTextProvider;
    const nextImageProvider = freeOffline
      ? 'browser'
      : activeProfile.activeImageProvider === 'browser'
      ? 'gemini'
      : activeProfile.activeImageProvider;
    handleUpdateProfile({
      ...activeProfile,
      freeBrowserMode: freeOffline,
      activeTextProvider: nextTextProvider,
      activeImageProvider: nextImageProvider,
    });
    setSettings((prev) => ({
      ...prev,
      freeBrowserMode: freeOffline,
      activeTextProvider: nextTextProvider,
      activeImageProvider: nextImageProvider,
    }));
    if (freeOffline) {
      pushToast({ title: 'Switched to Free Offline Mode', variant: 'success' });
    } else if (activeProfile.apiKeys.length === 0) {
      pushToast({
        title: 'API Key Mode selected (0 keys saved)',
        detail: 'Add a free Gemini/OpenRouter key or switch back to Free Offline Mode.',
        variant: 'warning',
      });
    } else {
      pushToast({ title: 'Switched to API Key Mode', variant: 'success' });
    }
  };

  const handleSettingsChange = (next: ApiSettings) => {
    setSettings(next);
    const updates: Array<{ provider: KeyProviderId; model: string }> = [];
    if (next.geminiTextModel !== settings.geminiTextModel) {
      updates.push({ provider: 'gemini', model: next.geminiTextModel });
    }
    if (next.openrouterTextModel !== settings.openrouterTextModel) {
      updates.push({ provider: 'openrouter', model: next.openrouterTextModel });
    }
    if (next.openaiTextModel !== settings.openaiTextModel) {
      updates.push({ provider: 'openai', model: next.openaiTextModel });
    }
    if (next.anthropicTextModel !== settings.anthropicTextModel) {
      updates.push({ provider: 'anthropic', model: next.anthropicTextModel });
    }
    if (next.groqTextModel !== settings.groqTextModel) {
      updates.push({ provider: 'groq', model: next.groqTextModel });
    }
    if (next.requestyTextModel !== settings.requestyTextModel) {
      updates.push({ provider: 'requesty', model: next.requestyTextModel });
    }
    if (next.nvidiaTextModel !== settings.nvidiaTextModel) {
      updates.push({ provider: 'nvidia', model: next.nvidiaTextModel });
    }
    if (updates.length > 0) {
      let changed = false;
      const nextKeys = activeProfile.apiKeys.map((k) => {
        const match = updates.find((u) => u.provider === k.provider);
        if (!match) return k;
        const defaultForProvider = pickDefaultKey(activeProfile, k.provider);
        if (defaultForProvider && k.id === defaultForProvider.id && k.textModel !== match.model) {
          changed = true;
          return { ...k, textModel: match.model };
        }
        return k;
      });
      if (changed) {
        handleUpdateProfile({ ...activeProfile, apiKeys: nextKeys });
      }
    }
  };

  const handleCreateProfile = async (
    username: string,
    avatarId: ProfileAvatarId,
    pin?: string
  ) => {
    const now = Date.now();
    const pinHash = pin ? await hashPin(pin) : undefined;
    const created: CreatorProfile = {
      id: `profile-${now}`,
      username,
      avatarId,
      pinHash: pinHash || undefined,
      freeBrowserMode: true,
      activeTextProvider: 'browser',
      activeImageProvider: 'browser',
      activeVideoProvider: 'none',
      apiKeys: [],
      createdAt: now,
      updatedAt: now,
    };
    await saveProfile(created);
    await setActiveProfileId(created.id);
    setProfiles((prev) => [...prev, created]);
    setActiveProfileIdState(created.id);
    setProjects([]);
    setActiveProjectId(null);
  };

  const handleSwitchProfile = (profileId: string) => {
    setActiveProfileIdState(profileId);
    void setActiveProfileId(profileId);
    void getProjectsForProfile(profileId).then((loaded) => {
      setProjects(loaded);
      if (loaded.length > 0) {
        const latest = loaded[0];
        setStory(latest.project);
        setAssets(latest.assets);
        setAvatarConfig(latest.avatarConfig);
        setActiveSceneId(latest.project.scenes[0]?.id ?? null);
        setActiveProjectId(latest.id);
        setCurrentTimeSec(0);
        setIsPlaying(false);
      } else {
        setActiveProjectId(null);
      }
    });
  };

  const handleDeleteProfile = async (profileId: string) => {
    if (profiles.length <= 1) return;
    await deleteProfile(profileId);
    const remaining = profiles.filter((p) => p.id !== profileId);
    setProfiles(remaining);
    if (activeProfileId === profileId && remaining[0]) {
      handleSwitchProfile(remaining[0].id);
    }
  };

  const handleBackupImported = async () => {
    const loadedProfiles = await getAllProfiles();
    if (loadedProfiles.length === 0) return;
    setProfiles(loadedProfiles);
    const target =
      loadedProfiles.find((p) => p.id === activeProfileId) ?? loadedProfiles[0];
    setActiveProfileIdState(target.id);
    await setActiveProfileId(target.id);
    const loadedProjects = await getProjectsForProfile(target.id);
    setProjects(loadedProjects);
  };

  // Project Manager (IndexedDB + optional Firebase cloud sync) handlers
  const handleSaveCurrentProject = async () => {
    const record = buildProjectRecord();
    await saveProjectRecord(record);
    setActiveProjectId(record.id);
    setProjects((prev) => {
      const rest = prev.filter((p) => p.id !== record.id);
      return [record, ...rest].sort((a, b) => b.updatedAt - a.updatedAt);
    });
    flashSaved();
    pushToast({
      title: 'Project saved',
      detail: record.title,
      variant: 'success',
    });
    if (authUser?.emailVerified) {
      try {
        await ensureCloudUserProfile(authUser, {
          displayName: activeProfile.username,
          avatarId: activeProfile.avatarId,
          freeBrowserMode: activeProfile.freeBrowserMode,
          activeTextProvider: activeProfile.activeTextProvider,
          activeImageProvider: activeProfile.activeImageProvider,
        });
        await upsertCloudProject(authUser, record);
      } catch {
        // Keep local save safe if cloud sync fails or hits quota
      }
    }
  };

  const handleOpenProject = (record: SavedProjectRecord) => {
    setStory(record.project);
    setAssets(record.assets);
    setAvatarConfig(record.avatarConfig);
    setActiveProjectId(record.id);
    setActiveSceneId(record.project.scenes[0]?.id ?? null);
    setCurrentTimeSec(0);
    setIsPlaying(false);
    setMode('timeline');
  };

  const handleCreateNewProject = () => {
    const fresh = createInitialStory(avatarConfig);
    setStory(fresh);
    setActiveProjectId(null);
    setActiveSceneId(fresh.scenes[0]?.id ?? null);
    setCurrentTimeSec(0);
    setIsPlaying(false);
    setMode('beginner');
  };

  const handleRenameProject = async (projectId: string, newTitle: string) => {
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    const updated: SavedProjectRecord = {
      ...target,
      title: newTitle,
      project: { ...target.project, title: newTitle, updatedAt: Date.now() },
      updatedAt: Date.now(),
    };
    await saveProjectRecord(updated);
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? updated : p)).sort((a, b) => b.updatedAt - a.updatedAt)
    );
    if (activeProjectId === projectId) {
      setStory((prev) => ({ ...prev, title: newTitle, updatedAt: Date.now() }));
    }
  };

  const handleDuplicateProject = async (record: SavedProjectRecord) => {
    const now = Date.now();
    const copyTitle = `${record.title} (Copy)`;
    const copy: SavedProjectRecord = {
      ...record,
      id: `proj-${now}`,
      title: copyTitle,
      project: { ...record.project, title: copyTitle, updatedAt: now },
      createdAt: now,
      updatedAt: now,
    };
    await saveProjectRecord(copy);
    setProjects((prev) => [copy, ...prev].sort((a, b) => b.updatedAt - a.updatedAt));
  };

  const handleImportProjectJson = async (record: SavedProjectRecord) => {
    await saveProjectRecord(record);
    setProjects((prev) => [record, ...prev].sort((a, b) => b.updatedAt - a.updatedAt));
    setStory(record.project);
    setAssets(record.assets);
    setAvatarConfig(record.avatarConfig ?? avatarConfig);
    setActiveProjectId(record.id);
    setActiveSceneId(record.project.scenes[0]?.id ?? null);
    setCurrentTimeSec(0);
    setIsPlaying(false);
    setMode('timeline');
  };

  const handleDeleteProject = async (projectId: string) => {
    await deleteProjectRecord(projectId);
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
    }
    if (authUser?.emailVerified) {
      try {
        await deleteCloudProject(authUser, projectId);
      } catch {
        // Ignore offline delete error
      }
    }
  };

  // Pull & merge cloud projects from Firestore
  const handleCloudPull = useCallback(
    async (userOverride?: User | null) => {
      const u = userOverride ?? authUser;
      if (!u || !u.emailVerified) return;
      setCloudSyncing(true);
      setCloudSyncMessage(null);
      try {
        await ensureCloudUserProfile(u, {
          displayName: activeProfile.username,
          avatarId: activeProfile.avatarId,
          freeBrowserMode: activeProfile.freeBrowserMode,
          activeTextProvider: activeProfile.activeTextProvider,
          activeImageProvider: activeProfile.activeImageProvider,
        });
        const remote = await fetchCloudProjects(u);
        setCloudProjectCount(remote.length);
        const merged = [...projects];
        let pulled = 0;
        for (const docItem of remote) {
          const idx = merged.findIndex((p) => p.id === docItem.id);
          if (idx === -1 || docItem.updatedAtMs > merged[idx].updatedAt) {
            const hydrated = hydrateCloudProjectToLocal(
              docItem,
              activeProfile.id,
              assets,
              avatarConfig
            );
            await saveProjectRecord(hydrated);
            if (idx === -1) merged.push(hydrated);
            else merged[idx] = hydrated;
            pulled++;
          }
        }
        merged.sort((a, b) => b.updatedAt - a.updatedAt);
        setProjects(merged);
        setCloudSyncMessage(
          pulled > 0
            ? `Pulled ${pulled} project(s) from your Firebase account (${remote.length} total).`
            : `All caught up (${remote.length} project(s) in cloud).`
        );
      } catch (err) {
        setCloudSyncMessage(
          err instanceof Error && err.message.includes('Quota')
            ? 'Daily free-tier quota exceeded. Resets at midnight Pacific.'
            : 'Could not sync with Firebase right now. Try again shortly.'
        );
      } finally {
        setCloudSyncing(false);
      }
    },
    [authUser, activeProfile, projects, assets, avatarConfig]
  );

  // Push local projects to Firestore, then pull latest
  const handleCloudSyncNow = useCallback(async () => {
    if (!authUser || !authUser.emailVerified) return;
    setCloudSyncing(true);
    setCloudSyncMessage(null);
    try {
      await ensureCloudUserProfile(authUser, {
        displayName: activeProfile.username,
        avatarId: activeProfile.avatarId,
        freeBrowserMode: activeProfile.freeBrowserMode,
        activeTextProvider: activeProfile.activeTextProvider,
        activeImageProvider: activeProfile.activeImageProvider,
      });
      await updateCloudUserProfile(authUser, {
        displayName: authUser.displayName || activeProfile.username,
        avatarId: activeProfile.avatarId,
        freeBrowserMode: activeProfile.freeBrowserMode,
        activeTextProvider: activeProfile.activeTextProvider,
        activeImageProvider: activeProfile.activeImageProvider,
      });
      let pushed = 0;
      for (const localRec of projects) {
        await upsertCloudProject(authUser, localRec);
        pushed++;
      }
      const remote = await fetchCloudProjects(authUser);
      setCloudProjectCount(remote.length);
      const merged = [...projects];
      let pulled = 0;
      for (const docItem of remote) {
        const idx = merged.findIndex((p) => p.id === docItem.id);
        if (idx === -1 || docItem.updatedAtMs > merged[idx].updatedAt) {
          const hydrated = hydrateCloudProjectToLocal(
            docItem,
            activeProfile.id,
            assets,
            avatarConfig
          );
          await saveProjectRecord(hydrated);
          if (idx === -1) merged.push(hydrated);
          else merged[idx] = hydrated;
          pulled++;
        }
      }
      merged.sort((a, b) => b.updatedAt - a.updatedAt);
      setProjects(merged);
      setCloudSyncMessage(
        `Synced: ${pushed} saved to cloud, ${pulled} updated (${remote.length} total).`
      );
    } catch (err) {
      setCloudSyncMessage(
        err instanceof Error && err.message.includes('Quota')
          ? 'Daily free-tier quota exceeded. Resets at midnight Pacific.'
          : 'Could not complete cloud sync. Check your connection and try again.'
      );
    } finally {
      setCloudSyncing(false);
    }
  }, [authUser, activeProfile, projects, assets, avatarConfig]);

  // Automatically hydrate cloud profile & projects when auth becomes ready and user is signed in & verified
  useEffect(() => {
    if (!authReady || !vaultReady || !authUser || !authUser.emailVerified) return;
    void handleCloudPull(authUser);
    // Run only when user identity or verification status changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, vaultReady, authUser?.uid, authUser?.emailVerified, emailVerifiedTick]);

  const handleResetProject = () => {
    const fresh = createInitialStory(avatarConfig);
    setStory(fresh);
    setActiveSceneId(fresh.scenes[0]?.id ?? null);
    setCurrentTimeSec(0);
    setIsPlaying(false);
  };

  // Automatic bounded Undo/Redo history + live autosave timestamp tracking
  useEffect(() => {
    const prev = lastCommittedStoryRef.current;
    if (prev === story) return;
    const d = new Date(story.updatedAt || Date.now());
    setAutosaveTimeLabel(
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    );
    if (skipHistoryRef.current) {
      skipHistoryRef.current = false;
      lastCommittedStoryRef.current = story;
      setHistoryMeta({
        canUndo: historyPastRef.current.length > 0,
        canRedo: historyFutureRef.current.length > 0,
      });
      return;
    }
    historyPastRef.current = [...historyPastRef.current.slice(-29), prev];
    historyFutureRef.current = [];
    lastCommittedStoryRef.current = story;
    setHistoryMeta({
      canUndo: historyPastRef.current.length > 0,
      canRedo: false,
    });
  }, [story]);

  const handleUndo = useCallback(() => {
    const prev = historyPastRef.current.pop();
    if (!prev) return;
    historyFutureRef.current.push(lastCommittedStoryRef.current);
    skipHistoryRef.current = true;
    setStory(prev);
    pushToast({ title: 'Undid last change', variant: 'info' });
  }, [pushToast]);

  const handleRedo = useCallback(() => {
    const next = historyFutureRef.current.pop();
    if (!next) return;
    historyPastRef.current.push(lastCommittedStoryRef.current);
    skipHistoryRef.current = true;
    setStory(next);
    pushToast({ title: 'Redid last change', variant: 'info' });
  }, [pushToast]);

  const isMobileInspectorBlocking =
    mobileInspectorOpen && (typeof window === 'undefined' || window.innerWidth < 1024);

  const modeRef = useRef(mode);
  const scenesRef = useRef(story.scenes);
  const activeSceneIdRef = useRef(activeSceneId);
  const currentTimeRef = useRef(currentTimeSec);
  const handleUndoRef = useRef(handleUndo);
  const handleRedoRef = useRef(handleRedo);
  const anyModalOpenRef = useRef(
    exportModalOpen ||
      vaultModalOpen ||
      settingsModalOpen ||
      isMobileInspectorBlocking ||
      introOpen
  );
  modeRef.current = mode;
  scenesRef.current = story.scenes;
  activeSceneIdRef.current = activeSceneId;
  currentTimeRef.current = currentTimeSec;
  handleUndoRef.current = handleUndo;
  handleRedoRef.current = handleRedo;
  anyModalOpenRef.current =
    exportModalOpen ||
    vaultModalOpen ||
    settingsModalOpen ||
    isMobileInspectorBlocking ||
    introOpen;

  useEffect(() => {
    modeRef.current = mode;
    scenesRef.current = story.scenes;
    activeSceneIdRef.current = activeSceneId;
    currentTimeRef.current = currentTimeSec;
    handleUndoRef.current = handleUndo;
    handleRedoRef.current = handleRedo;
    anyModalOpenRef.current =
      exportModalOpen ||
      vaultModalOpen ||
      settingsModalOpen ||
      isMobileInspectorBlocking ||
      introOpen;
  }, [
    mode,
    story.scenes,
    activeSceneId,
    currentTimeSec,
    handleUndo,
    handleRedo,
    exportModalOpen,
    vaultModalOpen,
    settingsModalOpen,
    isMobileInspectorBlocking,
    introOpen,
  ]);

  useEffect(() => {
    if (!mobileInspectorOpen) return;
    const onResize = () => {
      if (window.innerWidth >= 1024) setMobileInspectorOpen(false);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mobileInspectorOpen]);

  // Global keyboard shortcuts (Ctrl+Z / Ctrl+Shift+Z Undo/Redo, plus Timeline Space & ArrowLeft/Right)
  useEffect(() => {
    const isElementLike = (el: EventTarget | null): el is HTMLElement =>
      Boolean(el && typeof el === 'object' && 'tagName' in el && typeof (el as Element).tagName === 'string');

    const isTextInputElement = (el: EventTarget | null): boolean => {
      if (!isElementLike(el)) return false;
      const tag = el.tagName.toLowerCase();
      if (tag === 'body' || tag === 'html') return false;
      if (el.isContentEditable) return true;
      if (tag === 'textarea' || tag === 'select') return true;
      if (tag === 'input') {
        const inputType = ((el as HTMLInputElement).type || 'text').toLowerCase();
        return !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file'].includes(inputType);
      }
      return Boolean(
        typeof el.closest === 'function' &&
          el.closest('textarea, select, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]')
      );
    };

    const isRangeInputElement = (el: EventTarget | null): boolean =>
      Boolean(
        isElementLike(el) &&
          el.tagName.toLowerCase() === 'input' &&
          ((el as HTMLInputElement).type || '').toLowerCase() === 'range'
      );

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const targetEl = e.target;
      const activeEl = document.activeElement;
      const isTextFocused = isTextInputElement(targetEl) || isTextInputElement(activeEl);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isTextFocused && !anyModalOpenRef.current) {
        if (e.shiftKey) {
          if (historyFutureRef.current.length > 0) {
            e.preventDefault();
            handleRedoRef.current();
          }
        } else if (historyPastRef.current.length > 0) {
          e.preventDefault();
          handleUndoRef.current();
        }
        return;
      }

      if (modeRef.current !== 'timeline' || isTextFocused || anyModalOpenRef.current) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const scenesList = scenesRef.current;
      if (scenesList.length === 0) return;

      const isSpace =
        e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar' || e.key === 'Space';
      const isArrowLeft = e.code === 'ArrowLeft' || e.key === 'ArrowLeft';
      const isArrowRight = e.code === 'ArrowRight' || e.key === 'ArrowRight';

      if (isSpace) {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        const btnTarget = isElementLike(targetEl) ? targetEl.closest?.('button') : null;
        const btnActive = isElementLike(activeEl) ? activeEl.closest?.('button') : null;
        if (btnTarget instanceof HTMLElement) btnTarget.blur();
        if (btnActive instanceof HTMLElement) btnActive.blur();
        if (isElementLike(activeEl) && isRangeInputElement(activeEl)) {
          activeEl.blur();
        }
        const totalDur = scenesList.reduce((acc, s) => acc + Math.max(1, Number(s.durationSec) || 1), 0);
        if (currentTimeRef.current >= Math.max(0, totalDur - 0.1)) {
          currentTimeRef.current = 0;
          setCurrentTimeSec(0);
        }
        setIsPlaying((prev) => !prev);
      } else if (isArrowLeft || isArrowRight) {
        if (isRangeInputElement(targetEl) || isRangeInputElement(activeEl)) return;
        e.preventDefault();
        e.stopPropagation();
        const dir = isArrowLeft ? -1 : 1;
        if (e.shiftKey) {
          const foundIdx = scenesList.findIndex((s) => s.id === activeSceneIdRef.current);
          const idx = foundIdx >= 0 ? foundIdx : 0;
          const nextIdx = Math.min(scenesList.length - 1, Math.max(0, idx + dir));
          const target = scenesList[nextIdx];
          if (!target) return;
          let start = 0;
          for (let i = 0; i < nextIdx; i++) start += Math.max(1, Number(scenesList[i].durationSec) || 1);
          setIsPlaying(false);
          activeSceneIdRef.current = target.id;
          currentTimeRef.current = start;
          setActiveSceneId(target.id);
          setCurrentTimeSec(start);
        } else {
          const totalDur = scenesList.reduce((acc, s) => acc + Math.max(1, Number(s.durationSec) || 1), 0);
          const nextSec = Math.max(
            0,
            Math.min(Math.max(0, totalDur - 0.05), currentTimeRef.current + dir * 2)
          );
          currentTimeRef.current = nextSec;
          setCurrentTimeSec(nextSec);
          let cursor = 0;
          for (let i = 0; i < scenesList.length; i++) {
            const dur = Math.max(1, Number(scenesList[i].durationSec) || 1);
            if (nextSec < cursor + dur || i === scenesList.length - 1) {
              activeSceneIdRef.current = scenesList[i].id;
              setActiveSceneId(scenesList[i].id);
              break;
            }
            cursor += dur;
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (modeRef.current !== 'timeline' || anyModalOpenRef.current) return;
      if (isTextInputElement(e.target) || isTextInputElement(document.activeElement)) {
        return;
      }
      if (
        e.code === 'Space' ||
        e.key === ' ' ||
        e.key === 'Spacebar' ||
        e.key === 'Space'
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, []);

  const handleEnterStudioFromIntro = () => {
    setIntroOpen(false);
    setMode('beginner');
  };

  const handleRemixIntroPreset = (preset: IntroShowcasePreset) => {
    const anchor = buildCharacterAnchor(avatarConfig, preset.heroName);
    const seed = computeStorySeed(`${preset.title}-${preset.heroName}`);
    const refreshedScenes = buildLocalStoryBlueprint(
      preset.title,
      preset.heroName,
      1,
      avatarConfig,
      anchor,
      seed,
      preset.prompt
    );
    setIntroOpen(false);
    setStory((prev) => ({
      ...prev,
      title: preset.title,
      completeAiPrompt: preset.prompt,
      protagonistName: preset.heroName,
      characterAnchor: anchor,
      consistentSeed: seed,
      visualRenderMode: 'vector-puppet',
      autoBuildMode: 'complete-ai',
      scenes: refreshedScenes.length > 0 ? refreshedScenes : prev.scenes,
      updatedAt: Date.now(),
    }));
    if (refreshedScenes[0]?.id) {
      setActiveSceneId(refreshedScenes[0].id);
    }
    setCurrentTimeSec(0);
    setIsPlaying(false);
    setMode('beginner');
    pushToast({
      title: 'Showcase story loaded into Auto-Studio',
      detail: 'Click "Generate Video Now" to build the full Vector Puppet episode.',
      variant: 'info',
    });
  };

  const handleReplayIntro = () => {
    setIntroOpen(true);
  };

  if (introOpen) {
    return (
      <>
        <IntroLandingScreen
          onEnterStudio={handleEnterStudioFromIntro}
          onRemixPreset={handleRemixIntroPreset}
        />
        <ToastHost toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0d0e11] text-[#f4f4f5]">
      {/* Compact Top Utility Bar */}
      <header className="z-30 flex h-[54px] shrink-0 items-center justify-between gap-4 border-b border-[#26272c] bg-[#141519] px-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setMode('beginner')}
            className="font-display text-base font-extrabold tracking-[-0.02em] text-[#f4f4f5] whitespace-nowrap shrink-0"
          >
            InkFrame Studio
          </button>
          <span className="hidden h-4 w-[1px] bg-[#2a2b31] sm:block" />
          <span className="hidden truncate text-xs text-[#9ca3af] sm:block sm:max-w-[260px] lg:max-w-[380px]">
            {story.title}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Neutral Offline / API Key Creator Mode Toggle */}
          <div
            role="group"
            aria-label="Creator mode"
            className="hidden items-center rounded-lg border border-[#2a2b31] bg-[#0d0e11] p-0.5 sm:flex"
          >
            <button
              type="button"
              aria-pressed={settings.freeBrowserMode}
              onClick={() => handleSwitchCreatorMode(true)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                settings.freeBrowserMode
                  ? 'bg-[#f4f4f5] text-[#0d0e11]'
                  : 'text-[#a1a1aa] hover:text-white'
              }`}
            >
              Offline Mode
            </button>
            <button
              type="button"
              aria-pressed={!settings.freeBrowserMode}
              onClick={() => handleSwitchCreatorMode(false)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                !settings.freeBrowserMode
                  ? 'bg-[#f4f4f5] text-[#0d0e11]'
                  : 'text-[#a1a1aa] hover:text-white'
              }`}
            >
              API Key Mode
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileInspectorOpen(true)}
            aria-label="Open Inspector"
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[#2a2b31] bg-[#1b1c21] px-2.5 text-xs font-medium text-[#e4e4e7] whitespace-nowrap shrink-0 lg:hidden"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
            Inspector
          </button>

          <div className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              disabled={!historyMeta.canUndo}
              onClick={handleUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo last change"
              className="studio-btn flex h-8 w-8 items-center justify-center rounded-lg border border-[#26272c] bg-[#1b1c21] text-[#d4d4d8] hover:border-[#3f4048] hover:text-white disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              disabled={!historyMeta.canRedo}
              onClick={handleRedo}
              title="Redo (Ctrl+Shift+Z)"
              aria-label="Redo last change"
              className="studio-btn flex h-8 w-8 items-center justify-center rounded-lg border border-[#26272c] bg-[#1b1c21] text-[#d4d4d8] hover:border-[#3f4048] hover:text-white disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>

          <span className="hidden font-mono text-[10px] text-[#9ca3af] tabular-nums xl:inline">
            Saved {autosaveTimeLabel}
          </span>

          <button
            type="button"
            onClick={() => void handleSaveCurrentProject()}
            title="Save project to local browser storage"
            className={`studio-btn hidden h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 sm:flex ${
              savedFeedback
                ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                : 'border-[#26272c] bg-[#1b1c21] text-[#e4e4e7] hover:border-[#3f4048]'
            }`}
          >
            {savedFeedback ? (
              <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
            ) : (
              <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            {savedFeedback ? 'Saved' : 'Save'}
          </button>

          <button
            type="button"
            onClick={handleReplayIntro}
            title="Replay full-screen Intro"
            className="studio-btn hidden h-8 shrink-0 items-center rounded-full border border-white/[0.12] bg-[#111114] px-3 text-xs font-medium text-[#86868B] hover:border-white/[0.24] hover:text-[#F5F5F7] md:flex"
          >
            Intro
          </button>

          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            aria-label="Open Studio Settings"
            title="Studio Settings & Replay Intro"
            className="studio-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#26272c] bg-[#1b1c21] text-[#d4d4d8] hover:border-[#3f4048] hover:text-white"
          >
            <Settings className="h-4 w-4" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => openVault('cloud')}
            title="Cloud Account, Profile & API Key Vault"
            className="studio-btn flex h-8 items-center gap-2 rounded-lg border border-[#26272c] bg-[#1b1c21] pl-1.5 pr-2.5 text-xs whitespace-nowrap shrink-0 hover:border-[#3f4048]"
          >
            <ProfileAvatarIcon avatarId={activeProfile.avatarId} size={22} />
            <span className="hidden max-w-[104px] truncate font-semibold text-[#f4f4f5] md:inline">
              {authUser?.displayName || activeProfile.username}
            </span>
            <span
              className={`hidden text-[10px] font-medium xl:inline ${
                authUser ? 'text-emerald-400' : 'text-[#9ca3af]'
              }`}
            >
              {authUser ? 'Cloud' : settings.freeBrowserMode ? 'Offline' : 'API Key'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="studio-btn flex h-8 items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-3 text-xs font-bold text-[#0d0e11] whitespace-nowrap shrink-0 hover:bg-white"
          >
            <Film className="h-3.5 w-3.5" strokeWidth={1.5} />
            Export Video
          </button>
        </div>
      </header>

      {/* Zero-Key Notice Banner when API Key Mode is active without saved keys */}
      {vaultReady && !settings.freeBrowserMode && activeProfile.apiKeys.length === 0 && (
        <div
          role="status"
          className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#2e2a20] bg-[#171612] px-4 py-2 text-xs text-[#e4e4e7]"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.5} />
            <span>
              <strong className="font-semibold text-white">API Key Mode active with 0 keys:</strong>{' '}
              Add a free Gemini or OpenRouter key, or switch back to Free Offline Mode.
            </span>
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => openVault('keys')}
              className="studio-btn rounded-md border border-[#32333a] bg-[#1c1d22] px-2.5 py-1 text-[11px] font-semibold text-[#e4e4e7] hover:border-[#4b4d56]"
            >
              Set Up API Key
            </button>
            <button
              type="button"
              onClick={() => handleSwitchCreatorMode(true)}
              className="studio-btn rounded-md bg-[#f4f4f5] px-2.5 py-1 text-[11px] font-semibold text-[#0d0e11] hover:bg-white"
            >
              Switch to Offline Mode
            </button>
          </div>
        </div>
      )}

      {/* Main 3-Panel Studio Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Panel 1: Left Icon Rail (Desktop) */}
        <nav
          role="tablist"
          aria-label="Studio tools"
          className="hidden w-[78px] shrink-0 flex-col items-center gap-1.5 border-r border-[#26272c] bg-[#141519] py-3 md:flex"
        >
          {RAIL_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setMode(item.id);
                  if (item.id !== 'timeline') setIsPlaying(false);
                }}
                className={`studio-btn group flex w-[64px] flex-col items-center gap-1 rounded-lg border py-2.5 ${
                  active
                    ? 'border-white/20 bg-white/10 text-white'
                    : 'border-transparent text-[#9ca3af] hover:bg-[#1c1d22] hover:text-[#f4f4f5]'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={1.5} />
                <span className="text-[10px] font-medium leading-none">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Panel 2: Center Interactive Stage / Studio Workspace + Bottom Timeline */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {mode === 'timeline' ? (
            <div key="workspace-timeline" className="studio-view-enter flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="min-h-0 flex-1 overflow-hidden">
                <StudioStage
                  scenes={story.scenes}
                  activeSceneId={activeSceneId}
                  onSelectScene={setActiveSceneId}
                  currentTimeSec={currentTimeSec}
                  onTimeChange={setCurrentTimeSec}
                  isPlaying={isPlaying}
                  onPlayToggle={setIsPlaying}
                  subtitleStyle={story.subtitleStyle}
                  narratorPreset={story.narratorPreset}
                  avatarConfig={avatarConfig}
                  sfxVolume={story.sfxVolume ?? 0.55}
                  autoBgmEnabled={story.autoBgmEnabled !== false}
                  bgmVolume={story.bgmVolume ?? 0.34}
                  bgmMood={story.bgmMood ?? 'dark-piano'}
                  cinematicBars={false}
                  autoChapterCards={story.autoChapterCards !== false}
                  autoSpeedLines={story.autoSpeedLines !== false}
                  autoOutroCard={story.autoOutroCard !== false}
                  colorGrade={story.colorGrade ?? 'anime-ink'}
                  vectorCast={story.vectorCast}
                  onColorGradeChange={(colorGrade) =>
                    setStory((prev) => ({ ...prev, colorGrade, updatedAt: Date.now() }))
                  }
                  onOpenApiKeys={() => openVault('keys')}
                  onAttachNarrationMp3={(dataUrl, fileName, durationSec) => {
                    const targetId = activeScene?.id ?? story.scenes[0]?.id;
                    if (targetId) {
                      updateScene(
                        targetId,
                        durationSec ? { audioUrl: dataUrl, durationSec } : { audioUrl: dataUrl }
                      );
                    }
                    pushToast({
                      title: durationSec ? 'Voiceover recorded & cleaned' : 'Narration MP3 attached',
                      detail: durationSec ? `${fileName} · ${durationSec}s` : fileName,
                      variant: 'success',
                    });
                  }}
                />
              </div>
              <MultiTrackTimeline
                scenes={story.scenes}
                activeSceneId={activeSceneId}
                currentTimeSec={currentTimeSec}
                isPlaying={isPlaying}
                onSelectScene={handleSelectSceneAndJump}
                onScrub={handleScrub}
                onAddScene={handleAddScene}
                onDuplicateScene={handleDuplicateScene}
                onMoveScene={handleMoveScene}
                onDeleteScene={handleDeleteScene}
                onRegenerateScene={(sceneId) => void handleRegenSceneArt(sceneId)}
                onDropAssetOnScene={(sceneId, asset) => handleApplyAssetToScene(asset, sceneId)}
                onQuickSwapCamera={handleQuickSwapCamera}
                sfxVolume={story.sfxVolume ?? 0.55}
                onSfxVolumeChange={(vol) =>
                  setStory((prev) => ({ ...prev, sfxVolume: vol, updatedAt: Date.now() }))
                }
                onAutoDirectFx={() => {
                  setStory((prev) => {
                    const preset = applyIFNationDirectorPreset(prev.scenes);
                    return {
                      ...prev,
                      ...preset,
                      updatedAt: Date.now(),
                    };
                  });
                  pushToast({
                    title: 'IFNation FX applied',
                    detail: '152 wpm cuts, twist bursts, energy arcs, SFX, dark piano BGM & Cyber Noir grade.',
                    variant: 'success',
                  });
                }}
              />
            </div>
          ) : (
            <main ref={mainScrollRef} className="min-w-0 flex-1 overflow-y-auto bg-[#0d0e11] px-4 py-6 sm:px-7">
              <div key={`workspace-${mode}`} className="studio-view-enter">
              {mode === 'beginner' && (
                <BeginnerAutoStudio
                  settings={settings}
                  story={story}
                  avatarConfig={avatarConfig}
                  referenceImage={referenceImage}
                  onAvatarChange={setAvatarConfig}
                  onStoryPatch={(patch) =>
                    setStory((prev) => ({ ...prev, ...patch, updatedAt: Date.now() }))
                  }
                  onProjectBuilt={handleProjectBuilt}
                  onOpenTimeline={() => {
                    setCurrentTimeSec(0);
                    setIsPlaying(false);
                    setMode('timeline');
                  }}
                  onOpenExport={() => setExportModalOpen(true)}
                  savedKeyCount={activeProfile.apiKeys.length}
                  apiKeys={activeProfile.apiKeys}
                  onUpdateKeyStatus={(keyId, status, statusMessage) => {
                    const nextKeys = activeProfile.apiKeys.map((k) =>
                      k.id === keyId
                        ? { ...k, status, statusMessage, lastTestedAt: Date.now() }
                        : k
                    );
                    handleUpdateProfile({ ...activeProfile, apiKeys: nextKeys });
                  }}
                  onOpenApiKeys={() => openVault('keys')}
                  onSettingsChange={handleSettingsChange}
                  onSwitchToFreeModel={(provider, modelId) => {
                    handleSettingsChange(
                      provider === 'gemini'
                        ? { ...settings, geminiTextModel: modelId }
                        : { ...settings, openrouterTextModel: modelId }
                    );
                    handleUpdateProfile({
                      ...activeProfile,
                      freeBrowserMode: false,
                      activeTextProvider: provider,
                    });
                  }}
                  onSwitchCreatorMode={handleSwitchCreatorMode}
                  onToast={pushToast}
                />
              )}

              {mode === 'character' && (
                <div className="mx-auto max-w-5xl pb-8">
                  <TabCharacterMaker
                    settings={settings}
                    avatarConfig={avatarConfig}
                    heroName={story.protagonistName}
                    seed={
                      story.consistentSeed ??
                      computeStorySeed(`${story.title}-${story.protagonistName}`)
                    }
                    characterAnchor={story.characterAnchor ?? ''}
                    onHeroNameChange={(name) =>
                      setStory((prev) => ({ ...prev, protagonistName: name, updatedAt: Date.now() }))
                    }
                    onSeedChange={(nextSeed) =>
                      setStory((prev) => ({ ...prev, consistentSeed: nextSeed, updatedAt: Date.now() }))
                    }
                    onCharacterAnchorChange={(anchor) =>
                      setStory((prev) => ({ ...prev, characterAnchor: anchor, updatedAt: Date.now() }))
                    }
                    onAvatarChange={setAvatarConfig}
                    referenceImage={referenceImage}
                    onReferenceChange={setReferenceImage}
                    onSaveAsset={handleSaveAsset}
                    onSendToStage={(url, label) => {
                      if (activeScene) {
                        updateScene(activeScene.id, {
                          spriteUrl: url,
                          spriteOpenUrl: url,
                          chapterTitle: activeScene.chapterTitle || label,
                        });
                      }
                      setMode('timeline');
                    }}
                    onOpenApiKeys={() => openVault('keys')}
                    onToast={pushToast}
                  />
                </div>
              )}

              {mode === 'backgrounds' && (
                <div className="mx-auto max-w-5xl pb-8">
                  <TabBackgroundGenerator
                    settings={settings}
                    onSaveAsset={handleSaveAsset}
                    onSendBackgroundToStage={(url, _label, videoUrl) => {
                      if (activeScene) {
                        updateScene(activeScene.id, {
                          backgroundUrl: url,
                          ...(videoUrl ? { videoUrl } : {}),
                        });
                      }
                      setMode('timeline');
                    }}
                    onOpenApiKeys={() => openVault('video')}
                    onSwitchToFreeVideoEngine={() => {
                      handleUpdateProfile({
                        ...activeProfile,
                        activeVideoProvider: 'none',
                      });
                      pushSimpleToast('Switched back to free 60fps Local Motion Engine', 'success');
                    }}
                    onToast={pushSimpleToast}
                  />
                </div>
              )}

              {mode === 'media' && (
                <TabMediaStudio
                  settings={settings}
                  savedKeyCount={activeProfile.apiKeys.length}
                  protagonistName={story.protagonistName || 'Kai'}
                  referenceImage={referenceImage}
                  onSaveAsset={handleSaveAsset}
                  onApplyToScene={(url, label, target, videoUrl) => {
                    if (activeScene) {
                      if (target === 'sprite') {
                        updateScene(activeScene.id, {
                          spriteUrl: url,
                          spriteOpenUrl: url,
                          chapterTitle: activeScene.chapterTitle || label,
                        });
                      } else {
                        updateScene(activeScene.id, {
                          backgroundUrl: url,
                          ...(videoUrl ? { videoUrl } : {}),
                        });
                      }
                    }
                    setMode('timeline');
                  }}
                  onOpenApiKeys={() => openVault('video')}
                  onSwitchToFreeVideoEngine={() => {
                    handleUpdateProfile({
                      ...activeProfile,
                      activeVideoProvider: 'none',
                    });
                    pushSimpleToast('Switched back to free 60fps Local Motion Engine', 'success');
                  }}
                  onToast={pushSimpleToast}
                />
              )}

              {mode === 'script' && (
                <TabStoryWriter
                  settings={settings}
                  story={story}
                  avatarConfig={avatarConfig}
                  onStoryChange={setStory}
                  onPreviewScene={handlePreviewSceneFromScript}
                  onOpenApiKeys={() => openVault('keys')}
                  onToast={pushToast}
                />
              )}

              {mode === 'projects' && (
                <ProjectsHub
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onOpenProject={handleOpenProject}
                  onCreateNewProject={handleCreateNewProject}
                  onSaveCurrentProject={handleSaveCurrentProject}
                  onImportProjectJson={handleImportProjectJson}
                  onRenameProject={handleRenameProject}
                  onDuplicateProject={handleDuplicateProject}
                  onDeleteProject={handleDeleteProject}
                  onToast={pushSimpleToast}
                />
              )}
              </div>
            </main>
          )}
        </div>

        {/* Panel 3: Right Inspector & Assets Drawer (Desktop) */}
        <div className="hidden w-[300px] shrink-0 lg:block xl:w-[324px]">
          <RightInspectorDrawer
            activeScene={activeScene}
            subtitleStyle={story.subtitleStyle}
            onSubtitleStyleChange={(subtitleStyle: SubtitleStyleId) =>
              setStory((prev) => ({ ...prev, subtitleStyle, updatedAt: Date.now() }))
            }
            onUpdateScene={updateScene}
            onSwapExpression={handleSwapExpression}
            onRegenerateSceneArt={handleRegenSceneArt}
            assets={assets}
            activeVideoProvider={settings.activeVideoProvider}
            animatingSceneId={animatingSceneId}
            onAnimateSceneClip={handleAnimateSceneClip}
            videoErrorMsg={sceneVideoError}
            onApplyAsset={(asset) => handleApplyAssetToScene(asset)}
            onSaveAsset={handleSaveAsset}
            onReplaceSceneMedia={handleReplaceSceneMedia}
            onDownloadAsset={handleDownloadAsset}
            onDeleteAsset={handleDeleteAsset}
            onToast={pushSimpleToast}
            focusPropertiesNonce={inspectorFocusNonce}
            vectorRooms={story.vectorRooms}
            visualRenderMode={story.visualRenderMode}
          />
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        role="tablist"
        aria-label="Mobile studio navigation"
        className="flex h-14 shrink-0 items-center justify-around border-t border-[#26272c] bg-[#141519] md:hidden"
      >
        {RAIL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setMode(item.id);
                if (item.id !== 'timeline') setIsPlaying(false);
              }}
              className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 px-0.5 py-1 text-[9.5px] font-medium ${
                active ? 'text-white' : 'text-[#9ca3af]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span className="truncate max-w-full">
                {item.label === 'Auto-Studio' ? 'Auto' : item.label === 'Photo & Video' ? 'Media' : item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Inspector Slide-Over */}
      {mobileInspectorOpen && (
        <div
          data-lenis-prevent
          className="studio-backdrop-enter fixed inset-0 z-40 flex justify-end overscroll-contain bg-black/70 lg:hidden"
          onClick={() => setMobileInspectorOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Mobile inspector drawer"
            className="studio-modal-enter h-full w-[310px] max-w-[90vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <RightInspectorDrawer
              activeScene={activeScene}
              subtitleStyle={story.subtitleStyle}
              onSubtitleStyleChange={(subtitleStyle: SubtitleStyleId) =>
                setStory((prev) => ({ ...prev, subtitleStyle, updatedAt: Date.now() }))
              }
              onUpdateScene={updateScene}
              onSwapExpression={handleSwapExpression}
              onRegenerateSceneArt={handleRegenSceneArt}
              assets={assets}
              activeVideoProvider={settings.activeVideoProvider}
              animatingSceneId={animatingSceneId}
              onAnimateSceneClip={handleAnimateSceneClip}
              videoErrorMsg={sceneVideoError}
              onApplyAsset={(asset) => handleApplyAssetToScene(asset)}
              onSaveAsset={handleSaveAsset}
              onReplaceSceneMedia={handleReplaceSceneMedia}
              onDownloadAsset={handleDownloadAsset}
              onDeleteAsset={handleDeleteAsset}
              onCloseMobile={() => setMobileInspectorOpen(false)}
              onToast={pushSimpleToast}
              focusPropertiesNonce={inspectorFocusNonce}
              vectorRooms={story.vectorRooms}
              visualRenderMode={story.visualRenderMode}
            />
          </div>
        </div>
      )}

      {/* Modals */}
      <AccountVaultModal
        isOpen={vaultModalOpen}
        initialTab={vaultInitialTab}
        onClose={() => setVaultModalOpen(false)}
        profiles={profiles}
        activeProfile={activeProfile}
        settings={settings}
        onUpdateProfile={handleUpdateProfile}
        onCreateProfile={handleCreateProfile}
        onSwitchProfile={handleSwitchProfile}
        onDeleteProfile={handleDeleteProfile}
        onSettingsChange={handleSettingsChange}
        onBackupImported={handleBackupImported}
        onOpenProjects={() => setMode('projects')}
        authUser={authUser}
        authReady={authReady}
        localProjectCount={projects.length}
        cloudProjectCount={cloudProjectCount}
        cloudSyncing={cloudSyncing}
        cloudSyncMessage={cloudSyncMessage}
        onCloudSyncNow={handleCloudSyncNow}
        onCloudPull={() => handleCloudPull()}
        onAuthUserRefreshed={(u) => {
          setAuthUser(u);
          if (u?.emailVerified) setEmailVerifiedTick((t) => t + 1);
        }}
        onToast={pushSimpleToast}
      />

      <ErrorBoundary
        fallbackTitle="Export Video hit an unexpected error"
        onReset={() => setExportModalOpen(false)}
      >
        <ExportVideoModal
          isOpen={exportModalOpen}
          onClose={() => setExportModalOpen(false)}
          project={story}
          assets={assets}
          avatarConfig={avatarConfig}
          onToast={pushSimpleToast}
        />
      </ErrorBoundary>

      <SettingsModal
        isOpen={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        subtitleStyle={story.subtitleStyle}
        onSubtitleStyleChange={(subtitleStyle: SubtitleStyleId) =>
          setStory((prev) => ({ ...prev, subtitleStyle, updatedAt: Date.now() }))
        }
        onReplayIntro={handleReplayIntro}
        onOpenApiKeys={() => openVault('keys')}
        onResetProject={handleResetProject}
      />

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
