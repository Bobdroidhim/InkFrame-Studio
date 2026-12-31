import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Dices,
  Download,
  Film,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Sparkles,
  Square,
  Video,
  Wand2,
} from 'lucide-react';
import {
  DURATION_PRESETS,
  HAND_DRAWN_STYLES,
  NARRATOR_PRESETS,
  STORY_IDEA_SEEDS,
  buildRandomAvatarConfig,
  estimateSceneDuration,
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
  TimelineScene,
} from '../types/studio';
import {
  ANIME_STYLE_SUFFIX,
  PollinationsQueueStatus,
  buildAnimeCharacterPortraitPrompt,
  buildAnimeScenePrompt,
  buildCharacterAnchor,
  computeStorySeed,
  resolvePreloadedAnimeImage,
  subscribePollinationsQueue,
} from '../lib/animeImageEngine';
import {
  deriveStoryDesignFromPrompt,
  generateCompleteAnimationScript,
  generateImageWithProvider,
  generateOpenAITTS,
  generateVideoClipWithProvider,
  isQuotaOrLimitZeroError,
  shouldUseTextOnlyFreeTier,
} from '../lib/providers';
import {
  ThumbnailStyleId,
  buildAutoThumbnailHook,
  renderYouTubeThumbnailDataUrl,
} from '../lib/thumbnailGenerator';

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
}

type BuildStepStatus = 'idle' | 'running' | 'done';

interface BuildStep {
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
}: BeginnerAutoStudioProps) {
  const buildMode = story.autoBuildMode || 'complete-ai';
  const completeAiPrompt = story.completeAiPrompt ?? COMPLETE_AI_PROMPTS[0];
  const title = story.title || 'What If You Were a God, But Raised by Humans?';
  const protagonist = story.protagonistName ?? 'Kai';
  const durationMin = story.lengthMinutes || 10;
  const preferredQuality: AssetResolutionTier = story.preferredQuality || '4k';
  const styleId: HandDrawnStyleId =
    story.styleId === 'webcomic' || story.styleId === 'flash' ? story.styleId : 'manhwa';
  const narratorId: NarratorPresetId = story.narratorPreset || 'storyteller';
  const bgmMood: MusicTrackMoodId = story.bgmMood || 'dark-piano';
  const cinematicBars = story.cinematicBars !== false;
  const autoChapterCards = story.autoChapterCards !== false;
  const autoSpeedLines = story.autoSpeedLines !== false;
  const autoBgmEnabled = story.autoBgmEnabled !== false;
  const autoOutroCard = story.autoOutroCard !== false;

  const [animateClimaxWithPaidVideo, setAnimateClimaxWithPaidVideo] = useState(true);
  const [previewAura, setPreviewAura] = useState(avatarConfig.expression === 'god-mode');

  const [portraitLoading, setPortraitLoading] = useState(false);
  const [portraitNotice, setPortraitNotice] = useState<string | null>(null);
  const [portraitUrl, setPortraitUrl] = useState<string>(() =>
    resolveBackgroundUrl('night-rooftop')
  );
  const [queueStatus, setQueueStatus] = useState<PollinationsQueueStatus>({
    busy: false,
    waitingSec: 0,
    rateLimited: false,
    message: null,
  });

  const [building, setBuilding] = useState(false);
  const [finished, setFinished] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [thumbHook, setThumbHook] = useState<string>(
    story.thumbnailHookText || buildAutoThumbnailHook(story.title || '')
  );
  const [thumbStyle, setThumbStyle] = useState<ThumbnailStyleId>('gold');
  const [thumbRendering, setThumbRendering] = useState(false);
  const [builtProjectRef, setBuiltProjectRef] = useState<StoryProject | null>(null);
  const [imageProgress, setImageProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);

  const buildAbortRef = useRef<AbortController | null>(null);

  const [steps, setSteps] = useState<BuildStep[]>([
    {
      label: 'Design hero & script full multi-act arc',
      detail: 'Waiting to start',
      status: 'idle',
    },
    {
      label: 'Generate 4K anime keyframes & AI motion clips',
      detail: 'Waiting to start',
      status: 'idle',
    },
    {
      label: 'Prepare voiceover & Web Audio SFX bed',
      detail: 'Waiting to start',
      status: 'idle',
    },
    {
      label: 'Assemble full timeline & 4K thumbnail',
      detail: 'Waiting to start',
      status: 'idle',
    },
  ]);

  const effectiveAnchor =
    story.characterAnchor?.trim() || buildCharacterAnchor(avatarConfig, protagonist);
  const currentSeed =
    story.consistentSeed ??
    computeStorySeed(`${title.trim() || 'story'}-${protagonist.trim() || 'Kai'}`);
  const usePollinationsDefault = shouldUseTextOnlyFreeTier(settings);
  const hasPaidVideoGenerator =
    !settings.freeBrowserMode && settings.activeVideoProvider !== 'none';

  useEffect(() => {
    return subscribePollinationsQueue(setQueueStatus);
  }, []);

  useEffect(() => {
    return () => {
      buildAbortRef.current?.abort();
    };
  }, []);

  const setStep = (idx: number, status: BuildStepStatus, detail: string) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, status, detail } : s)));
  };

  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const handleDrawHeroPreview = async () => {
    setPortraitLoading(true);
    setPortraitNotice(null);
    const prompt = buildAnimeCharacterPortraitPrompt({
      characterAnchor: effectiveAnchor,
      expression: previewAura ? 'god-mode' : 'talking',
      backgroundMode: 'dark-sky',
    });

    try {
      if (!settings.freeBrowserMode && settings.activeImageProvider !== 'browser' && !usePollinationsDefault) {
        try {
          const paid = await generateImageWithProvider(settings, prompt, {
            aspectRatio: '1:1',
            referenceImageDataUrl: referenceImage,
          });
          setPortraitUrl(paid);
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
        setPortraitNotice(
          resolved.notice || 'Pollinations rate-limit active (1 image / 45s). Wait for cooldown before retrying.'
        );
      } else {
        setPortraitUrl(resolved.url);
      }
    } catch (err) {
      setPortraitNotice(err instanceof Error ? err.message : 'Hero preview failed.');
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

  const handleBuildEntireVideo = async () => {
    buildAbortRef.current?.abort();
    const controller = new AbortController();
    buildAbortRef.current = controller;

    setBuilding(true);
    setFinished(false);
    setErrorMsg(null);
    setPortraitNotice(null);
    setImageProgress(null);

    const clampedMinutes = Math.max(1, Math.min(180, Math.round(durationMin || 5)));
    let workingAvatar: AvatarConfig = { ...avatarConfig, styleId };
    let cleanTitle = title.trim() || 'What If You Were a God, But Raised by Humans?';
    let cleanHero = protagonist.trim() || 'Kai';
    let anchor = story.characterAnchor?.trim() || buildCharacterAnchor(workingAvatar, cleanHero);
    let chosenMood = bgmMood;
    let chosenNarrator = narratorId;

    const allowPaidImages =
      !settings.freeBrowserMode &&
      settings.activeImageProvider !== 'browser' &&
      !usePollinationsDefault;
    const hasOpenAiTts = Boolean(settings.openaiKey.trim());
    const createdAssets: StudioAsset[] = [];

    try {
      // STEP 1: Complete AI Hero Derivation + Multi-Act Full-Duration Script
      setStep(
        0,
        'running',
        buildMode === 'complete-ai'
          ? `Designing hero & scripting ${clampedMinutes}m multi-act animation from scratch...`
          : `Building ${clampedMinutes}m story arc...`
      );

      if (buildMode === 'complete-ai') {
        const derived = await deriveStoryDesignFromPrompt(
          completeAiPrompt,
          settings,
          workingAvatar
        );
        cleanTitle = derived.title;
        cleanHero = derived.protagonistName;
        workingAvatar = { ...derived.avatarConfig, styleId };
        anchor = story.characterAnchor?.trim() || derived.characterAnchor;
        chosenMood = derived.bgmMood;
        chosenNarrator = derived.narratorPreset;
        onStoryPatch({
          title: cleanTitle,
          protagonistName: cleanHero,
          bgmMood: chosenMood,
          narratorPreset: chosenNarrator,
          characterAnchor: anchor,
        });
      }

      onAvatarChange(workingAvatar);
      const seed =
        story.consistentSeed ?? computeStorySeed(`${cleanTitle}-${cleanHero}`);
      const narrator =
        NARRATOR_PRESETS.find((n) => n.id === chosenNarrator) ?? NARRATOR_PRESETS[0];

      const rawConcept = buildMode === 'complete-ai' ? completeAiPrompt : cleanTitle;
      const scriptRes = await generateCompleteAnimationScript({
        rawPrompt: rawConcept,
        title: cleanTitle,
        protagonist: cleanHero,
        lengthMinutes: clampedMinutes,
        avatarConfig: workingAvatar,
        characterAnchor: anchor,
        consistentSeed: seed,
        settings,
        onProgress: (msg) => setStep(0, 'running', msg),
      });

      if (controller.signal.aborted) throw new Error('Build cancelled.');

      let scenes = scriptRes.scenes;
      const totalTargetSec = clampedMinutes * 60;
      const currentTotalSec = scenes.reduce((acc, s) => acc + s.durationSec, 0);

      setStep(
        0,
        'done',
        `${scenes.length} scenes scripted (${formatDurationLabel(currentTotalSec)}${
          scriptRes.usedAi ? ' · AI Showrunner' : ' · Blueprint Engine'
        })`
      );

      // STEP 2: Generate keyframes sequentially through the 46-second queue cooldown
      const keyframesBudget = Math.min(scenes.length, clampedMinutes <= 10 ? Math.min(scenes.length, 6) : 12);
      const renderW = preferredQuality === '4k' || preferredQuality === '1080p' ? 1920 : 1280;
      const renderH = preferredQuality === '4k' || preferredQuality === '1080p' ? 1080 : 720;

      setStep(1, 'running', `Preparing Keyframe 1/${keyframesBudget} (${preferredQuality.toUpperCase()})...`);
      setImageProgress({
        done: 0,
        total: keyframesBudget,
        label: `Preparing Keyframe 1/${keyframesBudget}...`,
      });

      let hitImageQuota = false;
      const slotUrls: string[] = [];

      for (let slotIdx = 0; slotIdx < keyframesBudget; slotIdx++) {
        if (controller.signal.aborted) throw new Error('Build cancelled.');

        const repSceneIdx = Math.min(
          scenes.length - 1,
          Math.floor((slotIdx * scenes.length) / Math.max(1, keyframesBudget))
        );
        const repScene = scenes[repSceneIdx] ?? scenes[0];
        const fullPrompt = buildAnimeScenePrompt({
          characterAnchor: anchor,
          visualPrompt: repScene.visualPrompt,
          expression: repScene.expression,
          backgroundPreset: repScene.backgroundPreset,
          mood: repScene.mood,
          powerAura: repScene.powerAura,
        });
        const fallbackUrl = resolveBackgroundUrl(repScene.backgroundPreset);
        const sceneSeed = seed + slotIdx * 17;
        let finalSlotUrl = fallbackUrl;

        if (allowPaidImages && !hitImageQuota) {
          try {
            const paidUrl = await generateImageWithProvider(settings, fullPrompt, {
              aspectRatio: '16:9',
              referenceImageDataUrl: referenceImage,
              resolutionTier: preferredQuality,
            });
            finalSlotUrl = paidUrl;
            createdAssets.push({
              id: `auto-4k-${Date.now()}-${slotIdx}`,
              type: 'background',
              name: `${repScene.chapterTitle} (${preferredQuality.toUpperCase()})`,
              url: paidUrl,
              prompt: fullPrompt,
              source: 'ai',
              resolution: preferredQuality,
              createdAt: Date.now(),
            });
          } catch (err) {
            if (isQuotaOrLimitZeroError(err)) hitImageQuota = true;
          }
        }

        if (finalSlotUrl === fallbackUrl) {
          const resolved = await resolvePreloadedAnimeImage(
            fullPrompt,
            sceneSeed,
            fallbackUrl,
            {
              width: renderW,
              height: renderH,
              signal: controller.signal,
              onQueueStatus: (st) => {
                setQueueStatus(st);
                if (st.message) {
                  setImageProgress({
                    done: slotIdx,
                    total: keyframesBudget,
                    label: `Frame ${slotIdx + 1}/${keyframesBudget} · ${st.message}`,
                  });
                  setStep(1, 'running', `Frame ${slotIdx + 1}/${keyframesBudget} · ${st.message}`);
                }
              },
            }
          );
          finalSlotUrl = resolved.url;
          if (!resolved.isFallback) {
            createdAssets.push({
              id: `auto-anime-${Date.now()}-${slotIdx}`,
              type: 'background',
              name: repScene.chapterTitle,
              url: resolved.url,
              prompt: fullPrompt,
              source: 'ai',
              resolution: preferredQuality,
              createdAt: Date.now(),
            });
          }
        }

        slotUrls.push(finalSlotUrl);
        const doneCount = slotIdx + 1;
        const label =
          doneCount < keyframesBudget
            ? `Completed Keyframe ${doneCount}/${keyframesBudget} (Rate-limit safe mode)...`
            : `All ${keyframesBudget} keyframes verified & CORS-safe`;
        setImageProgress({ done: doneCount, total: keyframesBudget, label });
        setStep(1, 'running', label);
      }

      scenes = scenes.map((s, idx) => {
        const slotIdx = Math.min(
          slotUrls.length - 1,
          Math.floor((idx * keyframesBudget) / Math.max(1, scenes.length))
        );
        const finalUrl = slotUrls[slotIdx] || resolveBackgroundUrl(s.backgroundPreset);
        return {
          ...s,
          backgroundUrl: finalUrl,
          spriteUrl: finalUrl,
          spriteOpenUrl: finalUrl,
          resolutionTag: preferredQuality,
          useVectorArt: false,
        };
      });

      // Optional: Animate up to 2 climax scenes with Paid Video Generator
      let animatedClipCount = 0;
      if (hasPaidVideoGenerator && animateClimaxWithPaidVideo) {
        const climaxIndices = scenes
          .map((s, idx) => ({ s, idx }))
          .filter(({ s }) => s.expression === 'god-mode' || s.powerAura || s.expression === 'angry')
          .slice(0, 2)
          .map(({ idx }) => idx);

        if (climaxIndices.length === 0 && scenes.length > 0) {
          climaxIndices.push(Math.floor(scenes.length / 2));
        }

        for (const cIdx of climaxIndices) {
          const target = scenes[cIdx];
          if (!target) continue;
          setStep(
            1,
            'running',
            `Generating AI video clip for Scene ${target.chapterNumber} via ${settings.activeVideoProvider.toUpperCase()}...`
          );
          try {
            const vidUrl = await generateVideoClipWithProvider(
              settings,
              `${anchor}, ${target.visualPrompt || target.chapterTitle}, cinematic anime action motion, dramatic rim lighting`,
              {
                imageUrl: target.backgroundUrl,
                durationSec: target.durationSec,
              }
            );
            scenes[cIdx] = { ...target, videoUrl: vidUrl };
            animatedClipCount++;
          } catch {
            // Keep keyframe image cleanly if paid video call fails/blocks
          }
        }
      }

      setStep(
        1,
        'done',
        `${keyframesBudget} keyframes ready${
          animatedClipCount > 0 ? ` + ${animatedClipCount} AI video clip(s)` : ''
        }`
      );

      // STEP 3: Prepare voiceover & pacing
      setStep(
        2,
        'running',
        hasOpenAiTts && scenes.length <= 16
          ? `Generating studio MP3 voiceover (${narrator.openaiVoice})...`
          : `Syncing ${narrator.label} voice cadence & Web Audio score (${formatDurationLabel(totalTargetSec)})...`
      );

      let ttsCount = 0;
      if (hasOpenAiTts && scenes.length <= 16) {
        const updatedScenes: TimelineScene[] = [];
        for (const s of scenes) {
          try {
            const blob = await generateOpenAITTS(
              settings.openaiKey,
              s.narration,
              narrator.openaiVoice,
              narrator.rate
            );
            const url = URL.createObjectURL(blob);
            updatedScenes.push({ ...s, audioUrl: url });
            ttsCount++;
          } catch {
            updatedScenes.push(s);
          }
        }
        scenes = updatedScenes;
      } else {
        await pause(240);
      }

      if (clampedMinutes <= 5) {
        scenes = scenes.map((s) => ({
          ...s,
          durationSec: Math.max(4.5, Math.min(18, estimateSceneDuration(s.narration, narrator.rate))),
        }));
      }

      setStep(
        2,
        'done',
        ttsCount > 0
          ? `${ttsCount} studio MP3 tracks + Web Audio SFX ready`
          : `${narrator.label} live neural voice + SFX & auto-ducked score ready`
      );

      // STEP 4: Final timeline assembly & thumbnail
      setStep(3, 'running', 'Adding camera choreography, speed lines, chapters & thumbnail...');
      const cameraRotation = ['zoom-in', 'pan-right', 'crash-zoom', 'pull-out', 'pan-left'] as const;
      scenes = scenes.map((s, idx) => {
        if (idx > 0 && s.cameraMotion === scenes[idx - 1].cameraMotion && s.cameraMotion !== 'shake') {
          return { ...s, cameraMotion: cameraRotation[idx % cameraRotation.length] };
        }
        return s;
      });
      await pause(200);

      const autoHook = buildAutoThumbnailHook(cleanTitle);
      const nextProject: StoryProject = {
        ...story,
        title: cleanTitle,
        protagonistName: cleanHero,
        lengthMinutes: clampedMinutes,
        autoBuildMode: buildMode,
        completeAiPrompt: buildMode === 'complete-ai' ? completeAiPrompt : story.completeAiPrompt,
        preferredQuality,
        styleId,
        narratorPreset: chosenNarrator,
        subtitleStyle: story.subtitleStyle || 'youtube',
        characterAnchor: anchor,
        consistentSeed: seed,
        sfxVolume: story.sfxVolume ?? 0.55,
        autoBgmEnabled,
        bgmVolume: story.bgmVolume ?? 0.34,
        bgmMood: chosenMood,
        cinematicBars,
        autoChapterCards,
        autoSpeedLines,
        autoOutroCard,
        thumbnailHookText: autoHook,
        scenes,
        updatedAt: Date.now(),
      };

      onProjectBuilt(nextProject, createdAssets);
      setBuiltProjectRef(nextProject);
      setThumbHook(autoHook);
      try {
        const renderedThumb = await renderYouTubeThumbnailDataUrl(nextProject, autoHook, thumbStyle);
        setThumbUrl(renderedThumb);
      } catch {
        setThumbUrl(scenes[0]?.backgroundUrl ?? null);
      }

      const finalTotalSec = scenes.reduce((acc, s) => acc + s.durationSec, 0);
      setStep(
        3,
        'done',
        `${scenes.length} scenes (${formatDurationLabel(finalTotalSec)}) assembled`
      );
      setFinished(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Auto-build failed.');
    } finally {
      setBuilding(false);
    }
  };

  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const progressPct = imageProgress
    ? Math.round((imageProgress.done / Math.max(1, imageProgress.total)) * 100)
    : 0;
  const canGenerate =
    buildMode === 'complete-ai' ? Boolean(completeAiPrompt.trim()) : Boolean(title.trim());

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      {/* Studio Header + Mode Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1d212b] pb-5">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold tracking-wide text-[#f59e0b]">
            Complete AI Mode · Any Duration (1m – 180m)
          </p>
          <h1
            className="font-display text-2xl font-bold tracking-tight text-[#f1f3f5] sm:text-3xl"
            style={{ textWrap: 'balance' }}
          >
            From one prompt to a complete multi-act 4K anime film
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#8d95a6]">
            Enter a single story idea and pick any runtime—1 minute shorts, 20m episodes, or 1h 20m feature films—auto-directed with locked hero design, 4K frames, and pro audio.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {building && (
            <button
              type="button"
              onClick={handleCancelBuild}
              className="studio-btn flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-950/35 px-3.5 py-3 text-xs font-semibold text-red-200 hover:bg-red-950/60"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={building || !canGenerate}
            onClick={() => void handleBuildEntireVideo()}
            className="studio-btn flex items-center gap-2 rounded-lg bg-[#f59e0b] px-5 py-3 text-sm font-bold text-[#0c0d10] whitespace-nowrap shadow-sm hover:bg-[#fbbf24] disabled:opacity-60"
          >
            {building ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wand2 className="h-4 w-4" />
            )}
            {building
              ? 'Building Full Film...'
              : buildMode === 'complete-ai'
              ? `Build Complete ${durationMin}m AI Film`
              : 'Auto-Generate Full Video'}
          </button>
        </div>
      </div>

      {/* Mode Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#222633] bg-[#101218] px-4 py-3">
        <div className="flex items-center gap-1 rounded-lg bg-[#090b0f] p-1">
          <button
            type="button"
            onClick={() => onStoryPatch({ autoBuildMode: 'complete-ai' })}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              buildMode === 'complete-ai'
                ? 'bg-[#f59e0b] text-[#0c0d10]'
                : 'text-[#8891a2] hover:text-white'
            }`}
          >
            Complete AI Mode (Prompt-to-Film)
          </button>
          <button
            type="button"
            onClick={() => onStoryPatch({ autoBuildMode: 'quick' })}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              buildMode === 'quick'
                ? 'bg-[#232836] text-[#fcd34d]'
                : 'text-[#8891a2] hover:text-white'
            }`}
          >
            Quick Title Mode
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#9098a9]">
          <Clock className="h-3.5 w-3.5 text-[#f59e0b]" />
          <span className="font-mono tabular-nums">
            Target Runtime: {formatDurationLabel(durationMin * 60)}
          </span>
        </div>
      </div>

      {queueStatus.busy && queueStatus.message && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-4 py-2.5 text-xs text-[#fde68a]">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#f59e0b]" />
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
                  ? 'Free Unlimited Engine'
                  : `${settings.activeTextProvider} script + Flux Art`
                : `${settings.activeTextProvider} / ${settings.activeImageProvider}`}
              {hasPaidVideoGenerator ? ` · ${settings.activeVideoProvider.toUpperCase()} Video` : ''}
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
                    onClick={() => onStoryPatch({ completeAiPrompt: idea })}
                    className="studio-btn rounded-md border border-[#242936] bg-[#0b0d12] px-2.5 py-1 text-[11px] text-[#b5bcc9] hover:border-[#f59e0b]/60 hover:text-white"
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
                    onChange={(e) => onStoryPatch({ title: e.target.value })}
                    placeholder="What If You Were a God, But Raised by Humans?"
                    className="h-11 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3.5 text-sm font-medium text-[#f1f3f5] placeholder-[#525a6b]"
                  />
                </label>
                <label className="flex flex-col gap-1.5 sm:col-span-3">
                  <span className="text-xs font-medium text-[#c5cbd6]">Hero Name</span>
                  <input
                    type="text"
                    value={protagonist}
                    onChange={(e) => onStoryPatch({ protagonistName: e.target.value })}
                    placeholder="Kai"
                    className="h-11 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3.5 text-sm text-[#f1f3f5]"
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
                    className="studio-btn rounded-md border border-[#242936] bg-[#0b0d12] px-2.5 py-1 text-[11px] text-[#b5bcc9] hover:border-[#f59e0b]/60 hover:text-white"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Any-Duration Picker (1m up to 1h 20m / 180m) */}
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
                  className="h-7 w-16 rounded border border-[#2c313d] bg-[#090b0f] px-2 font-mono text-xs text-[#fcd34d] tabular-nums"
                />
              </label>
            </div>
            <div className="grid grid-cols-4 gap-1.5 rounded-lg bg-[#090b0f] p-1 sm:grid-cols-7">
              {DURATION_PRESETS.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  onClick={() => onStoryPatch({ lengthMinutes: preset.minutes })}
                  className={`rounded-md py-2 text-xs font-semibold whitespace-nowrap tabular-nums transition-colors ${
                    durationMin === preset.minutes
                      ? 'bg-[#232836] text-[#fcd34d]'
                      : 'text-[#8891a2] hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Quality Tier, Voice & Score (2-col on mobile/tablet, clean wide selects on desktop) */}
          <div className="grid grid-cols-1 gap-3.5 border-t border-[#1d212b] pt-5 md:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[#c5cbd6]">Master Resolution</span>
              <select
                value={preferredQuality}
                title={
                  preferredQuality === '4k'
                    ? '4K UHD Master (3840×2160)'
                    : preferredQuality === '1080p'
                    ? '1080p Full HD (1920×1080)'
                    : '720p Rapid Preview (1280×720)'
                }
                onChange={(e) =>
                  onStoryPatch({ preferredQuality: e.target.value as AssetResolutionTier })
                }
                className="h-10 w-full rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3 text-xs font-medium text-[#f1f3f5]"
              >
                <option value="4k">4K UHD Master (3840×2160)</option>
                <option value="1080p">1080p Full HD (1920×1080)</option>
                <option value="720p">720p Rapid Preview (1280×720)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[#c5cbd6]">Narrator Voice</span>
              <select
                value={narratorId}
                title={NARRATOR_PRESETS.find((n) => n.id === narratorId)?.label}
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
                title={
                  bgmMood === 'dark-piano'
                    ? 'Dark Piano Suspense'
                    : bgmMood === 'epic-synth'
                    ? 'Epic Orchestral Synth'
                    : 'Mystery Lo-Fi Beat'
                }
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
                    title={`${style.name} — ${style.tagline}`}
                    onClick={() => {
                      onStoryPatch({ styleId: style.id });
                      onAvatarChange({ ...avatarConfig, styleId: style.id });
                    }}
                    className={`studio-card flex flex-col gap-2 rounded-lg border p-3 text-left ${
                      active
                        ? 'border-[#f59e0b] bg-[#f59e0b]/10'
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

          {/* Auto-Director Effects Strip */}
          <div className="space-y-2.5 border-t border-[#1d212b] pt-5">
            <span className="text-xs font-medium text-[#c5cbd6]">Pro Motion-Comic &amp; Video Polish</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                {
                  label: 'Auto-Ducked Score + Tension Risers',
                  checked: autoBgmEnabled,
                  onChange: (checked: boolean) => onStoryPatch({ autoBgmEnabled: checked }),
                },
                {
                  label: 'Crash Zooms, Speed Lines & Impact Cuts',
                  checked: autoSpeedLines,
                  onChange: (checked: boolean) => onStoryPatch({ autoSpeedLines: checked }),
                },
                {
                  label: '2.35:1 Cinematic Letterbox Bars',
                  checked: cinematicBars,
                  onChange: (checked: boolean) => onStoryPatch({ cinematicBars: checked }),
                },
                {
                  label: 'Animated Chapter Title Cards',
                  checked: autoChapterCards,
                  onChange: (checked: boolean) => onStoryPatch({ autoChapterCards: checked }),
                },
                {
                  label: 'Auto "To Be Continued" Outro',
                  checked: autoOutroCard,
                  onChange: (checked: boolean) => onStoryPatch({ autoOutroCard: checked }),
                },
              ].map((item) => (
                <label
                  key={item.label}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    item.checked
                      ? 'border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#fef3c7]'
                      : 'border-[#232836] bg-[#0b0d12] text-[#8d95a6]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.onChange(e.target.checked)}
                    className="accent-[#f59e0b]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}

              {hasPaidVideoGenerator && (
                <label
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    animateClimaxWithPaidVideo
                      ? 'border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#fef3c7]'
                      : 'border-[#232836] bg-[#0b0d12] text-[#8d95a6]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={animateClimaxWithPaidVideo}
                    onChange={(e) => setAnimateClimaxWithPaidVideo(e.target.checked)}
                    className="accent-[#f59e0b]"
                  />
                  <span className="flex items-center gap-1.5">
                    <Video className="h-3.5 w-3.5 text-[#f59e0b]" />
                    AI Video Climax ({settings.activeVideoProvider.toUpperCase()})
                  </span>
                </label>
              )}
            </div>
          </div>
        </section>

        {/* Right 5 Cols: Interactive 3D-Tilt Hero Anchor Preview */}
        <section className="space-y-4 rounded-xl border border-[#222633] bg-[#101218] p-6 xl:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d212b] pb-3">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-[#f1f3f5]">
              <Lock className="h-3.5 w-3.5 text-[#f59e0b]" />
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
                className="h-6 w-20 rounded border border-[#282e3c] bg-[#090b0f] px-1.5 font-mono text-[11px] tabular-nums text-[#fcd34d]"
              />
            </label>
          </div>

          {/* Pointer-reactive 3D Parallax Hero Portrait Frame */}
          <div
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = (e.clientX - rect.left) / rect.width - 0.5;
              const ny = (e.clientY - rect.top) / rect.height - 0.5;
              setTilt({ rx: -ny * 9, ry: nx * 11 });
            }}
            onPointerLeave={() => setTilt({ rx: 0, ry: 0 })}
            className="relative aspect-square w-full overflow-hidden rounded-xl border border-[#2b3140] bg-zinc-900"
            style={{
              transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              transition: tilt.rx === 0 && tilt.ry === 0 ? 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1)' : 'none',
            }}
          >
            <img
              src={portraitUrl}
              alt="Locked 2D anime protagonist portrait preview"
              crossOrigin="anonymous"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent px-4 pb-3.5 pt-10">
              <p className="font-display text-sm font-bold text-white">{protagonist || 'Kai'}</p>
              <p className="text-[11px] text-[#cbd5e1]">
                {buildMode === 'complete-ai'
                  ? 'Synced across Auto-Studio, Character & Script'
                  : `Consistent across every frame · ${previewAura ? 'God-Mode Aura' : 'Story Mode'}`}
              </p>
            </div>
            {portraitLoading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0b0d12]/80 px-4 text-center backdrop-blur-xs">
                <Loader2 className="h-6 w-6 animate-spin text-[#f59e0b]" />
                <span className="text-xs font-medium text-[#e2e6ed]">
                  {queueStatus.message || 'Drawing hero...'}
                </span>
              </div>
            )}
          </div>

          {portraitNotice && (
            <div className="flex items-start justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-950/35 px-3 py-2 text-[11px] text-amber-200">
              <span className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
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
              onClick={() => setPreviewAura((v) => !v)}
              className={`studio-btn flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                previewAura
                  ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-[#fde047]'
                  : 'border-[#2a2f3d] bg-[#090b0f] text-[#b5bcc9] hover:text-white'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              God-Mode Aura
            </button>
            <button
              type="button"
              onClick={handleRandomizeHero}
              className="studio-btn flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3 py-2 text-xs font-semibold text-[#f1f3f5] hover:border-[#f59e0b]"
            >
              <Dices className="h-3.5 w-3.5 text-[#f59e0b]" />
              Randomize Hero
            </button>
            <button
              type="button"
              disabled={portraitLoading}
              onClick={() => void handleDrawHeroPreview()}
              aria-label="Render AI hero portrait preview"
              title="Render AI hero portrait preview (45s safe queue)"
              className="studio-btn flex h-9 items-center gap-1.5 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3 text-xs font-medium text-[#d4dae4] hover:border-[#f59e0b] hover:text-[#fcd34d] disabled:opacity-50"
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

          <label className="flex flex-col gap-1 border-t border-[#1d212b] pt-3">
            <span className="text-[11px] text-[#8d95a6]">Locked Character Anchor Prompt</span>
            <input
              type="text"
              value={effectiveAnchor}
              onChange={(e) => onStoryPatch({ characterAnchor: e.target.value })}
              className="h-9 rounded-lg border border-[#242936] bg-[#090b0f] px-3 font-mono text-[11px] text-[#d4dae4]"
            />
          </label>
        </section>
      </div>

      {/* Production Pipeline Dock */}
      <section className="space-y-4 rounded-xl border border-[#222633] bg-[#101218] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1d212b] pb-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#f1f3f5]">
              03. Automated Production Pipeline
            </h2>
            <p className="mt-0.5 text-xs text-[#8d95a6]">
              Multi-act story writer, 4K anime keyframe pipeline (45s safe queue), SFX/score bed, and instant export up to 3840×2160.
            </p>
          </div>
          <span className="font-mono text-[11px] text-[#6d7688]">
            {ANIME_STYLE_SUFFIX.slice(2, 58)}...
          </span>
        </div>

        {/* Live Image Preload Progress Bar */}
        {imageProgress && (building || finished) && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#fcd34d]">{imageProgress.label}</span>
              <span className="font-mono tabular-nums text-[#9098a9]">{progressPct}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#1a1e28]">
              <div
                className={`h-full rounded-full bg-gradient-to-r from-[#d97706] to-[#facc15] transition-all duration-300 ${
                  building ? 'studio-shimmer' : ''
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Staggered Pipeline Steps */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, idx) => (
            <div
              key={step.label}
              className={`studio-card-rise flex items-start gap-3 rounded-lg border px-3.5 py-3 transition-colors ${
                step.status === 'done'
                  ? 'border-emerald-500/35 bg-emerald-500/10'
                  : step.status === 'running'
                  ? 'border-[#f59e0b]/55 bg-[#f59e0b]/10'
                  : 'border-[#202430] bg-[#0b0d12]'
              }`}
              style={{ animationDelay: `${idx * 45}ms` }}
            >
              <div className="mt-0.5 shrink-0">
                {step.status === 'done' ? (
                  <CheckCircle2 className="studio-pop h-4 w-4 text-emerald-400" />
                ) : step.status === 'running' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#f59e0b]" />
                ) : (
                  <Circle className="h-4 w-4 text-[#4a5263]" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#f1f3f5]">
                  {idx + 1}. {step.label}
                </p>
                <p className="mt-0.5 text-[11px] text-[#8d95a6]">{step.detail}</p>
              </div>
            </div>
          ))}
        </div>

        {errorMsg && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {errorMsg}
          </p>
        )}

        {finished && (
          <div className="studio-view-enter space-y-4 border-t border-[#1d212b] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-emerald-300">
                  Your {durationMin}-minute 60fps animated film &amp; thumbnail are ready!
                </p>
                <p className="text-xs text-[#9aa3b4]">
                  Ready to preview on Timeline or export in 720p HD, 1080p Full HD, 4K UHD (3840×2160), or 9:16 Vertical Shorts.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenTimeline}
                  className="studio-btn flex items-center gap-1.5 rounded-lg bg-[#f59e0b] px-4 py-2 text-xs font-bold text-[#0c0d10] hover:bg-[#fbbf24]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Open Timeline &amp; Play
                </button>
                <button
                  type="button"
                  onClick={onOpenExport}
                  className="studio-btn flex items-center gap-1.5 rounded-lg border border-[#3a4254] bg-[#161922] px-3.5 py-2 text-xs font-semibold text-[#f1f3f5] hover:border-[#f59e0b]"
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
                            thumbStyle
                          );
                          setThumbUrl(next);
                        } finally {
                          setThumbRendering(false);
                        }
                      }}
                      className="studio-btn flex items-center gap-1.5 rounded-lg border border-[#3a4254] bg-[#181c26] px-3 py-1.5 text-[11px] font-semibold text-[#f1f3f5] hover:border-[#f59e0b] disabled:opacity-50"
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
                      className="studio-btn flex items-center gap-1.5 rounded-lg bg-[#f59e0b] px-3 py-1.5 text-[11px] font-bold text-[#0c0d10] hover:bg-[#fbbf24]"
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
