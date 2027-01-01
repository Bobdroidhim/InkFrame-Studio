import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Dices,
  Download,
  Film,
  KeyRound,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Upload,
  Video,
  Wand2,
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
import {
  ThumbnailStyleId,
  buildAutoThumbnailHook,
  renderYouTubeThumbnailDataUrl,
} from '../lib/thumbnailGenerator';
import { applyIFNationDirectorPreset } from '../lib/autoDirector';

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
  onOpenApiKeys?: () => void;
  onSwitchCreatorMode?: (freeOffline: boolean) => void;
  onToast?: (toast: { title: string; detail?: string; variant?: ToastVariant }) => void;
}

type BuildStepStatus = 'idle' | 'running' | 'done' | 'error';

interface BuildStepCard {
  label: string;
  detail: string;
  status: BuildStepStatus;
}

const COMPLETE_AI_PROMPTS = [
  'A lone courier named Kai discovers he can freeze raindrops in midair during a city-wide blackout and uncovers an orbital conspiracy hunting anyone with anomalous bloodlines.',
  'An ordinary transfer student hears encrypted countdown whispers inside fluorescent hallways until a broken mirror wakes an ancient shrine spirit inside her shadow.',
  'In a neon rain megacity, every memory can be auctioned. You wake up inside an obsidian cathedral holding a ledger with zero days left before sunrise wipes the planet.',
  'What if humanity trapped a fallen star inside a bunker—and at 18 you realize the heartbeat shaking the concrete belongs to you?',
];

function createInitialSteps(visualMode: VisualRenderMode = 'anime-cutout'): BuildStepCard[] {
  if (visualMode === 'vector-puppet') {
    return [
      {
        label: 'Step A · Story Bible',
        detail: 'Outline, Hero Cast & Chapter Acts',
        status: 'idle',
      },
      {
        label: 'Step B · Vector Rooms',
        detail: 'Clean flat-vector sanitized SVGs',
        status: 'idle',
      },
      {
        label: 'Step C · Batched Scenes',
        detail: '8–10 scenes/call, saved every batch',
        status: 'idle',
      },
      {
        label: 'Step D · Voiceover Sync',
        detail: '145 wpm narration & SFX cues',
        status: 'idle',
      },
      {
        label: 'Assemble Puppet Stage',
        detail: '60fps puppets, props & callouts',
        status: 'idle',
      },
    ];
  }
  return [
    {
      label: 'Script & Beat Plan',
      detail: '3–6s beats & deduplicated locations',
      status: 'idle',
    },
    {
      label: '6-Pose Character Pack',
      detail: 'Consistency-locked transparent hero sprites',
      status: 'idle',
    },
    {
      label: 'Unique Scene Backgrounds',
      detail: 'One render per unique location, cached',
      status: 'idle',
    },
    {
      label: 'Voiceover Audio',
      detail: 'OpenAI MP3s or live device voice preview',
      status: 'idle',
    },
    {
      label: 'Assemble 4-Track Timeline',
      detail: 'Populate & open ready-to-play stage',
      status: 'idle',
    },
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
  onOpenApiKeys,
  onSwitchCreatorMode,
  onToast,
}: BeginnerAutoStudioProps) {
  const buildMode = story.autoBuildMode || 'complete-ai';
  const visualRenderMode: VisualRenderMode = story.visualRenderMode || 'anime-cutout';
  const completeAiPrompt = story.completeAiPrompt ?? COMPLETE_AI_PROMPTS[0];
  const title = story.title || 'What If You Were a God, But Raised by Humans?';
  const protagonist = story.protagonistName ?? 'Kai';
  const durationMin = story.lengthMinutes || 10;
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
    createInitialSteps(story.visualRenderMode || 'anime-cutout')
  );

  useEffect(() => {
    if (!building && !finished) {
      setSteps(createInitialSteps(visualRenderMode));
    }
  }, [visualRenderMode, building, finished]);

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
  const showZeroKeyNotice = !settings.freeBrowserMode && savedKeyCount === 0;

  const costBadge = useMemo(() => {
    if (settings.freeBrowserMode) {
      return {
        label: 'Offline Free',
        tone: 'border-indigo-400/45 bg-indigo-500/12 text-indigo-200',
      };
    }
    if (savedKeyCount === 0) {
      return {
        label: 'Add API Key Needed',
        tone: 'border-red-500/45 bg-red-500/12 text-red-200',
      };
    }
    if (settings.activeTextProvider === 'gemini') {
      return {
        label: 'BYO Gemini Free Tier',
        tone: 'border-emerald-500/45 bg-emerald-500/12 text-emerald-200',
      };
    }
    if (settings.activeTextProvider === 'openrouter') {
      return {
        label: 'BYO OpenRouter :free',
        tone: 'border-emerald-500/45 bg-emerald-500/12 text-emerald-200',
      };
    }
    return {
      label: 'Uses Saved API Key',
      tone: 'border-sky-500/45 bg-sky-500/12 text-sky-200',
    };
  }, [settings.freeBrowserMode, settings.activeTextProvider, savedKeyCount]);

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
          'Pollinations rate-limit active (1 image / 45s). Wait for cooldown before retrying.';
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
    const targetProject = builtProjectRef ?? story;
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
    onToast?.({
      title: 'Narration MP3 baked for export',
      detail: `${file.name} attached to Scene 01`,
      variant: 'success',
    });
  };

  const handleBuildEntireVideo = async (resumeMode = false, exportAfterBuild = false) => {
    buildAbortRef.current?.abort();
    const controller = new AbortController();
    buildAbortRef.current = controller;

    const activeCheckpoint = resumeMode ? resumeCheckpoint : null;
    const effectiveVisualMode: VisualRenderMode =
      activeCheckpoint?.visualRenderMode || visualRenderMode;

    setBuilding(true);
    setFinished(false);
    setErrorMsg(null);
    setPortraitNotice(null);
    setOverallPct(resumeMode && activeCheckpoint ? activeCheckpoint.completedStep * 18 : 2);
    setEtaSeconds(null);
    setCurrentItemLabel(
      resumeMode && activeCheckpoint
        ? effectiveVisualMode === 'vector-puppet' && activeCheckpoint.vectorTotalBatches
          ? `Resuming Vector Batch ${(activeCheckpoint.vectorCompletedBatches ?? 0) + 1}/${activeCheckpoint.vectorTotalBatches}...`
          : `Resuming from Step ${activeCheckpoint.completedStep + 1}/5...`
        : effectiveVisualMode === 'vector-puppet'
        ? 'Starting Vector Puppet Scene Director...'
        : 'Starting automated 5-step film build...'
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
              settings,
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
              settings,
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

      const autoHook = buildAutoThumbnailHook(result.project.title);
      const ifNationPreset =
        applyIfNationAuto && effectiveVisualMode !== 'vector-puppet'
          ? applyIFNationDirectorPreset(result.project.scenes)
          : null;
      const finalProject: StoryProject = {
        ...result.project,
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
        title:
          effectiveVisualMode === 'vector-puppet'
            ? `Vector Puppet Film built (${finalProject.scenes.length} beats)`
            : `Complete AI Film built (${finalProject.scenes.length} beats)`,
        detail: exportAfterBuild
          ? 'Ready to render MP4/WebM (or Export by Chapter / Act for 15m+ films)!'
          : 'Opening 4-track Timeline ready to play or export.',
        variant: 'success',
      });
      onOpenTimeline();
      if (exportAfterBuild) {
        onOpenExport();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Auto-build failed.';
      setErrorMsg(msg);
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
      onToast?.({ title: 'Auto-build interrupted', detail: msg, variant: 'error' });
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

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <input
        ref={mp3InputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => void handleAttachGlobalMp3(e)}
      />

      {/* Saved Checkpoint Resume Banner */}
      {resumeCheckpoint && !building && resumeCheckpoint.completedStep < 5 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-100">
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-emerald-200">
              {resumeCheckpoint.visualRenderMode === 'vector-puppet' && resumeCheckpoint.vectorTotalBatches
                ? `Saved Vector Director checkpoint (${resumeCheckpoint.vectorCompletedBatches ?? 0}/${resumeCheckpoint.vectorTotalBatches} batches · ${resumeCheckpoint.vectorScenes?.length ?? 0} scenes)`
                : `Incomplete build checkpoint saved (Step ${resumeCheckpoint.completedStep}/5 complete)`}
            </p>
            <p className="truncate text-[11px] text-emerald-200/80">
              {resumeCheckpoint.prompt}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void handleBuildEntireVideo(true)}
              className="studio-btn flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-bold text-[#041d12] whitespace-nowrap hover:bg-emerald-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Resume Build
            </button>
            <button
              type="button"
              onClick={() => void handleDiscardCheckpoint()}
              className="rounded-lg border border-emerald-400/35 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-900/40"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Zero-Key Inline Prompt Inside Auto-Studio */}
      {showZeroKeyNotice && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-500/45 bg-indigo-950/40 px-4 py-3 text-xs text-indigo-100">
          <div className="flex items-start gap-2.5">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
            <div>
              <p className="font-semibold text-indigo-300">
                API Key Mode active without saved keys
              </p>
              <p className="text-[11px] text-indigo-100/85">
                Paste a free Gemini / OpenRouter API key to unlock AI beat plans &amp; art, or switch to Built-in Offline Mode in 1 click.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {onOpenApiKeys && (
              <button
                type="button"
                onClick={onOpenApiKeys}
                className="rounded-lg border border-indigo-400/50 bg-[#161922] px-3 py-1.5 text-[11px] font-semibold text-indigo-300 whitespace-nowrap hover:bg-[#1f2431]"
              >
                Add / Paste API Key
              </button>
            )}
            {onSwitchCreatorMode && (
              <button
                type="button"
                onClick={() => onSwitchCreatorMode(true)}
                className="rounded-lg bg-[#6366f1] px-3 py-1.5 text-[11px] font-bold text-white whitespace-nowrap hover:bg-[#818cf8]"
              >
                Switch to Offline Mode
              </button>
            )}
          </div>
        </div>
      )}

      {savedKeyCount === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#252a36] bg-[#12151c] px-4 py-2.5 text-xs text-[#94a3b8]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[#6366f1]" />
            <span>
              <strong className="font-semibold text-[#f1f5f9]">Free Offline Mode:</strong> No API key saved—running the upgraded 12+ beat genre-aware blueprint with matched 2D artwork. Add a free Gemini or OpenRouter key anytime for custom AI directing.
            </span>
          </div>
          {onOpenApiKeys && (
            <button
              type="button"
              onClick={onOpenApiKeys}
              className="shrink-0 text-[11px] font-semibold text-[#818cf8] hover:underline"
            >
              Add Free Key →
            </button>
          )}
        </div>
      )}

      {/* Studio Header + Cost Badge + Primary Action */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1d212b] pb-5">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold tracking-wide text-[#818cf8]">
            Complete AI Mode · Prompt → 4-Track Animated Video
          </p>
          <h1
            className="font-display text-2xl font-bold tracking-tight text-[#f1f3f5] sm:text-3xl"
            style={{ textWrap: 'balance' }}
          >
            From one prompt to a complete multi-act 4K anime film
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#8d95a6]">
            Scripts fast visual beats, locks a 6-pose transparent Hero Pack, deduplicates scene locations, and auto-assembles all 4 Timeline tracks—using your saved key or 100% Free Offline Mode.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`rounded-md border px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap ${costBadge.tone}`}
          >
            {costBadge.label}
          </span>

          {building && (
            <button
              type="button"
              onClick={handleCancelBuild}
              className="studio-btn flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-950/35 px-3.5 py-3 text-xs font-semibold text-red-200 whitespace-nowrap hover:bg-red-950/60"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={building || !canGenerate}
            onClick={() => void handleBuildEntireVideo(false, false)}
            className="studio-btn flex items-center gap-2 rounded-lg border border-indigo-400/50 bg-[#171b26] px-4 py-3 text-sm font-semibold text-indigo-100 whitespace-nowrap hover:border-indigo-400 hover:bg-[#1e2433] disabled:opacity-60"
          >
            {building ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wand2 className="h-4 w-4 text-indigo-300" />
            )}
            {building ? 'Building Video...' : 'Build & Open Timeline'}
          </button>
          <button
            type="button"
            disabled={building || !canGenerate}
            onClick={() => void handleBuildEntireVideo(false, true)}
            title="Runs all 5 steps (script, characters, backgrounds, voice, IFNation FX) and opens Export Video automatically"
            className="studio-btn flex items-center gap-2 rounded-lg bg-[#6366f1] px-5 py-3 text-sm font-bold text-white whitespace-nowrap shadow-sm hover:bg-[#818cf8] disabled:opacity-60"
          >
            {building ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {building ? 'Directing & Assembling...' : 'Build & Export Video'}
          </button>
        </div>
      </div>

      {/* Mode Selector Bar + Vector Puppet Mode (IFNation Style) Toggle + API Pace */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#222633] bg-[#101218] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#090b0f] p-1">
            <button
              type="button"
              aria-pressed={buildMode === 'complete-ai'}
              onClick={() => onStoryPatch({ autoBuildMode: 'complete-ai' })}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                buildMode === 'complete-ai'
                  ? 'bg-[#6366f1] text-white'
                  : 'text-[#8891a2] hover:text-white'
              }`}
            >
              Complete AI Mode (Prompt-to-Film)
            </button>
            <button
              type="button"
              aria-pressed={buildMode === 'quick'}
              onClick={() => onStoryPatch({ autoBuildMode: 'quick' })}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                buildMode === 'quick'
                  ? 'bg-[#232836] text-indigo-300'
                  : 'text-[#8891a2] hover:text-white'
              }`}
            >
              Quick Title Mode
            </button>
          </div>

          <div
            role="group"
            aria-label="Visual renderer mode"
            className="flex items-center gap-1 rounded-lg border border-[#262b38] bg-[#090b0f] p-1"
          >
            <button
              type="button"
              aria-pressed={visualRenderMode === 'anime-cutout'}
              onClick={() => onStoryPatch({ visualRenderMode: 'anime-cutout' })}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                visualRenderMode === 'anime-cutout'
                  ? 'bg-[#1f2433] text-[#f1f5f9]'
                  : 'text-[#8891a2] hover:text-white'
              }`}
            >
              Anime Cutout Mode
            </button>
            <button
              type="button"
              aria-pressed={visualRenderMode === 'vector-puppet'}
              onClick={() => onStoryPatch({ visualRenderMode: 'vector-puppet' })}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                visualRenderMode === 'vector-puppet'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'text-[#8891a2] hover:text-white'
              }`}
            >
              Vector Puppet Mode (IFNation Style)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#9098a9]">
          <label className="flex items-center gap-2">
            <span className="text-[11px] text-[#8d95a6]">API Pace:</span>
            <select
              value={rateLimitDelayMs}
              onChange={(e) => onStoryPatch({ rateLimitDelayMs: Number(e.target.value) })}
              aria-label="Rate-limit API delay"
              className="h-7 rounded border border-[#282e3c] bg-[#090b0f] px-2 text-[11px] font-medium text-[#e2e6ed]"
            >
              <option value={500}>500ms (Fast)</option>
              <option value={1500}>1500ms (Default)</option>
              <option value={3000}>3000ms (Safe)</option>
              <option value={6000}>6000ms (Ultra-Safe)</option>
            </select>
          </label>
          <span className="flex items-center gap-1.5 font-mono tabular-nums">
            <Clock className="h-3.5 w-3.5 text-indigo-400" />
            Target Runtime: {formatDurationLabel(durationMin * 60)}
          </span>
        </div>
      </div>

      {queueStatus.busy && queueStatus.message && (
        <div className="flex items-center gap-2.5 rounded-xl border border-indigo-400/40 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-indigo-400" />
          <span className="font-medium tabular-nums">{queueStatus.message}</span>
        </div>
      )}

      {/* Main 12-Column Split Studio Bench */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Left 7 Cols: Story Direction, Duration Engine, Quality & Polish */}
        <section className="space-y-5 rounded-xl border border-[#222633] bg-[#101218] p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d212b] pb-3">
            <h2 className="font-display text-sm font-semibold text-[#f1f3f5]">
              01. {buildMode === 'complete-ai' ? 'Master Animation Prompt' : 'Story Script & Hook'}
            </h2>
            <span className="font-mono text-[11px] text-[#8891a2]">
              {usePollinationsDefault
                ? settings.freeBrowserMode || settings.activeTextProvider === 'browser'
                  ? 'Built-in Blueprint + 60fps Engine'
                  : `${settings.activeTextProvider} script + Safe Image Fallback`
                : `${settings.activeTextProvider} / ${settings.activeImageProvider}`}
              {hasPaidVideoGenerator ? ` · ${settings.activeVideoProvider.toUpperCase()} Optional` : ' · Motion-Comic 60fps'}
            </span>
          </div>

          {buildMode === 'complete-ai' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <label className="flex flex-col gap-1.5 sm:col-span-9">
                  <span className="text-xs font-medium text-[#c5cbd6]">
                    Describe your entire animated story, world, protagonist, and climax
                  </span>
                  <textarea
                    rows={4}
                    value={completeAiPrompt}
                    title={completeAiPrompt}
                    onChange={(e) => onStoryPatch({ completeAiPrompt: e.target.value })}
                    placeholder="Describe your plot, tone, setting, hero abilities, and ending twist..."
                    className="w-full resize-y rounded-lg border border-[#2a2f3d] bg-[#090b0f] p-3.5 text-sm leading-relaxed text-[#f1f3f5] placeholder-[#525a6b]"
                  />
                </label>
                <label className="flex flex-col gap-1.5 sm:col-span-3">
                  <span className="text-xs font-medium text-[#c5cbd6]">Hero Name</span>
                  <input
                    type="text"
                    value={protagonist}
                    title={protagonist}
                    onChange={(e) => onStoryPatch({ protagonistName: e.target.value })}
                    placeholder="Kai"
                    className="h-11 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3 text-sm text-[#f1f3f5]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] text-[#7c8597]">Starters:</span>
                {COMPLETE_AI_PROMPTS.map((idea, idx) => (
                  <button
                    key={idea}
                    type="button"
                    title={idea}
                    onClick={() => onStoryPatch({ completeAiPrompt: idea })}
                    className="studio-btn rounded-md border border-[#242936] bg-[#0b0d12] px-2.5 py-1 text-[11px] text-[#b5bcc9] hover:border-indigo-400/60 hover:text-white"
                  >
                    Prompt #{idx + 1}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <label className="flex flex-col gap-1.5 sm:col-span-9">
                  <span className="text-xs font-medium text-[#c5cbd6]">Video Hook Title</span>
                  <input
                    type="text"
                    value={title}
                    title={title}
                    onChange={(e) => onStoryPatch({ title: e.target.value })}
                    placeholder="What If You Were a God, But Raised by Humans?"
                    className="h-11 w-full rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3.5 text-sm font-medium text-[#f1f3f5] placeholder-[#525a6b]"
                  />
                </label>
                <label className="flex flex-col gap-1.5 sm:col-span-3">
                  <span className="text-xs font-medium text-[#c5cbd6]">Hero Name</span>
                  <input
                    type="text"
                    value={protagonist}
                    title={protagonist}
                    onChange={(e) => onStoryPatch({ protagonistName: e.target.value })}
                    placeholder="Kai"
                    className="h-11 w-full rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3 text-sm text-[#f1f3f5]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] text-[#7c8597]">Prompts:</span>
                {STORY_IDEA_SEEDS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => onStoryPatch({ title: idea })}
                    className="studio-btn rounded-md border border-[#242936] bg-[#0b0d12] px-2.5 py-1 text-[11px] text-[#b5bcc9] hover:border-indigo-400/60 hover:text-white"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Any-Duration Picker */}
          <div className="space-y-2 border-t border-[#1d212b] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#c5cbd6]">
                Full Video Duration (Presets or Custom Minutes)
              </span>
              <label className="flex items-center gap-2 text-[11px] text-[#9098a9]">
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
                  className="h-7 w-16 rounded border border-[#2c313d] bg-[#090b0f] px-2 font-mono text-xs text-indigo-300 tabular-nums"
                />
              </label>
            </div>
            <div className="grid grid-cols-4 gap-1.5 rounded-lg bg-[#090b0f] p-1 sm:grid-cols-7">
              {DURATION_PRESETS.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  aria-pressed={durationMin === preset.minutes}
                  onClick={() => onStoryPatch({ lengthMinutes: preset.minutes })}
                  className={`rounded-md py-2 text-xs font-semibold whitespace-nowrap tabular-nums transition-colors ${
                    durationMin === preset.minutes
                      ? 'bg-[#232836] text-indigo-300'
                      : 'text-[#8891a2] hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Quality Tier, Voice & Score */}
          <div className="grid grid-cols-1 gap-3.5 border-t border-[#1d212b] pt-5 md:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[#c5cbd6]">Master Resolution</span>
              <select
                value={preferredQuality}
                onChange={(e) =>
                  onStoryPatch({ preferredQuality: e.target.value as AssetResolutionTier })
                }
                className="h-10 w-full rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3 text-xs font-medium text-[#f1f3f5]"
              >
                <option value="4k">4K UHD 3840×2160</option>
                <option value="1080p">1080p HD 1920×1080</option>
                <option value="720p">720p HD 1280×720</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[#c5cbd6]">Narrator Voice</span>
              <select
                value={narratorId}
                onChange={(e) =>
                  onStoryPatch({ narratorPreset: e.target.value as NarratorPresetId })
                }
                className="h-10 w-full rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3 text-xs font-medium text-[#f1f3f5]"
              >
                {NARRATOR_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5 md:col-span-2">
              <span className="text-xs font-medium text-[#c5cbd6]">Soundtrack Mood</span>
              <select
                value={bgmMood}
                onChange={(e) =>
                  onStoryPatch({ bgmMood: e.target.value as MusicTrackMoodId })
                }
                aria-label="Soundtrack mood"
                className="h-10 w-full rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3 text-xs font-medium text-[#f1f3f5]"
              >
                <option value="dark-piano">Dark Piano Suspense</option>
                <option value="epic-synth">Epic Orchestral Synth</option>
                <option value="lofi-mystery">Mystery Lo-Fi Beat</option>
              </select>
            </label>
          </div>

          {/* Visual Art Direction */}
          <div className="space-y-2.5 border-t border-[#1d212b] pt-5">
            <span className="text-xs font-medium text-[#c5cbd6]">Art Style Preset</span>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {HAND_DRAWN_STYLES.map((style) => {
                const active = styleId === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    aria-pressed={active}
                    title={`${style.name} — ${style.tagline}`}
                    onClick={() => {
                      onStoryPatch({ styleId: style.id });
                      onAvatarChange({ ...avatarConfig, styleId: style.id });
                    }}
                    className={`studio-card flex flex-col gap-2 rounded-lg border p-3 text-left ${
                      active
                        ? 'border-indigo-400 bg-indigo-500/10'
                        : 'border-[#232836] bg-[#0b0d12] hover:border-[#3c4354]'
                    }`}
                  >
                    <div className="flex h-4 w-full overflow-hidden rounded-sm border border-black/40">
                      {style.palettePreview.map((hex) => (
                        <div key={hex} className="h-full flex-1" style={{ backgroundColor: hex }} />
                      ))}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#f1f3f5]">{style.name}</p>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#8d95a6]">
                        {style.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Motion-Comic & Polish Options (Balanced 1-column stack for 5 items) */}
          <div className="space-y-3 border-t border-[#1d212b] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#c5cbd6]">Pro Motion-Comic &amp; Video Polish</span>
              <button
                type="button"
                onClick={() => {
                  onStoryPatch({
                    autoBgmEnabled: true,
                    bgmMood: 'dark-piano',
                    autoSpeedLines: true,
                    autoChapterCards: true,
                    autoOutroCard: true,
                    paperGrainInkContrast: true,
                    colorGrade: 'cyber-noir',
                    subtitleStyle: 'youtube',
                    cinematicBars: false,
                  });
                  onToast?.({
                    title: 'Complete IFNation Mode enabled',
                    detail: 'WHAT IF cold-open, split-panel twists, energy arcs, dark piano BGM, Cyber Noir grade & bold captions ready.',
                    variant: 'success',
                  });
                }}
                className="studio-btn flex items-center gap-1 rounded-md border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-500/25"
              >
                <Sparkles className="h-3 w-3" />
                Enable Complete IFNation Mode
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2">
              <label
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  applyIfNationAuto
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-[#232836] bg-[#0b0d12] text-[#8d95a6]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={applyIfNationAuto}
                  onChange={(e) => setApplyIfNationAuto(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Auto-apply Complete IFNation FX on every build</span>
              </label>
              {[
                {
                  label: 'Auto-Ducked Score + Tension Risers & Heartbeat',
                  checked: autoBgmEnabled,
                  onChange: (checked: boolean) => onStoryPatch({ autoBgmEnabled: checked }),
                },
                {
                  label: 'Crash Zooms, Speed Lines & Manga Split-Panel Twists',
                  checked: autoSpeedLines,
                  onChange: (checked: boolean) => onStoryPatch({ autoSpeedLines: checked }),
                },
                {
                  label: '2.35:1 Cinematic Letterbox Bars',
                  checked: cinematicBars,
                  onChange: (checked: boolean) => onStoryPatch({ cinematicBars: checked }),
                },
                {
                  label: 'WHAT IF... Cold-Open & Chapter Title Cards',
                  checked: autoChapterCards,
                  onChange: (checked: boolean) => onStoryPatch({ autoChapterCards: checked }),
                },
                {
                  label: 'Auto "To Be Continued + Subscribe" Outro',
                  checked: autoOutroCard,
                  onChange: (checked: boolean) => onStoryPatch({ autoOutroCard: checked }),
                },
              ].map((item) => (
                <label
                  key={item.label}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    item.checked
                      ? 'border-indigo-400/40 bg-indigo-500/10 text-indigo-200'
                      : 'border-[#232836] bg-[#0b0d12] text-[#8d95a6]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.onChange(e.target.checked)}
                    className="accent-[#6366f1]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            {/* Every-Step IFNation Workflow Checklist */}
            <div className="rounded-lg border border-[#232836] bg-[#0b0d12] p-3">
              <p className="text-[11px] font-semibold text-[#e2e6ed]">Every Step: Complete IFNation Video</p>
              <ol className="mt-2 space-y-1.5 text-[11px] text-[#94a3b8]">
                <li className="flex items-start gap-2">
                  <span className="font-mono text-indigo-300">1.</span>
                  <span>
                    <strong className="text-[#e2e6ed]">Free API Key:</strong> Add Gemini or OpenRouter in{' '}
                    <button
                      type="button"
                      onClick={onOpenApiKeys}
                      className="font-semibold text-indigo-300 underline decoration-indigo-400/50 underline-offset-2 hover:text-indigo-200"
                    >
                      My API Keys
                    </button>{' '}
                    for sharper scripts &amp; custom characters.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-indigo-300">2.</span>
                  <span><strong className="text-[#e2e6ed]">Build Video:</strong> Enter your &ldquo;What If&rdquo; hook, pick length, and hit Build Story Video.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-indigo-300">3.</span>
                  <span><strong className="text-[#e2e6ed]">Every Character &amp; Scene (AI):</strong> Open <strong>Photo &amp; Video</strong> to generate every custom person, outfit, pose, and background with your API keys (free Gemini/OpenRouter for images; optional Veo/Fal/Runway/Luma for AI video clips).</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-indigo-300">4.</span>
                  <span><strong className="text-[#e2e6ed]">Polish &amp; Voice:</strong> Use free browser TTS, optional OpenAI AI voice, or record your own voice in the Stage mic, then click <strong>IFNation FX</strong> on the Timeline.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-indigo-300">5.</span>
                  <span><strong className="text-[#e2e6ed]">Export &amp; Upload:</strong> Export MP4 (use 10-scene chapters for 20m–1h videos) + Subtitles (.srt) + auto-rendered Thumbnail &amp; YouTube Kit.</span>
                </li>
              </ol>
            </div>

            {hasPaidVideoGenerator && (
              <p className="flex items-center gap-1.5 text-[11px] text-[#9098a9]">
                <Video className="h-3.5 w-3.5 text-indigo-400" />
                Paid AI Video Engine ({settings.activeVideoProvider.toUpperCase()}) stays manual per-clip in Properties so Auto-Build incurs zero extra video charges.
              </p>
            )}
          </div>
        </section>

        {/* Right 5 Cols: Interactive 3D-Tilt Hero Anchor Preview */}
        <section className="space-y-4 rounded-xl border border-[#222633] bg-[#101218] p-6 xl:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d212b] pb-3">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-[#f1f3f5]">
              <Lock className="h-3.5 w-3.5 text-indigo-400" />
              02. Locked Hero Design
            </span>
            <label className="flex items-center gap-1.5 text-[11px] text-[#8891a2]">
              <span>Seed #</span>
              <input
                type="number"
                min={1}
                value={currentSeed}
                onChange={(e) =>
                  onStoryPatch({ consistentSeed: Math.max(1, Number(e.target.value) || 100000) })
                }
                aria-label="Story Seed Lock"
                className="h-6 w-20 rounded border border-[#282e3c] bg-[#090b0f] px-1.5 font-mono text-[11px] tabular-nums text-indigo-300"
              />
            </label>
          </div>

          <div
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = (e.clientX - rect.left) / rect.width - 0.5;
              const ny = (e.clientY - rect.top) / rect.height - 0.5;
              setTilt({ rx: -ny * 9, ry: nx * 11 });
            }}
            onPointerLeave={() => setTilt({ rx: 0, ry: 0 })}
            className={`relative aspect-square w-full overflow-hidden rounded-xl border transition-shadow duration-300 ${
              previewAura
                ? 'border-indigo-400 shadow-[0_0_32px_rgba(245,158,11,0.38)]'
                : 'border-[#2b3140]'
            } bg-zinc-900`}
            style={{
              transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              transition:
                tilt.rx === 0 && tilt.ry === 0
                  ? 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 250ms ease'
                  : 'none',
            }}
          >
            {previewView === 'ai' && aiPortraitUrl ? (
              <StudioImage
                src={aiPortraitUrl}
                alt="AI-rendered 2D anime protagonist portrait preview"
                crossOrigin="anonymous"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
              />
            ) : (
              <>
                <StudioImage
                  src={portraitUrl}
                  alt="Night rooftop stage backdrop"
                  crossOrigin="anonymous"
                  referrerPolicy="no-referrer"
                  className={`h-full w-full object-cover transition-all duration-300 ${
                    previewAura ? 'brightness-75 contrast-125' : 'brightness-90'
                  }`}
                />
                {previewAura && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_52%,rgba(250,204,21,0.34),rgba(245,158,11,0.12)_48%,transparent_75%)]"
                  />
                )}
                <div className="pointer-events-none absolute inset-0 flex items-end justify-center pt-5">
                  <AnimeHeroSprite
                    avatarConfig={avatarConfig}
                    godModeAura={previewAura}
                    className="h-[88%] w-[88%] drop-shadow-[0_12px_24px_rgba(0,0,0,0.85)] transition-transform duration-300"
                  />
                </div>
              </>
            )}

            {aiPortraitUrl && (
              <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1 rounded-md border border-white/15 bg-black/75 p-0.5 backdrop-blur-xs">
                <button
                  type="button"
                  aria-pressed={previewView === 'composite'}
                  onClick={() => setPreviewView('composite')}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    previewView === 'composite' ? 'bg-[#6366f1] text-white' : 'text-[#cbd5e1]'
                  }`}
                >
                  2D Hero
                </button>
                <button
                  type="button"
                  aria-pressed={previewView === 'ai'}
                  onClick={() => setPreviewView('ai')}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    previewView === 'ai' ? 'bg-[#6366f1] text-white' : 'text-[#cbd5e1]'
                  }`}
                >
                  AI Render
                </button>
              </div>
            )}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent px-4 pb-3.5 pt-10">
              <p className="font-display text-sm font-bold text-white">{protagonist || 'Kai'}</p>
              <p className="text-[11px] text-[#cbd5e1]">
                {buildMode === 'complete-ai'
                  ? `Synced across Auto-Studio, Character & Script · ${
                      previewAura ? 'God-Mode Aura On' : 'Story Mode'
                    }`
                  : `Consistent across every frame · ${previewAura ? 'God-Mode Aura' : 'Story Mode'}`}
              </p>
            </div>
            {portraitLoading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0b0d12]/80 px-4 text-center backdrop-blur-xs">
                <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
                <span className="text-xs font-medium text-[#e2e6ed]">
                  {queueStatus.message || 'Drawing hero...'}
                </span>
              </div>
            )}
          </div>

          {portraitNotice && (
            <div className="flex items-start justify-between gap-2 rounded-lg border border-indigo-500/35 bg-indigo-950/35 px-3 py-2 text-[11px] text-indigo-200">
              <span className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" />
                {portraitNotice}
              </span>
              <button
                type="button"
                disabled={portraitLoading}
                onClick={() => void handleDrawHeroPreview()}
                className="shrink-0 rounded border border-indigo-400/40 px-2 py-0.5 text-[10px] font-semibold text-indigo-200 hover:bg-indigo-500/20"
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
                  ? 'border-indigo-400 bg-indigo-500/20 text-indigo-200'
                  : 'border-[#2a2f3d] bg-[#090b0f] text-[#b5bcc9] hover:text-white'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              God-Mode Aura
            </button>
            <button
              type="button"
              onClick={handleRandomizeHero}
              className="studio-btn flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3 py-2 text-xs font-semibold text-[#f1f3f5] whitespace-nowrap hover:border-indigo-400"
            >
              <Dices className="h-3.5 w-3.5 text-indigo-400" />
              Randomize Hero
            </button>
            <button
              type="button"
              disabled={portraitLoading}
              onClick={() => void handleDrawHeroPreview()}
              aria-label="Render AI hero portrait preview"
              title="Render AI hero portrait preview"
              className="studio-btn flex h-9 items-center gap-1.5 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3 text-xs font-medium text-[#d4dae4] whitespace-nowrap hover:border-indigo-400 hover:text-indigo-300 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${portraitLoading ? 'animate-spin' : ''}`} />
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
              className="h-9 w-full rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-2.5 text-xs text-[#f1f3f5]"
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
              className="h-9 w-full rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-2.5 text-xs text-[#f1f3f5]"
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
              className="h-9 w-full rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-2.5 text-xs text-[#f1f3f5] sm:col-span-2"
            >
              <option value="scarf">Crimson Scarf</option>
              <option value="headphones">Over-Ear Headphones</option>
              <option value="glasses">Dark-Framed Glasses</option>
              <option value="bandage">Cheek Bandage</option>
              <option value="none">No Signature Prop</option>
            </select>
          </div>

          <label className="flex flex-col gap-1.5 border-t border-[#1d212b] pt-3">
            <span className="text-[11px] text-[#8d95a6]">Locked Character Anchor Prompt</span>
            <textarea
              rows={2}
              value={effectiveAnchor}
              title={effectiveAnchor}
              onChange={(e) => onStoryPatch({ characterAnchor: e.target.value })}
              className="w-full resize-y rounded-lg border border-[#242936] bg-[#090b0f] p-2.5 font-mono text-[11px] leading-relaxed text-[#d4dae4]"
            />
          </label>
        </section>
      </div>

      {/* 5-Step Automated Production Pipeline Dock */}
      <section className="space-y-5 rounded-xl border border-[#222633] bg-[#101218] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1d212b] pb-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#f1f3f5]">
              03. Automated 5-Step Film Pipeline
            </h2>
            <p className="mt-0.5 text-xs text-[#8d95a6]">
              Beat-plan JSON, locked 6-pose Character Pack, deduplicated location backgrounds, cached audio, and instant 4-track Timeline assembly.
            </p>
          </div>
          <span
            title={ANIME_STYLE_SUFFIX}
            className="max-w-full rounded-md border border-[#242936] bg-[#090b0f] px-2.5 py-1 font-mono text-[11px] leading-snug text-[#9ea7b8]"
          >
            2D Dark Manhwa Key Visual · Crisp Ink Lineart &amp; Rim Light
          </span>
        </div>

        {/* Live Overall Progress Bar + Item + ETA */}
        {(building || finished || overallPct > 0) && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-indigo-300">
                {currentItemLabel || 'Ready'}
              </span>
              <span className="font-mono tabular-nums text-[#9098a9]">
                {overallPct}%
                {building && etaSeconds !== null && etaSeconds > 0
                  ? ` · ETA ~${etaSeconds}s`
                  : ''}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#1a1e28]">
              <div
                className={`h-full rounded-full bg-gradient-to-r from-[#6366f1] to-[#818cf8] transition-all duration-300 ${
                  building ? 'studio-shimmer' : ''
                }`}
                style={{ width: `${Math.max(2, overallPct)}%` }}
              />
            </div>
          </div>
        )}

        {/* 5 Sequential Step Progress Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {steps.map((step, idx) => (
            <div
              key={step.label}
              className={`studio-card-rise flex items-start gap-3 rounded-lg border px-3.5 py-3 transition-colors ${
                step.status === 'done'
                  ? 'border-emerald-500/35 bg-emerald-500/10'
                  : step.status === 'running'
                  ? 'border-indigo-400/55 bg-indigo-500/10'
                  : step.status === 'error'
                  ? 'border-red-500/45 bg-red-500/10'
                  : 'border-[#202430] bg-[#0b0d12]'
              }`}
              style={{ animationDelay: `${idx * 40}ms` }}
            >
              <div className="mt-0.5 shrink-0">
                {step.status === 'done' ? (
                  <CheckCircle2 className="studio-pop h-4 w-4 text-emerald-400" />
                ) : step.status === 'running' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                ) : step.status === 'error' ? (
                  <AlertTriangle className="h-4 w-4 text-red-400" />
                ) : (
                  <Circle className="h-4 w-4 text-[#4a5263]" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#f1f3f5]">
                  {idx + 1}. {step.label}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[#8d95a6]">{step.detail}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Live Step 2 Pose Pack Thumbnail Grid (6 Poses) */}
        {(building || hasAnyPoseThumbs) && (
          <div className="space-y-2 border-t border-[#1d212b] pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#f1f3f5]">
                Hero Pose Pack (6 Locked Poses)
              </span>
              <span className="font-mono text-[11px] text-[#8d95a6] tabular-nums">
                {poseThumbEntries.filter((p) => Boolean(p.url)).length}/6 ready
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
              {poseThumbEntries.map((pose) => (
                <div
                  key={pose.key}
                  className="overflow-hidden rounded-lg border border-[#252a37] bg-[#0b0d12]"
                >
                  <div className="relative aspect-square w-full bg-[#131722]">
                    {pose.url ? (
                      <StudioImage
                        src={pose.url}
                        alt={`${protagonist} — ${pose.label}`}
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[10px] text-[#5c6475]">
                        Pending
                      </div>
                    )}
                  </div>
                  <p className="truncate border-t border-[#1d212b] px-2 py-1 text-center text-[10px] font-medium text-[#cbd5e1]">
                    {pose.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Live Step 3 Unique Deduplicated Scene Locations Row */}
        {locationThumbs.length > 0 && (
          <div className="space-y-2 border-t border-[#1d212b] pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#f1f3f5]">
                Unique Scene Backgrounds (Deduplicated)
              </span>
              <span className="font-mono text-[11px] text-[#8d95a6] tabular-nums">
                {locationThumbs.length} locations cached
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-6">
              {locationThumbs.map((loc) => (
                <div
                  key={loc.id}
                  className="overflow-hidden rounded-lg border border-[#252a37] bg-[#0b0d12]"
                >
                  <div className="aspect-video w-full bg-[#131722]">
                    <StudioImage
                      src={loc.url}
                      alt={loc.name}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <p className="truncate border-t border-[#1d212b] px-2 py-1 text-[10px] font-medium capitalize text-[#cbd5e1]">
                    {loc.name}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Error & 1-Click Retry From Checkpoint */}
        {errorMsg && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
            <span>{errorMsg}</span>
            <button
              type="button"
              disabled={building}
              onClick={() => void handleBuildEntireVideo(Boolean(resumeCheckpoint))}
              className="studio-btn flex items-center gap-1.5 rounded-md bg-red-500/25 px-3 py-1.5 text-[11px] font-semibold text-red-100 whitespace-nowrap hover:bg-red-500/40"
            >
              <RotateCcw className="h-3 w-3" />
              Retry From Checkpoint
            </button>
          </div>
        )}

        {/* Device Voice Fallback Helpers (or Post-Build Voiceover Option) */}
        {(voiceModeResult === 'device-fallback' || (finished && !settings.openaiKey.trim())) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#293040] bg-[#0b0d12] px-3.5 py-2.5 text-xs">
            <span className="text-[#c5cbd6]">
              No OpenAI TTS key saved — Timeline uses live device speech preview. Upload one narration MP3 or add an OpenAI key to bake voiceover directly into exported video.
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => mp3InputRef.current?.click()}
                className="studio-btn flex items-center gap-1.5 rounded-md border border-[#3a4254] bg-[#161922] px-2.5 py-1.5 text-[11px] font-semibold text-[#f1f3f5] whitespace-nowrap hover:border-indigo-400"
              >
                <Upload className="h-3 w-3 text-indigo-400" />
                Upload Narration MP3
              </button>
              {onOpenApiKeys && (
                <button
                  type="button"
                  onClick={onOpenApiKeys}
                  className="studio-btn flex items-center gap-1.5 rounded-md border border-[#3a4254] bg-[#161922] px-2.5 py-1.5 text-[11px] font-semibold text-indigo-300 whitespace-nowrap hover:border-indigo-400"
                >
                  <KeyRound className="h-3 w-3" />
                  Add OpenAI Key
                </button>
              )}
            </div>
          </div>
        )}

        {finished && (
          <div className="studio-view-enter space-y-4 border-t border-[#1d212b] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-emerald-300">
                  Your {durationMin}-minute 60fps animated film &amp; thumbnail are ready!
                </p>
                <p className="text-xs text-[#9aa3b4]">
                  Every beat, sprite pose, background, subtitle, and SFX track is editable on Timeline and ready for 1-click export.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenTimeline}
                  className="studio-btn flex items-center gap-1.5 rounded-lg bg-[#6366f1] px-4 py-2 text-xs font-bold text-white whitespace-nowrap hover:bg-[#818cf8]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Open Timeline &amp; Play
                </button>
                <button
                  type="button"
                  onClick={onOpenExport}
                  className="studio-btn flex items-center gap-1.5 rounded-lg border border-[#3a4254] bg-[#161922] px-3.5 py-2 text-xs font-semibold text-[#f1f3f5] whitespace-nowrap hover:border-indigo-400"
                >
                  <Film className="h-3.5 w-3.5" />
                  Export 4K / HD / 9:16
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
                      className="studio-btn flex items-center gap-1.5 rounded-lg border border-[#3a4254] bg-[#181c26] px-3 py-1.5 text-[11px] font-semibold text-[#f1f3f5] whitespace-nowrap hover:border-indigo-400 disabled:opacity-50"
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
                      className="studio-btn flex items-center gap-1.5 rounded-lg bg-[#6366f1] px-3 py-1.5 text-[11px] font-bold text-white whitespace-nowrap hover:bg-[#818cf8]"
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
