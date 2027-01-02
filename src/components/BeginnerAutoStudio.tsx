import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clapperboard,
  Clock,
  Dices,
  Download,
  ExternalLink,
  Film,
  Info,
  KeyRound,
  Layers,
  Loader2,
  Mic,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Square,
  Upload,
  Video,
  Volume2,
} from 'lucide-react';
import {
  DURATION_PRESETS,
  HAND_DRAWN_STYLES,
  NARRATOR_PRESETS,
  STORY_IDEA_SEEDS,
  buildRandomAvatarConfig,
  formatDurationLabel,
  resolveBackgroundUrl,
} from '../lib/constants';
import {
  AccessoryStyle,
  ApiSettings,
  AssetResolutionTier,
  AvatarConfig,
  HairStyle,
  HandDrawnStyleId,
  MusicTrackMoodId,
  NarratorPresetId,
  OutfitStyle,
  StoryProject,
  StudioAsset,
  VisualRenderMode,
} from '../types/studio';
import type { VaultApiKey } from '../types/vault';
import {
  ANIME_STYLE_SUFFIX,
  PollinationsQueueStatus,
  buildAnimeCharacterPortraitPrompt,
  buildCharacterAnchor,
  computeStorySeed,
  resolvePreloadedAnimeImage,
  subscribePollinationsQueue,
} from '../lib/animeImageEngine';
import {
  generateImageWithProvider,
  isQuotaOrLimitZeroError,
  shouldUseTextOnlyFreeTier,
} from '../lib/providers';
import {
  AutoBuildCheckpoint,
  AutoBuildLocation,
  PosePackKey,
  blobToDataUrl,
  clearAutoBuildCheckpoint,
  loadAutoBuildCheckpoint,
  putCachedMedia,
} from '../lib/indexedDb';
import { POSE_PACK_SPECS, runAutoBuildOrchestrator } from '../lib/autoBuildPipeline';
import { runVectorDirectorPipeline } from '../lib/vectorDirectorPipeline';
import { testKeyAndModelPing } from '../lib/keyTester';
import {
  ThumbnailStyleId,
  buildAutoThumbnailHook,
  renderYouTubeThumbnailDataUrl,
} from '../lib/thumbnailGenerator';
import { applyIFNationDirectorPreset } from '../lib/autoDirector';
import {
  DEFAULT_GEMINI_TEXT_MODEL,
  DEFAULT_OPENROUTER_FREE_MODEL,
  ModelDirectoryCache,
  describeApiError,
  isModelPaidInDirectory,
  loadCachedModelDirectory,
} from '../lib/modelDirectory';

import { AnimeHeroSprite } from './AnimeHeroSprite';
import { StudioImage } from './StudioImage';
import type { ToastVariant } from './ToastHost';

interface BeginnerAutoStudioProps {
  settings: ApiSettings;
  story: StoryProject;
  avatarConfig: AvatarConfig;
  referenceImage: string | null;
  onAvatarChange: (next: AvatarConfig) => void;
  onStoryPatch: (patch: Partial<StoryProject>) => void;
  onProjectBuilt: (nextProject: StoryProject, newAssets: StudioAsset[]) => void;
  onOpenTimeline: () => void;
  onOpenExport: () => void;
  savedKeyCount?: number;
  apiKeys?: VaultApiKey[];
  onUpdateKeyStatus?: (keyId: string, status: VaultApiKey['status'], statusMessage: string) => void;
  onOpenApiKeys?: () => void;
  onSettingsChange?: (next: ApiSettings) => void;
  onSwitchToFreeModel?: (provider: 'openrouter' | 'gemini', modelId: string) => void;
  onSwitchCreatorMode?: (freeOffline: boolean) => void;
  onToast?: (toast: { title: string; detail?: string; variant?: ToastVariant }) => void;
}

type BuildStepStatus = 'idle' | 'running' | 'done' | 'error';

interface BuildStepCard {
  label: string;
  detail: string;
  status: BuildStepStatus;
}

type CreatorPresetStyle = 'anime-cutout' | 'vector-storytime' | 'explainer' | 'custom-art';
type VoiceChoiceMode = 'device' | 'upload' | 'record';

const CREATOR_PRESET_CARDS: Array<{
  id: CreatorPresetStyle;
  label: string;
  tag: string;
  desc: string;
  renderMode: VisualRenderMode;
  styleId: HandDrawnStyleId;
}> = [
  {
    id: 'anime-cutout',
    label: 'Anime Cutout',
    tag: '2D Expressive',
    desc: 'Crisp anime sprites, speed lines & bold camera cuts.',
    renderMode: 'anime-cutout',
    styleId: 'manhwa',
  },
  {
    id: 'vector-storytime',
    label: 'Vector Storytime',
    tag: 'Multi-Cast Puppets',
    desc: 'Jointed cast puppets, 7 camera angles & auto props.',
    renderMode: 'vector-puppet',
    styleId: 'webcomic',
  },
  {
    id: 'explainer',
    label: 'Stick-Figure Explainer',
    tag: 'Fast Story Beats',
    desc: 'Punchy visual props, chalkboard cuts & crisp beats.',
    renderMode: 'vector-puppet',
    styleId: 'flash',
  },
  {
    id: 'custom-art',
    label: 'Custom Art',
    tag: 'Upload PNGs',
    desc: 'Animate your own sprites & backdrops on Timeline.',
    renderMode: 'anime-cutout',
    styleId: 'manhwa',
  },
];

const COMPLETE_AI_PROMPTS = [
  'A lone courier named Kai discovers he can freeze raindrops in midair during a city-wide blackout and uncovers an orbital conspiracy hunting anyone with anomalous bloodlines.',
  'An ordinary transfer student hears encrypted countdown whispers inside fluorescent hallways until a broken mirror wakes an ancient shrine spirit inside her shadow.',
  'In a neon rain megacity, every memory can be auctioned. You wake up inside an obsidian cathedral holding a ledger with zero days left before sunrise wipes the planet.',
  'What if humanity trapped a fallen star inside a bunker—and at 18 you realize the heartbeat shaking the concrete belongs to you?',
];

function createInitialSteps(visualMode: VisualRenderMode = 'anime-cutout'): BuildStepCard[] {
  if (visualMode === 'vector-puppet') {
    return [
      { label: 'Writing Script', detail: 'Story outline, cast & chapters', status: 'idle' },
      { label: 'Drawing Rooms', detail: 'Clean flat-vector sanitized SVGs', status: 'idle' },
      { label: 'Directing Scenes', detail: 'Batched beats, poses & 7 angles', status: 'idle' },
      { label: 'Syncing Voice', detail: '145 wpm narration & SFX cues', status: 'idle' },
      { label: 'Building Timeline', detail: 'Ready to preview & export', status: 'idle' },
    ];
  }
  return [
    { label: 'Writing Script', detail: '3–6s beats & deduplicated rooms', status: 'idle' },
    { label: 'Hero Pose Pack', detail: '6 locked transparent hero poses', status: 'idle' },
    { label: 'Scene Backdrops', detail: 'One render per unique location', status: 'idle' },
    { label: 'Voiceover Sync', detail: 'MP3 or live device speech timing', status: 'idle' },
    { label: 'Building Timeline', detail: 'Ready to preview & export', status: 'idle' },
  ];
}

export function BeginnerAutoStudio({
  settings,
  story,
  avatarConfig,
  referenceImage,
  onAvatarChange,
  onStoryPatch,
  onProjectBuilt,
  onOpenTimeline,
  onOpenExport,
  savedKeyCount = 0,
  apiKeys = [],
  onUpdateKeyStatus,
  onOpenApiKeys,
  onSettingsChange,
  onSwitchToFreeModel,
  onSwitchCreatorMode,
  onToast,
}: BeginnerAutoStudioProps) {
  const buildMode = story.autoBuildMode || 'complete-ai';
  const visualRenderMode: VisualRenderMode = story.visualRenderMode || 'vector-puppet';
  const completeAiPrompt = story.completeAiPrompt ?? COMPLETE_AI_PROMPTS[0];
  const title = story.title || 'What If You Were a God, But Raised by Humans?';
  const protagonist = story.protagonistName ?? 'Kai';
  const durationMin = story.lengthMinutes || 1;
  const preferredQuality: AssetResolutionTier = story.preferredQuality || '4k';
  const rateLimitDelayMs = story.rateLimitDelayMs ?? 1500;
  const styleId: HandDrawnStyleId =
    story.styleId === 'webcomic' || story.styleId === 'flash' ? story.styleId : 'manhwa';
  const narratorId: NarratorPresetId = story.narratorPreset || 'storyteller';
  const bgmMood: MusicTrackMoodId = story.bgmMood || 'dark-piano';
  const cinematicBars = story.cinematicBars === true;
  const autoChapterCards = story.autoChapterCards !== false;
  const autoSpeedLines = story.autoSpeedLines !== false;
  const autoBgmEnabled = story.autoBgmEnabled !== false;
  const autoOutroCard = story.autoOutroCard !== false;

  const [creatorStyle, setCreatorStyle] = useState<CreatorPresetStyle>(() => {
    if (visualRenderMode === 'vector-puppet') {
      return styleId === 'flash' ? 'explainer' : 'vector-storytime';
    }
    return 'anime-cutout';
  });
  const [voiceChoice, setVoiceChoice] = useState<VoiceChoiceMode>('device');
  const [uploadedAudioName, setUploadedAudioName] = useState<string | null>(null);
  const [uploadedAudioDataUrl, setUploadedAudioDataUrl] = useState<string | null>(null);
  const [isRecordingInline, setIsRecordingInline] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const inlineRecorderRef = useRef<MediaRecorder | null>(null);
  const inlineRecChunksRef = useRef<Blob[]>([]);
  const inlineRecTimerRef = useRef<number | null>(null);

  const [previewAura, setPreviewAura] = useState(avatarConfig.expression === 'god-mode');
  const [portraitLoading, setPortraitLoading] = useState(false);
  const [portraitNotice, setPortraitNotice] = useState<string | null>(null);
  const portraitUrl = useMemo(() => resolveBackgroundUrl('night-rooftop'), []);
  const [aiPortraitUrl, setAiPortraitUrl] = useState<string | null>(null);
  const [previewView, setPreviewView] = useState<'composite' | 'ai'>('composite');
  const [queueStatus, setQueueStatus] = useState<PollinationsQueueStatus>({
    busy: false,
    waitingSec: 0,
    rateLimited: false,
    message: null,
  });

  const [testingKeyNow, setTestingKeyNow] = useState(false);
  const [liveKeyTestResult, setLiveKeyTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [building, setBuilding] = useState(false);
  const [finished, setFinished] = useState(false);
  const [applyIfNationAuto, setApplyIfNationAuto] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resumeCheckpoint, setResumeCheckpoint] = useState<AutoBuildCheckpoint | null>(null);
  const [voiceModeResult, setVoiceModeResult] = useState<'openai-tts' | 'device-fallback' | null>(
    null
  );
  const [posePackUrls, setPosePackUrls] = useState<Partial<Record<PosePackKey, string>>>(
    () => (story.posePack as Partial<Record<PosePackKey, string>>) || {}
  );
  const [locationThumbs, setLocationThumbs] = useState<
    Array<{ id: string; name: string; url: string }>
  >([]);
  const [overallPct, setOverallPct] = useState(0);
  const [currentItemLabel, setCurrentItemLabel] = useState('');
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null);
  const [steps, setSteps] = useState<BuildStepCard[]>(() =>
    createInitialSteps(story.visualRenderMode || 'vector-puppet')
  );
  const [advancedOpen, setAdvancedOpen] = useState(false);

  useEffect(() => {
    if (!building && !finished) {
      setSteps(createInitialSteps(visualRenderMode));
    }
  }, [visualRenderMode, building, finished]);

  useEffect(() => {
    return () => {
      if (inlineRecTimerRef.current) window.clearInterval(inlineRecTimerRef.current);
      if (inlineRecorderRef.current?.state === 'recording') {
        inlineRecorderRef.current.stop();
      }
    };
  }, []);

  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [thumbHook, setThumbHook] = useState<string>(
    story.thumbnailHookText || buildAutoThumbnailHook(story.title || '')
  );
  const [thumbStyle, setThumbStyle] = useState<ThumbnailStyleId>('gold');
  const [thumbRendering, setThumbRendering] = useState(false);
  const [builtProjectRef, setBuiltProjectRef] = useState<StoryProject | null>(null);

  const buildAbortRef = useRef<AbortController | null>(null);
  const mp3InputRef = useRef<HTMLInputElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const effectiveAnchor =
    story.characterAnchor?.trim() || buildCharacterAnchor(avatarConfig, protagonist);
  const currentSeed =
    story.consistentSeed ??
    computeStorySeed(`${title.trim() || 'story'}-${protagonist.trim() || 'Kai'}`);
  const usePollinationsDefault = shouldUseTextOnlyFreeTier(settings);
  const hasPaidVideoGenerator =
    !settings.freeBrowserMode && settings.activeVideoProvider !== 'none';

  // Active key & connection status calculation for top pill
  const [directoryCache] = useState<ModelDirectoryCache>(() => loadCachedModelDirectory());
  const activeTextProvider = settings.activeTextProvider;
  const activeTextModelId = useMemo(() => {
    if (activeTextProvider === 'gemini') {
      return settings.geminiTextModel || DEFAULT_GEMINI_TEXT_MODEL;
    }
    if (activeTextProvider === 'openrouter') {
      return settings.openrouterTextModel || DEFAULT_OPENROUTER_FREE_MODEL;
    }
    if (activeTextProvider === 'groq') {
      return settings.groqTextModel || 'llama-3.3-70b-versatile';
    }
    if (activeTextProvider === 'requesty') {
      return settings.requestyTextModel || 'openai/gpt-4o-mini';
    }
    if (activeTextProvider === 'nvidia') {
      return settings.nvidiaTextModel || 'meta/llama-3.3-70b-instruct';
    }
    return undefined;
  }, [
    activeTextProvider,
    settings.geminiTextModel,
    settings.openrouterTextModel,
    settings.groqTextModel,
    settings.requestyTextModel,
    settings.nvidiaTextModel,
  ]);

  const activeModelIsPaid = useMemo(() => {
    if (settings.freeBrowserMode || activeTextProvider === 'browser') return false;
    return isModelPaidInDirectory(activeTextProvider, activeTextModelId, directoryCache.models);
  }, [settings.freeBrowserMode, activeTextProvider, activeTextModelId, directoryCache.models]);

  const activeTextKeyRecord = useMemo(() => {
    if (settings.freeBrowserMode || activeTextProvider === 'browser') return null;
    return (
      apiKeys.find((k) => k.provider === activeTextProvider && k.isDefault) ||
      apiKeys.find((k) => k.provider === activeTextProvider) ||
      null
    );
  }, [apiKeys, activeTextProvider, settings.freeBrowserMode]);

  const activeRawKey = useMemo(() => {
    if (activeTextKeyRecord?.key) return activeTextKeyRecord.key.trim();
    if (activeTextProvider === 'gemini') return settings.geminiKey.trim();
    if (activeTextProvider === 'openrouter') return settings.openrouterKey.trim();
    if (activeTextProvider === 'openai') return settings.openaiKey.trim();
    if (activeTextProvider === 'anthropic') return settings.anthropicKey.trim();
    if (activeTextProvider === 'groq') return settings.groqKey.trim();
    if (activeTextProvider === 'requesty') return settings.requestyKey.trim();
    if (activeTextProvider === 'nvidia') return settings.nvidiaKey.trim();
    return '';
  }, [activeTextKeyRecord, activeTextProvider, settings]);

  const keyStatusPill = useMemo(() => {
    if (settings.freeBrowserMode || activeTextProvider === 'browser') {
      return {
        label: 'Offline Mode (Free)',
        tone: 'border-white/[0.12] bg-[#111114] text-[#F5F5F7]',
        dot: 'bg-[#86868B]',
        errorDetail: null as string | null,
        isApiMode: false,
      };
    }

    const providerLabel =
      activeTextProvider === 'gemini'
        ? 'Gemini'
        : activeTextProvider === 'openrouter'
        ? 'OpenRouter'
        : activeTextProvider === 'groq'
        ? 'Groq'
        : activeTextProvider === 'requesty'
        ? 'Requesty'
        : activeTextProvider === 'nvidia'
        ? 'NVIDIA NIM'
        : activeTextProvider.toUpperCase();

    if (!activeRawKey) {
      return {
        label: `API Key Missing (${providerLabel})`,
        tone: 'border-rose-500/40 bg-rose-950/30 text-rose-200',
        dot: 'bg-rose-400',
        errorDetail: `No ${providerLabel} API key saved. Add a free key or switch to Offline Mode.`,
        isApiMode: true,
      };
    }

    if (liveKeyTestResult) {
      return liveKeyTestResult.ok
        ? {
            label: `Connected: ${providerLabel}`,
            tone: 'border-emerald-500/35 bg-emerald-950/25 text-emerald-200',
            dot: 'bg-emerald-400',
            errorDetail: null,
            isApiMode: true,
          }
        : {
            label: `Invalid / Limit (${providerLabel})`,
            tone: 'border-rose-500/40 bg-rose-950/30 text-rose-200',
            dot: 'bg-rose-400',
            errorDetail: liveKeyTestResult.message,
            isApiMode: true,
          };
    }

    if (activeTextKeyRecord?.status === 'valid') {
      return {
        label: `Connected: ${providerLabel}`,
        tone: 'border-emerald-500/35 bg-emerald-950/25 text-emerald-200',
        dot: 'bg-emerald-400',
        errorDetail: null,
        isApiMode: true,
      };
    }

    if (activeTextKeyRecord?.status === 'invalid' || activeTextKeyRecord?.status === 'quota') {
      return {
        label: `Invalid / Limit (${providerLabel})`,
        tone: 'border-rose-500/40 bg-rose-950/30 text-rose-200',
        dot: 'bg-rose-400',
        errorDetail: activeTextKeyRecord.statusMessage || 'Key verification failed.',
        isApiMode: true,
      };
    }

    return {
      label: `${providerLabel} Key Saved · Test to verify`,
      tone: 'border-white/[0.14] bg-[#111114] text-[#F5F5F7]',
      dot: 'bg-[#86868B]',
      errorDetail: null,
      isApiMode: true,
    };
  }, [settings.freeBrowserMode, activeTextProvider, activeRawKey, liveKeyTestResult, activeTextKeyRecord]);

  useEffect(() => {
    setLiveKeyTestResult(null);
  }, [
    activeTextProvider,
    activeRawKey,
    settings.openrouterTextModel,
    settings.geminiTextModel,
    settings.groqTextModel,
    settings.requestyTextModel,
    settings.nvidiaTextModel,
  ]);

  useEffect(() => {
    return subscribePollinationsQueue(setQueueStatus);
  }, []);

  useEffect(() => {
    let active = true;
    void loadAutoBuildCheckpoint().then((cp) => {
      if (!active || !cp) return;
      if (cp.completedStep > 0 && cp.completedStep < 5) {
        setResumeCheckpoint(cp);
      }
    });
    return () => {
      active = false;
      buildAbortRef.current?.abort();
    };
  }, []);

  const handleQuickTestKey = async () => {
    if (settings.freeBrowserMode || activeTextProvider === 'browser') {
      onOpenApiKeys?.();
      return;
    }
    if (!activeRawKey) {
      onOpenApiKeys?.();
      return;
    }
    setTestingKeyNow(true);
    const modelId =
      activeTextProvider === 'openrouter'
        ? settings.openrouterTextModel
        : activeTextProvider === 'gemini'
        ? settings.geminiTextModel
        : activeTextProvider === 'groq'
        ? settings.groqTextModel
        : activeTextProvider === 'requesty'
        ? settings.requestyTextModel
        : activeTextProvider === 'nvidia'
        ? settings.nvidiaTextModel
        : undefined;
    const result = await testKeyAndModelPing(
      activeTextProvider as
        | 'gemini'
        | 'openrouter'
        | 'openai'
        | 'anthropic'
        | 'groq'
        | 'requesty'
        | 'nvidia',
      activeRawKey,
      modelId
    );
    const ok = result.status === 'valid';
    setLiveKeyTestResult({ ok, message: result.message });
    if (activeTextKeyRecord && onUpdateKeyStatus) {
      onUpdateKeyStatus(activeTextKeyRecord.id, result.status, result.message);
    }
    onToast?.({
      title: ok ? 'API Key & Model Connected' : 'API Key / Model Issue',
      detail: result.message,
      variant: ok ? 'success' : result.status === 'quota' ? 'warning' : 'error',
    });
    setTestingKeyNow(false);
  };

  const handleDrawHeroPreview = async () => {
    setPortraitLoading(true);
    setPortraitNotice(null);
    const prompt = buildAnimeCharacterPortraitPrompt({
      characterAnchor: effectiveAnchor,
      expression: previewAura ? 'god-mode' : 'talking',
      backgroundMode: 'dark-sky',
    });

    try {
      if (
        !settings.freeBrowserMode &&
        settings.activeImageProvider !== 'browser' &&
        !usePollinationsDefault
      ) {
        try {
          const paid = await generateImageWithProvider(settings, prompt, {
            aspectRatio: '1:1',
            referenceImageDataUrl: referenceImage,
          });
          setAiPortraitUrl(paid);
          setPreviewView('ai');
          return;
        } catch (err) {
          if (!isQuotaOrLimitZeroError(err)) {
            throw err;
          }
        }
      }

      const resolved = await resolvePreloadedAnimeImage(
        prompt,
        currentSeed,
        resolveBackgroundUrl('night-rooftop'),
        {
          width: 512,
          height: 512,
          model: 'turbo',
          onQueueStatus: setQueueStatus,
        }
      );

      if (resolved.rateLimited && resolved.isFallback) {
        const msg =
          resolved.notice ||
          'Image cooldown active (1 image / 45s). Wait a moment before retrying.';
        setPortraitNotice(msg);
        onToast?.({ title: 'Image cooldown active', detail: msg, variant: 'warning' });
      } else {
        setAiPortraitUrl(resolved.url);
        setPreviewView('ai');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Hero preview failed.';
      setPortraitNotice(msg);
      onToast?.({ title: 'Hero preview error', detail: msg, variant: 'error' });
    } finally {
      setPortraitLoading(false);
    }
  };

  const handleRandomizeHero = () => {
    const next = buildRandomAvatarConfig({ ...avatarConfig, styleId });
    const nextSeed = Math.floor(Math.random() * 899999) + 100000;
    onAvatarChange(next);
    onStoryPatch({
      characterAnchor: buildCharacterAnchor(next, protagonist),
      consistentSeed: nextSeed,
    });
  };

  const handleCancelBuild = () => {
    buildAbortRef.current?.abort();
  };

  const handleDiscardCheckpoint = async () => {
    await clearAutoBuildCheckpoint();
    setResumeCheckpoint(null);
    onToast?.({ title: 'Saved build checkpoint cleared', variant: 'info' });
  };

  const handleAttachGlobalMp3 = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await blobToDataUrl(file);
    await putCachedMedia(`audio:custom:${Date.now()}`, dataUrl, 'audio');
    setUploadedAudioDataUrl(dataUrl);
    setUploadedAudioName(file.name);
    setVoiceChoice('upload');

    const targetProject = builtProjectRef ?? story;
    if (targetProject.scenes.length > 0) {
      const nextScenes = targetProject.scenes.map((sc, idx) =>
        idx === 0 ? { ...sc, audioUrl: dataUrl } : sc
      );
      const updatedProject: StoryProject = {
        ...targetProject,
        scenes: nextScenes,
        updatedAt: Date.now(),
      };
      setBuiltProjectRef(updatedProject);
      onProjectBuilt(updatedProject, []);
    }
    onToast?.({
      title: 'Voice audio ready',
      detail: `${file.name} attached`,
      variant: 'success',
    });
  };

  const toggleInlineMicRecord = async () => {
    if (isRecordingInline && inlineRecorderRef.current) {
      inlineRecorderRef.current.stop();
      setIsRecordingInline(false);
      if (inlineRecTimerRef.current) window.clearInterval(inlineRecTimerRef.current);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      inlineRecChunksRef.current = [];
      const rec = new MediaRecorder(stream);
      inlineRecorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) inlineRecChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(inlineRecChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const dataUrl = await blobToDataUrl(blob);
        setUploadedAudioDataUrl(dataUrl);
        setUploadedAudioName(`Recorded Voice (${recSec || 1}s)`);
        setVoiceChoice('record');
        onToast?.({
          title: 'Voice recording saved',
          detail: 'Will attach automatically when your video builds.',
          variant: 'success',
        });
      };
      rec.start();
      setIsRecordingInline(true);
      setRecSec(0);
      inlineRecTimerRef.current = window.setInterval(() => setRecSec((s) => s + 1), 1000);
    } catch {
      onToast?.({
        title: 'Microphone access needed',
        detail: 'Allow mic access in your browser or use Upload MP3 / Device Voice.',
        variant: 'warning',
      });
    }
  };

  const handleBuildEntireVideo = async (
    resumeMode = false,
    exportAfterBuild = false,
    forceOfflineOverride = false
  ) => {
    buildAbortRef.current?.abort();
    const controller = new AbortController();
    buildAbortRef.current = controller;

    const effectiveSettings: ApiSettings = forceOfflineOverride
      ? {
          ...settings,
          freeBrowserMode: true,
          activeTextProvider: 'browser',
          activeImageProvider: 'browser',
          activeVideoProvider: 'none',
        }
      : settings;

    const activeCheckpoint = resumeMode ? resumeCheckpoint : null;
    const effectiveVisualMode: VisualRenderMode =
      activeCheckpoint?.visualRenderMode || visualRenderMode;

    setBuilding(true);
    setFinished(false);
    setErrorMsg(null);
    setPortraitNotice(null);
    setOverallPct(resumeMode && activeCheckpoint ? activeCheckpoint.completedStep * 18 : 4);
    setEtaSeconds(null);
    setCurrentItemLabel(
      resumeMode && activeCheckpoint
        ? effectiveVisualMode === 'vector-puppet' && activeCheckpoint.vectorTotalBatches
          ? `Writing Script & Directing Batch ${(activeCheckpoint.vectorCompletedBatches ?? 0) + 1}/${activeCheckpoint.vectorTotalBatches}...`
          : `Resuming from Step ${activeCheckpoint.completedStep + 1}/5...`
        : 'Writing Script...'
    );

    if (!resumeMode) {
      await clearAutoBuildCheckpoint();
      setResumeCheckpoint(null);
      setPosePackUrls({});
      setLocationThumbs([]);
      setSteps(createInitialSteps(effectiveVisualMode));
    } else if (activeCheckpoint) {
      setSteps(
        createInitialSteps(effectiveVisualMode).map((s, idx) =>
          idx < activeCheckpoint.completedStep
            ? { ...s, status: 'done', detail: 'Restored from checkpoint' }
            : s
        )
      );
      setPosePackUrls(activeCheckpoint.posePack);
      if (activeCheckpoint.vectorRooms && activeCheckpoint.vectorRooms.length > 0) {
        setLocationThumbs(
          activeCheckpoint.vectorRooms.map((r) => ({
            id: r.id,
            name: r.name,
            url: r.dataUrl,
          }))
        );
      } else {
        const restoredLocs: AutoBuildLocation[] = activeCheckpoint.beatPlan?.locations ?? [];
        setLocationThumbs(
          restoredLocs
            .filter((l) => Boolean(activeCheckpoint.locationBackgrounds[l.id]))
            .map((l) => ({
              id: l.id,
              name: l.name,
              url: activeCheckpoint.locationBackgrounds[l.id],
            }))
        );
      }
    }

    const rawConcept =
      (activeCheckpoint?.prompt ??
        (buildMode === 'complete-ai' ? completeAiPrompt : title)).trim() ||
      COMPLETE_AI_PROMPTS[0];

    let activeStepIdx: 0 | 1 | 2 | 3 | 4 = 0;

    try {
      const result =
        effectiveVisualMode === 'vector-puppet'
          ? await runVectorDirectorPipeline({
              prompt: rawConcept,
              heroName: protagonist,
              lengthMinutes: Math.max(1, Math.min(180, Math.round(durationMin || 5))),
              styleId,
              preferredQuality,
              narratorPreset: narratorId,
              bgmMood,
              cinematicBars,
              autoChapterCards,
              autoSpeedLines,
              autoBgmEnabled,
              autoOutroCard,
              consistentSeed: activeCheckpoint?.consistentSeed ?? currentSeed,
              rateLimitDelayMs,
              avatarConfig: { ...avatarConfig, styleId },
              settings: effectiveSettings,
              storyBase: { ...story, autoBuildMode: buildMode, visualRenderMode: 'vector-puppet' },
              initialCheckpoint: activeCheckpoint,
              signal: controller.signal,
              callbacks: {
                onProgress: (info) => {
                  activeStepIdx = info.stepIndex;
                  setOverallPct(info.overallPercent);
                  setCurrentItemLabel(info.currentItemLabel);
                  setEtaSeconds(info.etaSeconds);
                },
                onStepState: (stepIdx, status, detail) => {
                  activeStepIdx = stepIdx;
                  setSteps((prev) =>
                    prev.map((s, idx) => (idx === stepIdx ? { ...s, status, detail } : s))
                  );
                },
                onRoomsReady: (rooms) => {
                  setLocationThumbs(
                    rooms.map((r) => ({ id: r.id, name: r.name, url: r.dataUrl }))
                  );
                },
                onCheckpointSaved: (cp) => {
                  setResumeCheckpoint(cp);
                },
              },
            })
          : await runAutoBuildOrchestrator({
              prompt: rawConcept,
              buildMode,
              heroName: protagonist,
              lengthMinutes: Math.max(1, Math.min(180, Math.round(durationMin || 5))),
              styleId,
              preferredQuality,
              narratorPreset: narratorId,
              bgmMood,
              cinematicBars,
              autoChapterCards,
              autoSpeedLines,
              autoBgmEnabled,
              autoOutroCard,
              consistentSeed: activeCheckpoint?.consistentSeed ?? currentSeed,
              rateLimitDelayMs,
              avatarConfig: { ...avatarConfig, styleId },
              referenceImage,
              settings: effectiveSettings,
              storyBase: story,
              initialCheckpoint: activeCheckpoint,
              signal: controller.signal,
              onProgress: (info) => {
                activeStepIdx = info.stepIndex;
                setOverallPct(info.overallPercent);
                setCurrentItemLabel(info.currentItemLabel);
                setEtaSeconds(info.etaSeconds);
              },
              onStepState: (stepIdx, status, detail) => {
                activeStepIdx = stepIdx;
                setSteps((prev) =>
                  prev.map((s, idx) => (idx === stepIdx ? { ...s, status, detail } : s))
                );
              },
              onPoseReady: (pose, url) => {
                setPosePackUrls((prev) => ({ ...prev, [pose]: url }));
              },
              onLocationReady: (locationId, url) => {
                setLocationThumbs((prev) => {
                  const exists = prev.some((p) => p.id === locationId);
                  if (exists) {
                    return prev.map((p) => (p.id === locationId ? { ...p, url } : p));
                  }
                  return [
                    ...prev,
                    { id: locationId, name: locationId.replace(/-/g, ' '), url },
                  ];
                });
              },
              onCheckpointSaved: (cp) => {
                setResumeCheckpoint(cp);
                if (cp.beatPlan?.locations) {
                  setLocationThumbs(
                    cp.beatPlan.locations
                      .filter((l) => Boolean(cp.locationBackgrounds[l.id]))
                      .map((l) => ({
                        id: l.id,
                        name: l.name,
                        url: cp.locationBackgrounds[l.id],
                      }))
                  );
                }
              },
            });

      await clearAutoBuildCheckpoint();
      setResumeCheckpoint(null);

      // Attach custom uploaded or recorded voiceover if provided in Step 2
      let builtScenes = result.project.scenes;
      if (uploadedAudioDataUrl && builtScenes.length > 0 && !builtScenes[0].audioUrl) {
        builtScenes = builtScenes.map((sc, idx) =>
          idx === 0 ? { ...sc, audioUrl: uploadedAudioDataUrl } : sc
        );
      }

      const autoHook = buildAutoThumbnailHook(result.project.title);
      const ifNationPreset =
        applyIfNationAuto && effectiveVisualMode !== 'vector-puppet'
          ? applyIFNationDirectorPreset(builtScenes)
          : null;
      const finalProject: StoryProject = {
        ...result.project,
        scenes: builtScenes,
        ...(ifNationPreset ?? {}),
        visualRenderMode: effectiveVisualMode,
        subtitleStyle: applyIfNationAuto ? 'youtube' : result.project.subtitleStyle,
        thumbnailHookText: autoHook,
      };

      onProjectBuilt(finalProject, result.createdAssets);
      setBuiltProjectRef(finalProject);
      setVoiceModeResult(result.voiceMode);
      setThumbHook(autoHook);
      try {
        const renderedThumb = await renderYouTubeThumbnailDataUrl(
          finalProject,
          autoHook,
          thumbStyle,
          avatarConfig
        );
        setThumbUrl(renderedThumb);
      } catch {
        setThumbUrl(finalProject.scenes[0]?.backgroundUrl ?? null);
      }

      setFinished(true);
      onToast?.({
        title: `Video ready (${finalProject.scenes.length} scenes)`,
        detail: exportAfterBuild
          ? 'Ready to render MP4, Thumbnail & .srt captions!'
          : 'Ready to Preview & Export on Timeline.',
        variant: 'success',
      });
      onOpenTimeline();
      if (exportAfterBuild) {
        onOpenExport();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Auto-build failed.';
      setErrorMsg(msg);
      if (keyStatusPill.isApiMode) {
        setLiveKeyTestResult({ ok: false, message: msg });
      }
      setSteps((prev) =>
        prev.map((s, idx) =>
          idx === activeStepIdx && s.status === 'running'
            ? { ...s, status: 'error', detail: msg }
            : s
        )
      );
      const latestCp = await loadAutoBuildCheckpoint().catch(() => null);
      if (latestCp && latestCp.completedStep < 5) {
        setResumeCheckpoint(latestCp);
      }
      onToast?.({ title: 'Generation stopped', detail: msg, variant: 'error' });
    } finally {
      setBuilding(false);
    }
  };

  const canGenerate =
    buildMode === 'complete-ai' ? Boolean(completeAiPrompt.trim()) : Boolean(title.trim());

  const poseThumbEntries = POSE_PACK_SPECS.map((spec) => ({
    ...spec,
    url: posePackUrls[spec.key],
  }));
  const hasAnyPoseThumbs = poseThumbEntries.some((p) => Boolean(p.url));

  const handleSelectCreatorPreset = (preset: (typeof CREATOR_PRESET_CARDS)[number]) => {
    setCreatorStyle(preset.id);
    onStoryPatch({
      visualRenderMode: preset.renderMode,
      styleId: preset.styleId,
    });
    onAvatarChange({ ...avatarConfig, styleId: preset.styleId });
  };

  // Clear 4-milestone label for Step 3 status bar
  const highLevelStage = useMemo(() => {
    if (finished) return 'Ready to Preview & Export';
    if (!building) return 'Ready';
    if (overallPct < 25) return 'Writing Script...';
    if (overallPct < 78) return 'Directing Scenes...';
    return 'Building Timeline...';
  }, [building, finished, overallPct]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <input
        ref={mp3InputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => void handleAttachGlobalMp3(e)}
      />

      {/* TOP-OF-STUDIO MODE & KEY STATUS BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#26272c] bg-[#141519] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${keyStatusPill.tone}`}
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${keyStatusPill.dot}`} aria-hidden="true" />
            <span>{keyStatusPill.label}</span>
          </div>

          {activeModelIsPaid && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#111114] px-2.5 py-1 text-[11px] text-[#86868B]">
              <Info className="h-3 w-3 shrink-0 text-[#0071E3]" strokeWidth={1.5} />
              Paid model: uses your API billing credits.
            </span>
          )}

          {keyStatusPill.errorDetail && (
            <span className="text-xs font-medium text-rose-300">
              {keyStatusPill.errorDetail}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {keyStatusPill.isApiMode && activeRawKey && (
            <button
              type="button"
              disabled={testingKeyNow}
              onClick={() => void handleQuickTestKey()}
              className="studio-btn flex items-center gap-1.5 rounded-lg border border-[#2e2f36] bg-[#1b1c21] px-3 py-1.5 text-xs font-semibold text-[#e4e4e7] hover:border-[#4b4d56]"
            >
              {testingKeyNow ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" strokeWidth={1.5} />
              )}
              Test Key
            </button>
          )}

          {onSwitchCreatorMode && (
            <button
              type="button"
              onClick={() => onSwitchCreatorMode(!settings.freeBrowserMode)}
              className="rounded-lg border border-[#2e2f36] bg-[#1b1c21] px-3 py-1.5 text-xs font-medium text-[#d4d4d8] hover:border-[#4b4d56] hover:text-white"
            >
              {settings.freeBrowserMode ? 'Switch to API Key Mode' : 'Switch to Offline Mode'}
            </button>
          )}

          {onOpenApiKeys && (
            <button
              type="button"
              onClick={onOpenApiKeys}
              className="flex items-center gap-1.5 rounded-lg border border-[#2e2f36] bg-[#1b1c21] px-3 py-1.5 text-xs font-semibold text-[#f4f4f5] hover:border-[#4b4d56]"
            >
              <KeyRound className="h-3.5 w-3.5" strokeWidth={1.5} />
              API Keys ({savedKeyCount})
            </button>
          )}
        </div>
      </div>

      {/* Saved Checkpoint Resume Banner */}
      {resumeCheckpoint && !building && resumeCheckpoint.completedStep < 5 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2e3037] bg-[#18191e] px-4 py-3 text-xs text-[#e4e4e7]">
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-white">
              {resumeCheckpoint.visualRenderMode === 'vector-puppet' && resumeCheckpoint.vectorTotalBatches
                ? `Saved progress (${resumeCheckpoint.vectorCompletedBatches ?? 0}/${resumeCheckpoint.vectorTotalBatches} batches · ${resumeCheckpoint.vectorScenes?.length ?? 0} scenes)`
                : `Incomplete build saved (Step ${resumeCheckpoint.completedStep}/5)`}
            </p>
            <p className="truncate text-[11px] text-[#9ca3af]">
              {resumeCheckpoint.prompt}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void handleBuildEntireVideo(true)}
              className="studio-btn flex items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-3 py-1.5 text-xs font-bold text-[#0d0e11] whitespace-nowrap hover:bg-white"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
              Resume Build
            </button>
            <button
              type="button"
              onClick={() => void handleDiscardCheckpoint()}
              className="rounded-lg border border-[#32333b] px-2.5 py-1.5 text-[11px] font-medium text-[#d4d4d8] hover:border-[#4b4d56] hover:text-white"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {queueStatus.busy && queueStatus.message && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[#2c2d34] bg-[#16171c] px-4 py-2.5 text-xs text-[#e4e4e7]">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#d4d4d8]" strokeWidth={1.5} />
          <span className="font-medium tabular-nums">{queueStatus.message}</span>
        </div>
      )}

      {/* MAIN 3-STEP BEGINNER WORKFLOW */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Left 7 Cols: Step 1 + Step 2 + Step 3 CTA */}
        <div className="space-y-5 xl:col-span-7">
          {/* STEP 1 · PICK STYLE & TYPE IDEA */}
          <section className="space-y-4 rounded-xl border border-[#26272c] bg-[#141519] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222328] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f4f4f5] font-mono text-xs font-bold text-[#0d0e11]">
                  1
                </span>
                <h2 className="font-display text-base font-bold tracking-[-0.02em] text-[#f4f4f5]">
                  Pick Style &amp; Write Story Idea
                </h2>
              </div>

              <div className="flex items-center gap-1 rounded-lg border border-[#26272c] bg-[#0d0e11] p-0.5 text-[11px]">
                <button
                  type="button"
                  aria-pressed={buildMode === 'complete-ai'}
                  onClick={() => onStoryPatch({ autoBuildMode: 'complete-ai' })}
                  className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                    buildMode === 'complete-ai'
                      ? 'bg-[#26272e] text-white'
                      : 'text-[#9ca3af] hover:text-white'
                  }`}
                >
                  Story Prompt
                </button>
                <button
                  type="button"
                  aria-pressed={buildMode === 'quick'}
                  onClick={() => onStoryPatch({ autoBuildMode: 'quick' })}
                  className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                    buildMode === 'quick'
                      ? 'bg-[#26272e] text-white'
                      : 'text-[#9ca3af] hover:text-white'
                  }`}
                >
                  Quick Hook Title
                </button>
              </div>
            </div>

            {/* 4 Beginner Styles */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {CREATOR_PRESET_CARDS.map((card) => {
                const active = creatorStyle === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectCreatorPreset(card)}
                    className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-white/60 bg-[#1e1f25] text-white'
                        : 'border-[#26272c] bg-[#0f1014] text-[#d4d4d8] hover:border-[#3f4048]'
                    }`}
                  >
                    <div>
                      <span className="text-[11px] font-medium text-[#9ca3af]">
                        {card.tag}
                      </span>
                      <p className="mt-0.5 text-xs font-bold text-white">{card.label}</p>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-[#9ca3af]">{card.desc}</p>
                  </button>
                );
              })}
            </div>

            {/* Story Idea Input + Hero Name */}
            {buildMode === 'complete-ai' ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <label className="flex flex-col gap-1.5 sm:col-span-9">
                    <span className="text-xs font-medium text-[#d4d4d8]">
                      What happens in your video?
                    </span>
                    <textarea
                      rows={3}
                      value={completeAiPrompt}
                      title={completeAiPrompt}
                      onChange={(e) => onStoryPatch({ completeAiPrompt: e.target.value })}
                      placeholder="Example: What if every lie you told floated over your head at school?"
                      className="w-full resize-y rounded-lg border border-[#2a2b31] bg-[#0d0e11] p-3 text-sm leading-relaxed text-[#f4f4f5] placeholder-[#6b7280]"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 sm:col-span-3">
                    <span className="text-xs font-medium text-[#d4d4d8]">Hero Name</span>
                    <input
                      type="text"
                      value={protagonist}
                      title={protagonist}
                      onChange={(e) => onStoryPatch({ protagonistName: e.target.value })}
                      placeholder="Kai"
                      className="h-11 rounded-lg border border-[#2a2b31] bg-[#0d0e11] px-3 text-sm text-[#f4f4f5]"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] text-[#9ca3af]">Ideas:</span>
                  {COMPLETE_AI_PROMPTS.map((idea, idx) => (
                    <button
                      key={idea}
                      type="button"
                      title={idea}
                      onClick={() => onStoryPatch({ completeAiPrompt: idea })}
                      className="studio-btn rounded-md border border-[#26272c] bg-[#0f1014] px-2.5 py-1 text-[11px] text-[#d4d4d8] hover:border-[#4b4d56] hover:text-white"
                    >
                      Idea #{idx + 1}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <label className="flex flex-col gap-1.5 sm:col-span-9">
                    <span className="text-xs font-medium text-[#d4d4d8]">Video Title / Hook</span>
                    <input
                      type="text"
                      value={title}
                      title={title}
                      onChange={(e) => onStoryPatch({ title: e.target.value })}
                      placeholder="What If You Were a God, But Raised by Humans?"
                      className="h-11 w-full rounded-lg border border-[#2a2b31] bg-[#0d0e11] px-3.5 text-sm font-medium text-[#f4f4f5] placeholder-[#6b7280]"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 sm:col-span-3">
                    <span className="text-xs font-medium text-[#d4d4d8]">Hero Name</span>
                    <input
                      type="text"
                      value={protagonist}
                      title={protagonist}
                      onChange={(e) => onStoryPatch({ protagonistName: e.target.value })}
                      placeholder="Kai"
                      className="h-11 w-full rounded-lg border border-[#2a2b31] bg-[#0d0e11] px-3 text-sm text-[#f4f4f5]"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] text-[#9ca3af]">Starters:</span>
                  {STORY_IDEA_SEEDS.map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => onStoryPatch({ title: idea })}
                      className="studio-btn rounded-md border border-[#26272c] bg-[#0f1014] px-2.5 py-1 text-[11px] text-[#d4d4d8] hover:border-[#4b4d56] hover:text-white"
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Video Duration */}
            <div className="space-y-2 border-t border-[#222328] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-medium text-[#d4d4d8]">
                  <Clock className="h-3.5 w-3.5 text-[#9ca3af]" strokeWidth={1.5} />
                  Video Length ({formatDurationLabel(durationMin * 60)})
                </span>
                <label className="flex items-center gap-2 text-[11px] text-[#9ca3af]">
                  <span>Custom mins:</span>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={durationMin}
                    onChange={(e) =>
                      onStoryPatch({
                        lengthMinutes: Math.max(1, Math.min(180, Number(e.target.value) || 1)),
                      })
                    }
                    aria-label="Custom video duration in minutes"
                    className="h-7 w-16 rounded border border-[#2a2b31] bg-[#0d0e11] px-2 font-mono text-xs text-white tabular-nums"
                  />
                </label>
              </div>
              <div className="grid grid-cols-4 gap-1.5 rounded-lg border border-[#26272c] bg-[#0d0e11] p-1 sm:grid-cols-7">
                {DURATION_PRESETS.map((preset) => (
                  <button
                    key={preset.minutes}
                    type="button"
                    aria-pressed={durationMin === preset.minutes}
                    onClick={() => onStoryPatch({ lengthMinutes: preset.minutes })}
                    className={`rounded-md py-2 text-xs font-semibold whitespace-nowrap tabular-nums transition-colors ${
                      durationMin === preset.minutes
                        ? 'bg-[#f4f4f5] text-[#0d0e11]'
                        : 'text-[#9ca3af] hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* STEP 2 · CHOOSE VOICE */}
          <section className="space-y-4 rounded-xl border border-[#26272c] bg-[#141519] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222328] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f4f4f5] font-mono text-xs font-bold text-[#0d0e11]">
                  2
                </span>
                <h2 className="font-display text-base font-bold tracking-[-0.02em] text-[#f4f4f5]">
                  Pick a Voice
                </h2>
              </div>
              {uploadedAudioName && (
                <span className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                  Attached: {uploadedAudioName}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                aria-pressed={voiceChoice === 'device'}
                onClick={() => setVoiceChoice('device')}
                className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition ${
                  voiceChoice === 'device'
                    ? 'border-white/60 bg-[#1e1f25]'
                    : 'border-[#26272c] bg-[#0f1014] hover:border-[#3f4048]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Volume2 className="h-3.5 w-3.5 text-[#e4e4e7]" strokeWidth={1.5} />
                  Device Voice (Free)
                </div>
                <p className="text-[11px] text-[#9ca3af]">
                  Instant narration synced to captions and lip-flap.
                </p>
              </button>

              <button
                type="button"
                aria-pressed={voiceChoice === 'upload'}
                onClick={() => mp3InputRef.current?.click()}
                className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition ${
                  voiceChoice === 'upload'
                    ? 'border-white/60 bg-[#1e1f25]'
                    : 'border-[#26272c] bg-[#0f1014] hover:border-[#3f4048]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Upload className="h-3.5 w-3.5 text-[#e4e4e7]" strokeWidth={1.5} />
                  Upload MP3
                </div>
                <p className="text-[11px] text-[#9ca3af]">
                  Drop in any MP3 or WAV track to bake into MP4.
                </p>
              </button>

              <button
                type="button"
                aria-pressed={voiceChoice === 'record' || isRecordingInline}
                onClick={() => void toggleInlineMicRecord()}
                className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition ${
                  isRecordingInline
                    ? 'border-rose-500 bg-rose-500/15'
                    : voiceChoice === 'record'
                    ? 'border-white/60 bg-[#1e1f25]'
                    : 'border-[#26272c] bg-[#0f1014] hover:border-[#3f4048]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Mic
                    strokeWidth={1.5}
                    className={`h-3.5 w-3.5 ${isRecordingInline ? 'animate-pulse text-rose-400' : 'text-[#e4e4e7]'}`}
                  />
                  {isRecordingInline ? `Stop Recording (${recSec}s)` : 'Record My Voice'}
                </div>
                <p className="text-[11px] text-[#9ca3af]">
                  {isRecordingInline
                    ? 'Click again when finished speaking.'
                    : 'Record right here or per scene on Timeline.'}
                </p>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-[#d4d4d8]">Narrator Style</span>
                <select
                  value={narratorId}
                  onChange={(e) =>
                    onStoryPatch({ narratorPreset: e.target.value as NarratorPresetId })
                  }
                  className="h-9 w-full rounded-lg border border-[#2a2b31] bg-[#0d0e11] px-3 text-xs font-medium text-[#f4f4f5]"
                >
                  {NARRATOR_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-[#d4d4d8]">Background Music Mood</span>
                <select
                  value={bgmMood}
                  onChange={(e) =>
                    onStoryPatch({ bgmMood: e.target.value as MusicTrackMoodId })
                  }
                  aria-label="Soundtrack mood"
                  className="h-9 w-full rounded-lg border border-[#2a2b31] bg-[#0d0e11] px-3 text-xs font-medium text-[#f4f4f5]"
                >
                  <option value="dark-piano">Dark Piano Suspense</option>
                  <option value="epic-synth">Epic Orchestral Synth</option>
                  <option value="lofi-mystery">Mystery Lo-Fi Beat</option>
                </select>
              </label>
            </div>
          </section>

          {/* STEP 3 · GENERATE VIDEO NOW */}
          <section className="space-y-4 rounded-xl border border-[#26272c] bg-[#141519] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222328] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f4f4f5] font-mono text-xs font-bold text-[#0d0e11]">
                  3
                </span>
                <h2 className="font-display text-base font-bold tracking-[-0.02em] text-[#f4f4f5]">
                  Generate Video Now
                </h2>
              </div>
              <button
                type="button"
                aria-expanded={advancedOpen}
                onClick={() => setAdvancedOpen((v) => !v)}
                className="flex items-center gap-1 text-xs font-medium text-[#a1a1aa] hover:text-white"
              >
                <span>{advancedOpen ? 'Hide Advanced Options' : 'Advanced Options'}</span>
                <ChevronDown
                  strokeWidth={1.5}
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${advancedOpen ? 'rotate-180' : ''}`}
                />
              </button>
            </div>

            {advancedOpen && (
              <div className="space-y-3 rounded-xl border border-[#26272c] bg-[#0f1014] p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#d4d4d8]">Export Resolution</span>
                    <select
                      value={preferredQuality}
                      onChange={(e) =>
                        onStoryPatch({ preferredQuality: e.target.value as AssetResolutionTier })
                      }
                      className="h-9 rounded-lg border border-[#2a2b31] bg-[#0d0e11] px-2.5 text-xs text-[#f4f4f5]"
                    >
                      <option value="4k">4K UHD (3840×2160 Export)</option>
                      <option value="1080p">1080p Full HD (1920×1080)</option>
                      <option value="720p">720p HD (1280×720 Fast)</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#d4d4d8]">API Rate-Limit Pace</span>
                    <select
                      value={rateLimitDelayMs}
                      onChange={(e) => onStoryPatch({ rateLimitDelayMs: Number(e.target.value) })}
                      className="h-9 rounded-lg border border-[#2a2b31] bg-[#0d0e11] px-2.5 text-xs text-[#f4f4f5]"
                    >
                      <option value={500}>500ms (Fast)</option>
                      <option value={1500}>1500ms (Default)</option>
                      <option value={3000}>3000ms (Safe)</option>
                      <option value={6000}>6000ms (Ultra-Safe)</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#d4d4d8]">Story Seed #</span>
                    <input
                      type="number"
                      min={1}
                      value={currentSeed}
                      onChange={(e) =>
                        onStoryPatch({
                          consistentSeed: Math.max(1, Number(e.target.value) || 100000),
                        })
                      }
                      aria-label="Story Seed Lock"
                      className="h-9 rounded-lg border border-[#2a2b31] bg-[#0d0e11] px-2.5 font-mono text-xs tabular-nums text-[#f4f4f5]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {[
                    {
                      label: 'Auto-Ducked BGM + SFX',
                      checked: autoBgmEnabled,
                      onChange: (checked: boolean) => onStoryPatch({ autoBgmEnabled: checked }),
                    },
                    {
                      label: 'Speed Lines & Impact Cuts',
                      checked: autoSpeedLines,
                      onChange: (checked: boolean) => onStoryPatch({ autoSpeedLines: checked }),
                    },
                    {
                      label: 'Chapter Title Cards',
                      checked: autoChapterCards,
                      onChange: (checked: boolean) => onStoryPatch({ autoChapterCards: checked }),
                    },
                    {
                      label: 'Outro End Card',
                      checked: autoOutroCard,
                      onChange: (checked: boolean) => onStoryPatch({ autoOutroCard: checked }),
                    },
                    {
                      label: 'Auto Story FX Preset',
                      checked: applyIfNationAuto,
                      onChange: (checked: boolean) => setApplyIfNationAuto(checked),
                    },
                    {
                      label: '2.35:1 Letterbox Bars',
                      checked: cinematicBars,
                      onChange: (checked: boolean) => onStoryPatch({ cinematicBars: checked }),
                    },
                  ].map((item) => (
                    <label
                      key={item.label}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#222328] bg-[#141519] px-3 py-1.5 text-xs text-[#d4d4d8]"
                    >
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) => item.onChange(e.target.checked)}
                        className="accent-[#f4f4f5]"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {HAND_DRAWN_STYLES.map((style) => {
                    const active = styleId === style.id;
                    return (
                      <button
                        key={style.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          onStoryPatch({ styleId: style.id });
                          onAvatarChange({ ...avatarConfig, styleId: style.id });
                        }}
                        className={`rounded-lg border p-2 text-left text-[11px] ${
                          active
                            ? 'border-white/60 bg-[#1e1f25] text-white'
                            : 'border-[#26272c] bg-[#141519] text-[#9ca3af]'
                        }`}
                      >
                        {style.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ONE BIG HIGH-CONTRAST PRIMARY BUTTON */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={building || !canGenerate}
                onClick={() => void handleBuildEntireVideo(false, false)}
                className="studio-btn flex flex-1 items-center justify-center gap-2.5 rounded-full bg-[#0071E3] px-7 py-4 text-base font-semibold text-white hover:bg-[#0077ED] disabled:opacity-50"
              >
                {building ? (
                  <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Play className="h-5 w-5 fill-current" strokeWidth={1.5} />
                )}
                {building ? highLevelStage : 'Generate Video Now'}
              </button>

              {building ? (
                <button
                  type="button"
                  onClick={handleCancelBuild}
                  className="studio-btn flex items-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-950/35 px-4 py-4 text-xs font-bold text-rose-200 hover:bg-rose-950/60"
                >
                  <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canGenerate}
                  onClick={() => void handleBuildEntireVideo(false, true)}
                  title="Builds the full video and opens Export right away"
                  className="studio-btn flex items-center gap-1.5 rounded-xl border border-[#2e2f36] bg-[#1b1c21] px-4 py-4 text-xs font-semibold text-[#e4e4e7] hover:border-[#4b4d56] disabled:opacity-50"
                >
                  <Download className="h-4 w-4" strokeWidth={1.5} />
                  Build &amp; Export
                </button>
              )}
            </div>

            {hasPaidVideoGenerator && (
              <p className="flex items-center gap-1.5 text-[11px] text-[#9ca3af]">
                <Video className="h-3.5 w-3.5 text-[#d4d4d8]" strokeWidth={1.5} />
                Paid AI Video Engine ({settings.activeVideoProvider.toUpperCase()}) stays manual per clip in Properties so Auto-Build incurs zero extra charges.
              </p>
            )}
          </section>
        </div>

        {/* Right 5 Cols: Dominant 16:9 Live Preview */}
        <section className="space-y-4 rounded-xl border border-[#26272c] bg-[#141519] p-6 xl:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222328] pb-3">
            <span className="text-sm font-semibold text-[#f4f4f5]">
              16:9 Stage Preview
            </span>
            <span className="font-mono text-[11px] text-[#9ca3af]">
              {creatorStyle === 'vector-storytime' || creatorStyle === 'explainer' ? 'Vector Puppets' : '2D Cutout'}
            </span>
          </div>

          <div
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = (e.clientX - rect.left) / rect.width - 0.5;
              const ny = (e.clientY - rect.top) / rect.height - 0.5;
              setTilt({ rx: -ny * 7, ry: nx * 9 });
            }}
            onPointerLeave={() => setTilt({ rx: 0, ry: 0 })}
            className={`relative aspect-video w-full overflow-hidden rounded-xl border transition-colors duration-150 ${
              previewAura ? 'border-amber-400/70' : 'border-[#2c2d34]'
            } bg-[#0d0e11]`}
            style={{
              transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              transition:
                tilt.rx === 0 && tilt.ry === 0
                  ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
                  : 'none',
            }}
          >
            {previewView === 'ai' && aiPortraitUrl ? (
              <StudioImage
                src={aiPortraitUrl}
                alt="AI-rendered 2D protagonist portrait preview"
                crossOrigin="anonymous"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <>
                <StudioImage
                  src={portraitUrl}
                  alt="Night rooftop stage backdrop"
                  crossOrigin="anonymous"
                  referrerPolicy="no-referrer"
                  className={`h-full w-full object-cover transition-all duration-200 ${
                    previewAura ? 'brightness-75 contrast-125' : 'brightness-90'
                  }`}
                />
                {previewAura && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_52%,rgba(250,204,21,0.28),rgba(245,158,11,0.08)_48%,transparent_75%)]"
                  />
                )}
                <div className="pointer-events-none absolute inset-0 flex items-end justify-center pt-4">
                  <AnimeHeroSprite
                    avatarConfig={avatarConfig}
                    godModeAura={previewAura}
                    className="h-[92%] w-[72%] drop-shadow-[0_12px_20px_rgba(0,0,0,0.85)] transition-transform duration-200"
                  />
                </div>
              </>
            )}

            {aiPortraitUrl && (
              <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1 rounded-md border border-white/15 bg-black/75 p-0.5">
                <button
                  type="button"
                  aria-pressed={previewView === 'composite'}
                  onClick={() => setPreviewView('composite')}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    previewView === 'composite' ? 'bg-white text-[#0d0e11]' : 'text-[#d4d4d8]'
                  }`}
                >
                  2D Hero
                </button>
                <button
                  type="button"
                  aria-pressed={previewView === 'ai'}
                  onClick={() => setPreviewView('ai')}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    previewView === 'ai' ? 'bg-white text-[#0d0e11]' : 'text-[#d4d4d8]'
                  }`}
                >
                  AI Render
                </button>
              </div>
            )}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent px-4 pb-3 pt-8">
              <p className="font-display text-sm font-bold text-white">{protagonist || 'Kai'}</p>
              <p className="text-[11px] text-[#d4d4d8]">
                {previewAura ? 'Power Aura On' : 'Consistent Cast & Outfit'}
              </p>
            </div>
            {portraitLoading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0d0e11]/85 px-4 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-[#f4f4f5]" strokeWidth={1.5} />
                <span className="text-xs font-medium text-[#e4e4e7]">
                  {queueStatus.message || 'Drawing hero...'}
                </span>
              </div>
            )}
          </div>

          {portraitNotice && (
            <div className="flex items-start justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-950/30 px-3 py-2 text-[11px] text-amber-200">
              <span className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.5} />
                {portraitNotice}
              </span>
              <button
                type="button"
                disabled={portraitLoading}
                onClick={() => void handleDrawHeroPreview()}
                className="shrink-0 rounded border border-amber-400/40 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/20"
              >
                Retry
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={previewAura}
              onClick={() => {
                setPreviewView('composite');
                setPreviewAura((v) => !v);
              }}
              className={`studio-btn flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap ${
                previewAura
                  ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                  : 'border-[#2a2b31] bg-[#0f1014] text-[#d4d4d8] hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" strokeWidth={1.5} />
              Power Aura
            </button>
            <button
              type="button"
              onClick={handleRandomizeHero}
              className="studio-btn flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2a2b31] bg-[#0f1014] px-3 py-2 text-xs font-semibold text-[#f4f4f5] whitespace-nowrap hover:border-[#4b4d56]"
            >
              <Dices className="h-3.5 w-3.5 text-[#d4d4d8]" strokeWidth={1.5} />
              Randomize
            </button>
            <button
              type="button"
              disabled={portraitLoading}
              onClick={() => void handleDrawHeroPreview()}
              aria-label="Render AI hero portrait preview"
              title="Render AI hero portrait preview"
              className="studio-btn flex h-9 items-center gap-1.5 rounded-lg border border-[#2a2b31] bg-[#0f1014] px-3 text-xs font-medium text-[#d4d4d8] whitespace-nowrap hover:border-[#4b4d56] hover:text-white disabled:opacity-50"
            >
              <RefreshCw strokeWidth={1.5} className={`h-3.5 w-3.5 ${portraitLoading ? 'animate-spin' : ''}`} />
              <span>Preview AI</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <select
              value={avatarConfig.hairStyle}
              aria-label="Hero hairstyle"
              title="Hero hairstyle"
              onChange={(e) => {
                const nextCfg = { ...avatarConfig, hairStyle: e.target.value as HairStyle };
                onAvatarChange(nextCfg);
                onStoryPatch({ characterAnchor: buildCharacterAnchor(nextCfg, protagonist) });
              }}
              className="h-9 w-full rounded-lg border border-[#2a2b31] bg-[#0d0e11] px-2.5 text-xs text-[#f4f4f5]"
            >
              <option value="shaggy">Shaggy Hair</option>
              <option value="spiky">Spiky Hero</option>
              <option value="swept">Long Windswept</option>
              <option value="curtains">Curtain Bangs</option>
              <option value="ponytail">High Ponytail</option>
              <option value="twinbangs">Twin Side Bangs</option>
            </select>

            <select
              value={avatarConfig.outfitStyle}
              aria-label="Hero outfit"
              title="Hero outfit"
              onChange={(e) => {
                const nextCfg = { ...avatarConfig, outfitStyle: e.target.value as OutfitStyle };
                onAvatarChange(nextCfg);
                onStoryPatch({ characterAnchor: buildCharacterAnchor(nextCfg, protagonist) });
              }}
              className="h-9 w-full rounded-lg border border-[#2a2b31] bg-[#0d0e11] px-2.5 text-xs text-[#f4f4f5]"
            >
              <option value="hoodie">High-Collar Hoodie</option>
              <option value="jacket">Street Jacket</option>
              <option value="coat">Long Trench Coat</option>
              <option value="blazer">School Blazer</option>
              <option value="turtleneck">Black Turtleneck</option>
            </select>

            <select
              value={avatarConfig.accessory}
              aria-label="Hero accessory"
              title="Hero signature accessory"
              onChange={(e) => {
                const nextCfg = { ...avatarConfig, accessory: e.target.value as AccessoryStyle };
                onAvatarChange(nextCfg);
                onStoryPatch({ characterAnchor: buildCharacterAnchor(nextCfg, protagonist) });
              }}
              className="h-9 w-full rounded-lg border border-[#2a2b31] bg-[#0d0e11] px-2.5 text-xs text-[#f4f4f5] sm:col-span-2"
            >
              <option value="scarf">Crimson Scarf</option>
              <option value="headphones">Over-Ear Headphones</option>
              <option value="glasses">Dark-Framed Glasses</option>
              <option value="bandage">Cheek Bandage</option>
              <option value="none">No Signature Prop</option>
            </select>
          </div>
        </section>
      </div>

      {/* LIVE PROGRESS STAGES + RETRY / OFFLINE FALLBACK BANNER */}
      <section className="space-y-5 rounded-xl border border-[#26272c] bg-[#141519] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222328] pb-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#f4f4f5]">
              Production Progress · {highLevelStage}
            </h2>
            <p className="mt-0.5 text-xs text-[#9ca3af]">
              Write Script → Direct Scenes → Build Timeline → Export MP4
            </p>
          </div>
          <span
            title={ANIME_STYLE_SUFFIX}
            className="max-w-full rounded-md border border-[#26272c] bg-[#0d0e11] px-2.5 py-1 font-mono text-[11px] leading-snug text-[#9ca3af]"
          >
            {visualRenderMode === 'vector-puppet' ? 'Vector Puppet Engine · 60fps' : '2D Cutout Engine · 60fps'}
          </span>
        </div>

        {(building || finished || overallPct > 0) && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#f4f4f5]">
                {currentItemLabel || highLevelStage}
              </span>
              <span className="font-mono tabular-nums text-[#9ca3af]">
                {overallPct}%
                {building && etaSeconds !== null && etaSeconds > 0
                  ? ` · ETA ~${etaSeconds}s`
                  : ''}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#222328]">
              <div
                className="h-full rounded-full bg-[#f4f4f5] transition-all duration-200"
                style={{ width: `${Math.max(2, overallPct)}%` }}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {steps.map((step, idx) => (
            <div
              key={step.label}
              className={`studio-card-rise flex items-start gap-3 rounded-lg border px-3.5 py-3 transition-colors ${
                step.status === 'done'
                  ? 'border-emerald-500/35 bg-emerald-950/20'
                  : step.status === 'running'
                  ? 'border-white/40 bg-white/[0.06]'
                  : step.status === 'error'
                  ? 'border-rose-500/45 bg-rose-950/25'
                  : 'border-[#222328] bg-[#0f1014]'
              }`}
              style={{ animationDelay: `${idx * 40}ms` }}
            >
              <div className="mt-0.5 shrink-0">
                {step.status === 'done' ? (
                  <CheckCircle2 className="studio-pop h-4 w-4 text-emerald-400" strokeWidth={1.5} />
                ) : step.status === 'running' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-white" strokeWidth={1.5} />
                ) : step.status === 'error' ? (
                  <AlertTriangle className="h-4 w-4 text-rose-400" strokeWidth={1.5} />
                ) : (
                  <Circle className="h-4 w-4 text-[#52525b]" strokeWidth={1.5} />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#f4f4f5]">
                  {idx + 1}. {step.label}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[#9ca3af]">{step.detail}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Plain-English API Error + Free Model Fallback, Provider Dashboard, Retry & Offline Mode */}
        {errorMsg && (() => {
          const friendly = describeApiError(errorMsg, activeTextProvider, activeTextModelId);
          return (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.14] bg-[#0B0B0D] px-4 py-3 text-xs text-[#F5F5F7]">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.5} />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#F5F5F7]">
                    {friendly.isPaidOrBilling ? 'Paid / No Access' : 'Generation Error'}
                  </p>
                  <p className="text-[11px] text-[#86868B]">{friendly.reason}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={building}
                  onClick={() => {
                    if (onSwitchToFreeModel) {
                      onSwitchToFreeModel(friendly.freeFallbackProvider, friendly.freeFallbackModel);
                    } else if (onSettingsChange) {
                      onSettingsChange(
                        friendly.freeFallbackProvider === 'gemini'
                          ? { ...settings, geminiTextModel: friendly.freeFallbackModel }
                          : { ...settings, openrouterTextModel: friendly.freeFallbackModel }
                      );
                    }
                    onToast?.({
                      title: 'Switched to Free Model',
                      detail: friendly.freeFallbackModel,
                      variant: 'success',
                    });
                    setErrorMsg(null);
                  }}
                  className="studio-btn inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-3 py-1.5 text-[11px] font-medium text-white whitespace-nowrap hover:bg-[#0077ED]"
                >
                  {friendly.freeButtonLabel}
                </button>
                <a
                  href={friendly.dashboardUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="studio-btn inline-flex items-center gap-1 rounded-full border border-white/[0.14] bg-[#111114] px-3 py-1.5 text-[11px] font-medium text-[#F5F5F7] whitespace-nowrap hover:border-white/[0.28]"
                >
                  {friendly.dashboardLabel}
                  <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                </a>
                <button
                  type="button"
                  disabled={building}
                  onClick={() => void handleBuildEntireVideo(Boolean(resumeCheckpoint))}
                  className="studio-btn flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#111114] px-3 py-1.5 text-[11px] font-medium text-[#F5F5F7] whitespace-nowrap hover:border-white/[0.28]"
                >
                  <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
                  Retry
                </button>
                <button
                  type="button"
                  disabled={building}
                  onClick={() => {
                    onSwitchCreatorMode?.(true);
                    void handleBuildEntireVideo(Boolean(resumeCheckpoint), false, true);
                  }}
                  className="studio-btn flex items-center gap-1.5 rounded-full bg-[#F5F5F7] px-3.5 py-1.5 text-[11px] font-semibold text-[#000000] whitespace-nowrap hover:bg-white"
                >
                  <Clapperboard className="h-3 w-3" strokeWidth={1.5} />
                  Finish in Offline Mode
                </button>
              </div>
            </div>
          );
        })()}

        {(building || hasAnyPoseThumbs) && (
          <div className="space-y-2 border-t border-[#222328] pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#f4f4f5]">
                Hero Pose Pack (6 Locked Poses)
              </span>
              <span className="font-mono text-[11px] text-[#9ca3af] tabular-nums">
                {poseThumbEntries.filter((p) => Boolean(p.url)).length}/6 ready
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
              {poseThumbEntries.map((pose) => (
                <div
                  key={pose.key}
                  className="overflow-hidden rounded-lg border border-[#26272c] bg-[#0f1014]"
                >
                  <div className="relative aspect-square w-full bg-[#18191e]">
                    {pose.url ? (
                      <StudioImage
                        src={pose.url}
                        alt={`${protagonist} — ${pose.label}`}
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[10px] text-[#71717a]">
                        Pending
                      </div>
                    )}
                  </div>
                  <p className="truncate border-t border-[#222328] px-2 py-1 text-center text-[10px] font-medium text-[#d4d4d8]">
                    {pose.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {locationThumbs.length > 0 && (
          <div className="space-y-2 border-t border-[#222328] pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#f4f4f5]">
                Unique Scene Backgrounds (Deduplicated)
              </span>
              <span className="font-mono text-[11px] text-[#9ca3af] tabular-nums">
                {locationThumbs.length} locations cached
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-6">
              {locationThumbs.map((loc) => (
                <div
                  key={loc.id}
                  className="overflow-hidden rounded-lg border border-[#26272c] bg-[#0f1014]"
                >
                  <div className="aspect-video w-full bg-[#18191e]">
                    <StudioImage
                      src={loc.url}
                      alt={loc.name}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <p className="truncate border-t border-[#222328] px-2 py-1 text-[10px] font-medium capitalize text-[#d4d4d8]">
                    {loc.name}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {(voiceModeResult === 'device-fallback' || (finished && !settings.openaiKey.trim())) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#26272c] bg-[#0f1014] px-3.5 py-2.5 text-xs">
            <span className="text-[#d4d4d8]">
              Timeline uses free live device voiceover. Attach an MP3 or record per-scene audio to bake voiceover directly into exported MP4.
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => mp3InputRef.current?.click()}
                className="studio-btn flex items-center gap-1.5 rounded-md border border-[#2e2f36] bg-[#1b1c21] px-2.5 py-1.5 text-[11px] font-semibold text-[#f4f4f5] whitespace-nowrap hover:border-[#4b4d56]"
              >
                <Upload className="h-3 w-3 text-[#d4d4d8]" strokeWidth={1.5} />
                Upload Narration MP3
              </button>
            </div>
          </div>
        )}

        {finished && (
          <div className="studio-view-enter space-y-4 border-t border-[#222328] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-emerald-300">
                  Your {durationMin}-minute animated video &amp; thumbnail are ready.
                </p>
                <p className="text-xs text-[#9ca3af]">
                  Edit any beat, pose, framing angle, or caption on Timeline, then download MP4 + .srt.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenTimeline}
                  className="studio-btn flex items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-4 py-2 text-xs font-bold text-[#0d0e11] whitespace-nowrap hover:bg-white"
                >
                  <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
                  Open Timeline &amp; Play
                </button>
                <button
                  type="button"
                  onClick={onOpenExport}
                  className="studio-btn flex items-center gap-1.5 rounded-lg border border-[#2e2f36] bg-[#1b1c21] px-3.5 py-2 text-xs font-semibold text-[#f4f4f5] whitespace-nowrap hover:border-[#4b4d56]"
                >
                  <Film className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Export MP4 / .srt
                </button>
              </div>
            </div>

            {thumbUrl && (
              <div className="grid grid-cols-1 items-center gap-4 border-t border-[#1d212b] pt-4 md:grid-cols-12">
                <div className="overflow-hidden rounded-lg border border-[#384050] bg-zinc-900 md:col-span-5">
                  <img
                    src={thumbUrl}
                    alt="Auto-generated YouTube thumbnail preview"
                    className="aspect-video w-full object-cover"
                  />
                </div>
                <div className="space-y-2.5 md:col-span-7">
                  <p className="text-xs font-semibold text-[#f1f3f5]">
                    Auto-Generated YouTube Thumbnail (1280×720)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={thumbHook}
                      onChange={(e) => setThumbHook(e.target.value)}
                      placeholder="THUMBNAIL HOOK"
                      className="h-9 min-w-[160px] flex-1 rounded-lg border border-[#2c313d] bg-[#0b0d12] px-3 text-xs font-bold uppercase text-[#f1f3f5]"
                    />
                    <select
                      value={thumbStyle}
                      onChange={(e) => setThumbStyle(e.target.value as ThumbnailStyleId)}
                      aria-label="Thumbnail color theme"
                      className="h-9 rounded-lg border border-[#2c313d] bg-[#0b0d12] px-2.5 text-xs text-[#f1f3f5]"
                    >
                      <option value="gold">Studio Gold</option>
                      <option value="crimson">Crimson Threat</option>
                      <option value="ice">Ice Electric</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={thumbRendering || !builtProjectRef}
                      onClick={async () => {
                        if (!builtProjectRef) return;
                        setThumbRendering(true);
                        try {
                          const next = await renderYouTubeThumbnailDataUrl(
                            builtProjectRef,
                            thumbHook,
                            thumbStyle,
                            avatarConfig
                          );
                          setThumbUrl(next);
                        } finally {
                          setThumbRendering(false);
                        }
                      }}
                      className="studio-btn flex items-center gap-1.5 rounded-lg border border-[#3a4254] bg-[#181c26] px-3 py-1.5 text-[11px] font-semibold text-[#f1f3f5] whitespace-nowrap hover:border-white disabled:opacity-50"
                    >
                      {thumbRendering ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                      Refresh Thumbnail
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const a = document.createElement('a');
                        a.href = thumbUrl;
                        a.download = `thumbnail-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}.png`;
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                      }}
                      className="studio-btn flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-slate-950 whitespace-nowrap hover:bg-slate-200"
                    >
                      <Download className="h-3 w-3" />
                      Download Thumbnail PNG
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
