import { useEffect, useState } from 'react';
import {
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
  buildAnimeCharacterPortraitPrompt,
  buildAnimeScenePrompt,
  buildCharacterAnchor,
  buildPollinationsUrl,
  computeStorySeed,
  resolvePreloadedAnimeImage,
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
  'A lone courier named Ren discovers he can freeze raindrops in midair during a city-wide blackout and uncovers an orbital conspiracy hunting anyone with anomalous bloodlines.',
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
  onProjectBuilt,
  onOpenTimeline,
  onOpenExport,
}: BeginnerAutoStudioProps) {
  const [buildMode, setBuildMode] = useState<'complete-ai' | 'quick'>(
    story.autoBuildMode || 'complete-ai'
  );
  const [completeAiPrompt, setCompleteAiPrompt] = useState<string>(
    story.completeAiPrompt || COMPLETE_AI_PROMPTS[0]
  );
  const [title, setTitle] = useState(
    story.title || 'What If You Were a God, But Raised by Humans?'
  );
  const [protagonist, setProtagonist] = useState(story.protagonistName || 'Kai');
  const [durationMin, setDurationMin] = useState<number>(story.lengthMinutes || 10);
  const [preferredQuality, setPreferredQuality] = useState<AssetResolutionTier>(
    story.preferredQuality || '4k'
  );
  const [animateClimaxWithPaidVideo, setAnimateClimaxWithPaidVideo] = useState(true);
  const [styleId, setStyleId] = useState<HandDrawnStyleId>(
    story.styleId === 'webcomic' || story.styleId === 'flash' ? story.styleId : 'manhwa'
  );
  const [narratorId, setNarratorId] = useState<NarratorPresetId>(
    story.narratorPreset || 'storyteller'
  );
  const [bgmMood, setBgmMood] = useState<MusicTrackMoodId>(story.bgmMood || 'dark-piano');
  const [previewAura, setPreviewAura] = useState(avatarConfig.expression === 'god-mode');

  const [anchorOverride, setAnchorOverride] = useState<string>(
    story.characterAnchor?.trim() || ''
  );
  const [portraitNonce, setPortraitNonce] = useState(0);
  const [portraitLoading, setPortraitLoading] = useState(false);
  const [portraitUrl, setPortraitUrl] = useState<string>(() =>
    resolveBackgroundUrl('night-rooftop')
  );

  const [building, setBuilding] = useState(false);
  const [finished, setFinished] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cinematicBars, setCinematicBars] = useState(story.cinematicBars !== false);
  const [autoChapterCards, setAutoChapterCards] = useState(story.autoChapterCards !== false);
  const [autoSpeedLines, setAutoSpeedLines] = useState(story.autoSpeedLines !== false);
  const [autoBgmEnabled, setAutoBgmEnabled] = useState(story.autoBgmEnabled !== false);
  const [autoOutroCard, setAutoOutroCard] = useState(story.autoOutroCard !== false);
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
    anchorOverride.trim() || buildCharacterAnchor(avatarConfig, protagonist);
  const currentSeed = computeStorySeed(
    `${(buildMode === 'complete-ai' ? completeAiPrompt : title).trim() || 'story'}-${protagonist.trim() || 'Kai'}-${portraitNonce}`
  );
  const usePollinationsDefault = shouldUseTextOnlyFreeTier(settings);
  const hasPaidVideoGenerator =
    !settings.freeBrowserMode && settings.activeVideoProvider !== 'none';

  // Preview real 2D Anime hero portrait from Pollinations.ai (zero quota, CORS-safe)
  useEffect(() => {
    let active = true;
    const prompt = buildAnimeCharacterPortraitPrompt({
      characterAnchor: effectiveAnchor,
      expression: previewAura ? 'god-mode' : 'talking',
      backgroundMode: 'dark-sky',
    });
    const url = buildPollinationsUrl(prompt, currentSeed, {
      width: 512,
      height: 512,
      model: 'turbo',
    });
    setPortraitLoading(true);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (active) {
        setPortraitUrl(url);
        setPortraitLoading(false);
      }
    };
    img.onerror = () => {
      if (active) {
        setPortraitUrl(resolveBackgroundUrl('night-rooftop'));
        setPortraitLoading(false);
      }
    };
    const timer = window.setTimeout(() => {
      if (active) img.src = url;
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [effectiveAnchor, previewAura, currentSeed]);

  const setStep = (idx: number, status: BuildStepStatus, detail: string) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, status, detail } : s)));
  };

  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const handleRandomizeHero = () => {
    const next = buildRandomAvatarConfig({ ...avatarConfig, styleId });
    onAvatarChange(next);
    setAnchorOverride('');
    setPortraitNonce((n) => n + 1);
  };

  const handleBuildEntireVideo = async () => {
    setBuilding(true);
    setFinished(false);
    setErrorMsg(null);
    setImageProgress(null);

    const clampedMinutes = Math.max(1, Math.min(180, Math.round(durationMin || 5)));
    let workingAvatar: AvatarConfig = { ...avatarConfig, styleId };
    let cleanTitle = title.trim() || 'What If You Were a God, But Raised by Humans?';
    let cleanHero = protagonist.trim() || 'Kai';
    let anchor = anchorOverride.trim() || buildCharacterAnchor(workingAvatar, cleanHero);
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
        anchor = anchorOverride.trim() || derived.characterAnchor;
        chosenMood = derived.bgmMood;
        chosenNarrator = derived.narratorPreset;
        setTitle(cleanTitle);
        setProtagonist(cleanHero);
        setBgmMood(chosenMood);
        setNarratorId(chosenNarrator);
      }

      onAvatarChange(workingAvatar);
      const seed = computeStorySeed(`${cleanTitle}-${cleanHero}`);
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

      // STEP 2: Deduplicate unique keyframes so 30m-80m timelines preload smoothly in browser
      const uniqueBgUrls = Array.from(new Set(scenes.map((s) => s.backgroundUrl)));
      const totalKeyframes = uniqueBgUrls.length;
      setStep(1, 'running', `Generating Keyframe 1/${totalKeyframes} (${preferredQuality.toUpperCase()})...`);
      setImageProgress({
        done: 0,
        total: totalKeyframes,
        label: `Rendering Keyframe 1/${totalKeyframes}...`,
      });

      let hitImageQuota = false;
      const resolvedUrlByOrig = new Map<string, string>();
      const batchSize = 2;
      const renderW = preferredQuality === '4k' || preferredQuality === '1080p' ? 1920 : 1280;
      const renderH = preferredQuality === '4k' || preferredQuality === '1080p' ? 1080 : 720;

      for (let i = 0; i < totalKeyframes; i += batchSize) {
        const batchUrls = uniqueBgUrls.slice(i, i + batchSize);
        await Promise.all(
          batchUrls.map(async (origUrl, offset) => {
            const idx = i + offset;
            const repScene = scenes.find((s) => s.backgroundUrl === origUrl) ?? scenes[0];
            const fullPrompt = buildAnimeScenePrompt({
              characterAnchor: anchor,
              visualPrompt: repScene.visualPrompt,
              expression: repScene.expression,
              backgroundPreset: repScene.backgroundPreset,
              mood: repScene.mood,
              powerAura: repScene.powerAura,
            });
            const fallbackUrl = resolveBackgroundUrl(repScene.backgroundPreset);
            const sceneSeed = seed + idx * 17;

            if (allowPaidImages && !hitImageQuota) {
              try {
                const paidUrl = await generateImageWithProvider(settings, fullPrompt, {
                  aspectRatio: '16:9',
                  referenceImageDataUrl: referenceImage,
                  resolutionTier: preferredQuality,
                });
                resolvedUrlByOrig.set(origUrl, paidUrl);
                createdAssets.push({
                  id: `auto-4k-${Date.now()}-${idx}`,
                  type: 'background',
                  name: `${repScene.chapterTitle} (${preferredQuality.toUpperCase()})`,
                  url: paidUrl,
                  prompt: fullPrompt,
                  source: 'ai',
                  resolution: preferredQuality,
                  createdAt: Date.now(),
                });
                return;
              } catch (err) {
                if (isQuotaOrLimitZeroError(err)) hitImageQuota = true;
              }
            }

            const resolved = await resolvePreloadedAnimeImage(
              fullPrompt,
              sceneSeed,
              fallbackUrl,
              { width: renderW, height: renderH }
            );
            resolvedUrlByOrig.set(origUrl, resolved.url);
            createdAssets.push({
              id: `auto-anime-${Date.now()}-${idx}`,
              type: 'background',
              name: `${repScene.chapterTitle}`,
              url: resolved.url,
              prompt: fullPrompt,
              source: resolved.isFallback ? 'starter' : 'ai',
              resolution: preferredQuality,
              createdAt: Date.now(),
            });
          })
        );

        const doneCount = Math.min(totalKeyframes, resolvedUrlByOrig.size);
        const label =
          doneCount < totalKeyframes
            ? `Generating Keyframe ${doneCount + 1}/${totalKeyframes}...`
            : `All ${totalKeyframes} keyframes preloaded & CORS-safe`;
        setImageProgress({ done: doneCount, total: totalKeyframes, label });
        setStep(1, 'running', label);
      }

      scenes = scenes.map((s) => {
        const finalUrl = resolvedUrlByOrig.get(s.backgroundUrl) ?? s.backgroundUrl;
        return {
          ...s,
          backgroundUrl: finalUrl,
          spriteUrl: finalUrl,
          spriteOpenUrl: finalUrl,
          resolutionTag: preferredQuality,
          useVectorArt: false,
        };
      });

      // Optional: Animate up to 2 climax scenes with Paid Video Generator (Fal Kling v2 / Veo / Runway / Luma)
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
        `${totalKeyframes} keyframes ready${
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

      // Preserve exact multi-minute/hour duration for >=10m builds, calibrate speech floor for shorts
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

      {/* Mode Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#222633] bg-[#101218] px-4 py-3">
        <div className="flex items-center gap-1 rounded-lg bg-[#090b0f] p-1">
          <button
            type="button"
            onClick={() => setBuildMode('complete-ai')}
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
            onClick={() => setBuildMode('quick')}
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
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-[#c5cbd6]">
                  Describe your entire animated story, world, protagonist, and climax from scratch
                </span>
                <textarea
                  rows={4}
                  value={completeAiPrompt}
                  onChange={(e) => setCompleteAiPrompt(e.target.value)}
                  placeholder="Describe your plot, tone, setting, hero abilities, and ending twist..."
                  className="w-full resize-y rounded-lg border border-[#2a2f3d] bg-[#090b0f] p-3.5 text-sm leading-relaxed text-[#f1f3f5] placeholder-[#525a6b]"
                />
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] text-[#7c8597]">Starters:</span>
                {COMPLETE_AI_PROMPTS.map((idea, idx) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => setCompleteAiPrompt(idea)}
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
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="What If You Were a God, But Raised by Humans?"
                    className="h-11 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-3.5 text-sm font-medium text-[#f1f3f5] placeholder-[#525a6b]"
                  />
                </label>
                <label className="flex flex-col gap-1.5 sm:col-span-3">
                  <span className="text-xs font-medium text-[#c5cbd6]">Hero Name</span>
                  <input
                    type="text"
                    value={protagonist}
                    onChange={(e) => setProtagonist(e.target.value)}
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
                    onClick={() => setTitle(idea)}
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
                    setDurationMin(Math.max(1, Math.min(180, Number(e.target.value) || 1)))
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
                  onClick={() => setDurationMin(preset.minutes)}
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

          {/* Quality Tier, Voice & Score */}
          <div className="grid grid-cols-1 gap-4 border-t border-[#1d212b] pt-5 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[#c5cbd6]">Master Resolution</span>
              <select
                value={preferredQuality}
                onChange={(e) => setPreferredQuality(e.target.value as AssetResolutionTier)}
                className="h-10 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-2.5 text-xs font-medium text-[#f1f3f5]"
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
                onChange={(e) => setNarratorId(e.target.value as NarratorPresetId)}
                className="h-10 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-2.5 text-xs font-medium text-[#f1f3f5]"
              >
                {NARRATOR_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[#c5cbd6]">Soundtrack Mood</span>
              <select
                value={bgmMood}
                onChange={(e) => setBgmMood(e.target.value as MusicTrackMoodId)}
                aria-label="Soundtrack mood"
                className="h-10 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-2.5 text-xs font-medium text-[#f1f3f5]"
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
                    onClick={() => setStyleId(style.id)}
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
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-[#8d95a6]">{style.tagline}</p>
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
                  onChange: setAutoBgmEnabled,
                },
                {
                  label: 'Crash Zooms, Speed Lines & Impact Cuts',
                  checked: autoSpeedLines,
                  onChange: setAutoSpeedLines,
                },
                {
                  label: '2.35:1 Cinematic Letterbox Bars',
                  checked: cinematicBars,
                  onChange: setCinematicBars,
                },
                {
                  label: 'Animated Chapter Title Cards',
                  checked: autoChapterCards,
                  onChange: setAutoChapterCards,
                },
                {
                  label: 'Auto "To Be Continued" Outro',
                  checked: autoOutroCard,
                  onChange: setAutoOutroCard,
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
            <span className="font-mono text-[11px] tabular-nums text-[#8891a2]">
              Seed #{currentSeed}
            </span>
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
            className="relative aspect-square w-full overflow-hidden rounded-xl border border-[#2b3140] bg-[#090b10]"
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
                  ? 'Auto-synced when building from prompt'
                  : `Consistent across every frame · ${previewAura ? 'God-Mode Aura' : 'Story Mode'}`}
              </p>
            </div>
            {portraitLoading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0b0d12]/75 backdrop-blur-xs">
                <Loader2 className="h-6 w-6 animate-spin text-[#f59e0b]" />
                <span className="text-xs font-medium text-[#e2e6ed]">Drawing hero...</span>
              </div>
            )}
          </div>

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
              onClick={() => setPortraitNonce((n) => n + 1)}
              aria-label="Regenerate hero preview"
              title="Regenerate hero preview"
              className="studio-btn flex h-9 w-9 items-center justify-center rounded-lg border border-[#2a2f3d] bg-[#090b0f] text-[#b5bcc9] hover:border-[#f59e0b] hover:text-[#fcd34d]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              value={avatarConfig.hairStyle}
              aria-label="Hero hairstyle"
              onChange={(e) => {
                setAnchorOverride('');
                onAvatarChange({ ...avatarConfig, hairStyle: e.target.value as HairStyle });
              }}
              className="h-9 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-2 text-xs text-[#f1f3f5]"
            >
              <option value="shaggy">Shaggy Hair</option>
              <option value="spiky">Spiky Hero</option>
              <option value="swept">Long Swept</option>
              <option value="curtains">Curtain Bangs</option>
              <option value="ponytail">Ponytail</option>
              <option value="twinbangs">Twin Bangs</option>
            </select>

            <select
              value={avatarConfig.outfitStyle}
              aria-label="Hero outfit"
              onChange={(e) => {
                setAnchorOverride('');
                onAvatarChange({ ...avatarConfig, outfitStyle: e.target.value as OutfitStyle });
              }}
              className="h-9 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-2 text-xs text-[#f1f3f5]"
            >
              <option value="hoodie">Hoodie</option>
              <option value="jacket">Jacket</option>
              <option value="coat">Trench Coat</option>
              <option value="blazer">Blazer</option>
              <option value="turtleneck">Turtleneck</option>
            </select>

            <select
              value={avatarConfig.accessory}
              aria-label="Hero accessory"
              onChange={(e) => {
                setAnchorOverride('');
                onAvatarChange({ ...avatarConfig, accessory: e.target.value as AccessoryStyle });
              }}
              className="h-9 rounded-lg border border-[#2a2f3d] bg-[#090b0f] px-2 text-xs text-[#f1f3f5]"
            >
              <option value="scarf">Crimson Scarf</option>
              <option value="headphones">Headphones</option>
              <option value="glasses">Glasses</option>
              <option value="bandage">Bandage</option>
              <option value="none">No Prop</option>
            </select>
          </div>

          <label className="flex flex-col gap-1 border-t border-[#1d212b] pt-3">
            <span className="text-[11px] text-[#8d95a6]">Locked Character Anchor Prompt</span>
            <input
              type="text"
              value={effectiveAnchor}
              onChange={(e) => setAnchorOverride(e.target.value)}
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
              Multi-act story writer, 4K anime keyframe pipeline, SFX/score bed, and instant export up to 3840×2160.
            </p>
          </div>
          <span className="font-mono text-[11px] text-[#6d7688]">
            {ANIME_STYLE_SUFFIX.slice(2, 58)}...
          </span>
        </div>

        {/* Live Image Preload Progress Bar */}
        {imageProgress && (building || finished) && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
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
                <div className="overflow-hidden rounded-lg border border-[#384050] md:col-span-5">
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
