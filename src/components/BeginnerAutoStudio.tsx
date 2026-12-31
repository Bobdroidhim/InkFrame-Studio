import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Dices,
  Film,
  Loader2,
  Play,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  BACKGROUND_PRESETS,
  EXPRESSION_PRESETS,
  HAND_DRAWN_STYLES,
  NARRATOR_PRESETS,
  STORY_IDEA_SEEDS,
  buildBackgroundPrompt,
  buildCharacterPrompt,
  buildRandomAvatarConfig,
  estimateSceneDuration,
  resolveBackgroundUrl,
} from '../lib/constants';
import {
  AccessoryStyle,
  ApiSettings,
  AvatarConfig,
  HairStyle,
  HandDrawnStyleId,
  NarratorPresetId,
  OutfitStyle,
  StoryProject,
  StudioAsset,
  TimelineScene,
} from '../types/studio';
import { exportAvatarDataUrl, renderAvatarToCanvas } from '../lib/avatarRenderer';
import { exportBackgroundDataUrl } from '../lib/backgroundRenderer';
import {
  buildLocalStoryBlueprint,
  extractScenesFromAIResponse,
  generateImageWithProvider,
  generateOpenAITTS,
  generateTextWithProvider,
  isQuotaOrLimitZeroError,
  shouldUseTextOnlyFreeTier,
} from '../lib/providers';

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
  const heroCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [title, setTitle] = useState(
    story.title || 'What If You Were a God, But Raised by Humans?'
  );
  const [protagonist, setProtagonist] = useState(story.protagonistName || 'Kai');
  const [durationMin, setDurationMin] = useState<1 | 5 | 10 | 20>(story.lengthMinutes || 5);
  const [styleId, setStyleId] = useState<HandDrawnStyleId>(story.styleId || 'ifnation');
  const [narratorId, setNarratorId] = useState<NarratorPresetId>(
    story.narratorPreset || 'storyteller'
  );
  const [previewAura, setPreviewAura] = useState(avatarConfig.expression === 'god-mode');

  const [building, setBuilding] = useState(false);
  const [finished, setFinished] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [steps, setSteps] = useState<BuildStep[]>([
    { label: 'Write gripping second-person script', detail: 'Waiting to start', status: 'idle' },
    { label: 'Direct emotions, poses & layered backgrounds', detail: 'Waiting to start', status: 'idle' },
    { label: 'Prepare voiceover & lip-sync timing', detail: 'Waiting to start', status: 'idle' },
    { label: 'Assemble animated video & subtitles', detail: 'Waiting to start', status: 'idle' },
  ]);

  const useTextOnlyVectorRouting = shouldUseTextOnlyFreeTier(settings);

  // Subtle live idle animation on the Step 1 Hero Preview Canvas (breathing, blinking, scarf sway, aura)
  useEffect(() => {
    let rafId = 0;
    const start = performance.now();
    const render = () => {
      if (heroCanvasRef.current) {
        const t = (performance.now() - start) / 1000;
        const cycle = t % 3.4;
        const blink = cycle > 3.24 && cycle < 3.38;
        renderAvatarToCanvas(
          heroCanvasRef.current,
          {
            ...avatarConfig,
            styleId,
            backgroundMode: 'dark-sky',
            expression: previewAura ? 'god-mode' : 'talking',
          },
          320,
          {
            blink,
            breathPhase: t * 2.1,
            timeSec: t,
            powerAura: previewAura,
            mouthShape: Math.sin(t * 2.8) > 0.35 ? 'half-open' : 'closed',
          }
        );
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [avatarConfig, styleId, previewAura]);

  const setStep = (idx: number, status: BuildStepStatus, detail: string) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, status, detail } : s)));
  };

  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const handleRandomizeHero = () => {
    onAvatarChange(buildRandomAvatarConfig({ ...avatarConfig, styleId }));
  };

  const handleBuildEntireVideo = async () => {
    setBuilding(true);
    setFinished(false);
    setErrorMsg(null);

    const updatedAvatar: AvatarConfig = { ...avatarConfig, styleId };
    onAvatarChange(updatedAvatar);

    const isAiText = !settings.freeBrowserMode && settings.activeTextProvider !== 'browser';
    // Smart Free-Tier Routing: never call Gemini/OpenRouter `:free` image endpoints that throw limit: 0
    const allowAiImages =
      !settings.freeBrowserMode &&
      settings.activeImageProvider !== 'browser' &&
      !useTextOnlyVectorRouting;
    const hasOpenAiTts = Boolean(settings.openaiKey.trim());
    const narrator =
      NARRATOR_PRESETS.find((n) => n.id === narratorId) ?? NARRATOR_PRESETS[0];

    const createdAssets: StudioAsset[] = [];

    try {
      // STEP 1: Write gripping second-person script + structured JSON scene directions
      setStep(
        0,
        'running',
        isAiText
          ? `Directing script via ${settings.activeTextProvider} (free-tier safe)...`
          : 'Building high-retention story blueprint...'
      );
      let scenes: TimelineScene[] = [];

      if (isAiText) {
        try {
          const validBgs = BACKGROUND_PRESETS.map((b) => b.id).join(', ');
          const validExprs = EXPRESSION_PRESETS.map((e) => e.id).join(', ');
          const chapterCount =
            durationMin === 1 ? 4 : durationMin === 5 ? 6 : durationMin === 10 ? 7 : 9;
          const sys = `You are a viral YouTube 2D storytime animator. Return ONLY a valid JSON array of scenes. Each item must have: {"chapterNumber":1,"chapterTitle":"...","narration":"gripping 2nd-person ('You...') narration paragraph","emotion": one of [${validExprs}],"pose":"short pose cue","backgroundType": one of [${validBgs}],"cameraEffect": one of ["Slow Push-In","Impact Shake","Dramatic Pan","Static Hold"],"powerAura": true or false}.`;
          const raw = await generateTextWithProvider(
            settings,
            sys,
            `Title: "${title}". Target length: ${durationMin} min. Hero name: "${protagonist}". Write exactly ${chapterCount} emotionally escalating scenes with varied emotions and backgrounds, including a dramatic peak scene with powerAura: true and celestial-realm or stormy-sky.`
          );
          scenes = extractScenesFromAIResponse(raw, updatedAvatar);
        } catch {
          scenes = buildLocalStoryBlueprint(title, protagonist, durationMin, updatedAvatar);
        }
      } else {
        await pause(350);
        scenes = buildLocalStoryBlueprint(title, protagonist, durationMin, updatedAvatar);
      }
      setStep(0, 'done', `${scenes.length} scenes scripted in second-person voice`);

      // STEP 2: Render Pro 2D Vector sprites + layered 16:9 backgrounds (with silent AI fallback)
      setStep(
        1,
        'running',
        allowAiImages
          ? `Generating style-locked art via ${settings.activeImageProvider}...`
          : 'Rendering Pro 2D Vector characters & layered backgrounds...'
      );

      const usedExpressions = Array.from(new Set(scenes.map((s) => s.expression)));
      const spriteMap = new Map<string, { closed: string; open: string; isAi: boolean }>();
      let hitImageQuota = false;

      for (const expr of usedExpressions) {
        const isGod = expr === 'god-mode';
        let closedUrl = exportAvatarDataUrl(
          { ...updatedAvatar, expression: expr, backgroundMode: 'transparent' },
          768,
          { mouthShape: expr === 'angry' ? 'grit-teeth' : 'closed', powerAura: isGod }
        );
        let openUrl = exportAvatarDataUrl(
          { ...updatedAvatar, expression: expr, backgroundMode: 'transparent' },
          768,
          { mouthShape: expr === 'shocked' ? 'shocked-o' : 'wide-talk', powerAura: isGod }
        );
        let usedAi = false;

        if (allowAiImages && !hitImageQuota && spriteMap.size < 3) {
          try {
            const prompt = buildCharacterPrompt(
              expr,
              '',
              'transparent',
              Boolean(referenceImage),
              styleId
            );
            const aiUrl = await generateImageWithProvider(settings, prompt, {
              aspectRatio: '1:1',
              referenceImageDataUrl: referenceImage,
            });
            closedUrl = aiUrl;
            openUrl = aiUrl;
            usedAi = true;
          } catch (err) {
            // Silent fallback to Pro 2D Vector Renderer on limit: 0 / 429 or any error
            if (isQuotaOrLimitZeroError(err)) {
              hitImageQuota = true;
            }
          }
        }

        spriteMap.set(expr, { closed: closedUrl, open: openUrl, isAi: usedAi });
        createdAssets.push({
          id: `auto-sprite-${Date.now()}-${expr}`,
          type: 'sprite',
          name: `Auto · ${expr}`,
          url: closedUrl,
          expression: expr,
          backgroundMode: 'transparent',
          source: usedAi ? 'ai' : 'canvas',
          createdAt: Date.now(),
        });
      }

      const bgMap = new Map<string, { url: string; isAi: boolean }>();
      for (const scene of scenes) {
        if (!bgMap.has(scene.backgroundPreset)) {
          let bgUrl =
            exportBackgroundDataUrl(scene.backgroundPreset, 1280, 720) ||
            resolveBackgroundUrl(scene.backgroundPreset);
          let usedAiBg = false;
          const preset = BACKGROUND_PRESETS.find((b) => b.id === scene.backgroundPreset);
          if (allowAiImages && !hitImageQuota && preset && !preset.starterImage) {
            try {
              const prompt = buildBackgroundPrompt(preset.promptDetail, preset.mood, styleId);
              const aiBg = await generateImageWithProvider(settings, prompt, {
                aspectRatio: '16:9',
              });
              bgUrl = aiBg;
              usedAiBg = true;
              createdAssets.push({
                id: `auto-bg-${Date.now()}-${scene.backgroundPreset}`,
                type: 'background',
                name: preset.name,
                url: aiBg,
                prompt,
                source: 'ai',
                createdAt: Date.now(),
              });
            } catch (err) {
              if (isQuotaOrLimitZeroError(err)) {
                hitImageQuota = true;
              }
            }
          }
          bgMap.set(scene.backgroundPreset, { url: bgUrl, isAi: usedAiBg });
        }
      }

      scenes = scenes.map((s) => {
        const pair = spriteMap.get(s.expression);
        const bgInfo = bgMap.get(s.backgroundPreset);
        const isVector = !(pair?.isAi || bgInfo?.isAi);
        return {
          ...s,
          spriteUrl: pair?.closed ?? s.spriteUrl,
          spriteOpenUrl: pair?.open ?? s.spriteOpenUrl,
          backgroundUrl: bgInfo?.url ?? s.backgroundUrl,
          useVectorArt: isVector,
        };
      });

      await pause(250);
      setStep(
        1,
        'done',
        `${usedExpressions.length} acting poses & ${bgMap.size} layered 16:9 worlds ready`
      );

      // STEP 3: Prepare voiceover audio tracks & lip-sync timing
      setStep(
        2,
        'running',
        hasOpenAiTts
          ? `Generating studio MP3 voiceover (${narrator.openaiVoice})...`
          : `Syncing 5-shape lip-sync with ${narrator.label} voice...`
      );

      let ttsCount = 0;
      if (hasOpenAiTts) {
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
            updatedScenes.push({
              ...s,
              audioUrl: url,
              durationSec: estimateSceneDuration(s.narration, narrator.rate),
            });
            ttsCount++;
          } catch {
            updatedScenes.push(s);
          }
        }
        scenes = updatedScenes;
      } else {
        await pause(350);
        scenes = scenes.map((s) => ({
          ...s,
          durationSec: estimateSceneDuration(s.narration, narrator.rate),
        }));
      }
      setStep(
        2,
        'done',
        ttsCount > 0
          ? `${ttsCount} MP3 voiceovers synced to mouth shapes`
          : `Ready with ${narrator.label} voice & live lip-sync`
      );

      // STEP 4: Assemble animated timeline & YouTube-style subtitles
      setStep(3, 'running', 'Adding breathing, blinking, camera pans & subtitles...');
      await pause(300);

      const nextProject: StoryProject = {
        ...story,
        title: title.trim() || 'What If You Were a God, But Raised by Humans?',
        protagonistName: protagonist.trim() || 'Kai',
        lengthMinutes: durationMin,
        styleId,
        narratorPreset: narratorId,
        subtitleStyle: story.subtitleStyle || 'youtube',
        scenes,
        updatedAt: Date.now(),
      };

      onProjectBuilt(nextProject, createdAssets);
      setStep(3, 'done', `${scenes.length} live animated scenes ready to play & download`);
      setFinished(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Auto-build failed.');
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-8">
      {/* Header */}
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#f59e0b]">1-Click Full-Auto Studio</p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#f1f3f5]">
          Turn any idea into a talking 2D cartoon video
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[#9098a9]">
          Zero animation work required. Enter your story idea, customize or randomize your hero, choose a length, and click once to script, direct, animate, lip-sync, and subtitle your full video.
        </p>
      </div>

      {/* Step 1: Story Idea, Hero Preview & Style */}
      <section className="space-y-5 rounded-xl border border-[#242833] bg-[#12141a] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#20242e] pb-3">
          <h2 className="font-display text-sm font-semibold text-[#f1f3f5]">
            Step 1. Story idea, hero &amp; hand-drawn style
          </h2>
          <span className="text-xs text-[#8891a2]">
            {settings.freeBrowserMode
              ? 'Pro 2D Vector Engine (Offline)'
              : useTextOnlyVectorRouting
              ? `${settings.activeTextProvider} script + Pro 2D Vector art`
              : `${settings.activeTextProvider} / ${settings.activeImageProvider}`}
          </span>
        </div>

        {/* Title & Protagonist */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <label className="flex flex-col gap-1.5 md:col-span-9">
            <span className="text-xs font-medium text-[#c5cbd6]">Video Title (&ldquo;What If...&rdquo;)</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What If You Were a God, But Raised by Humans?"
              className="h-11 rounded-lg border border-[#2c313d] bg-[#0b0d11] px-3.5 text-sm font-medium text-[#f1f3f5] placeholder-[#525a6b]"
            />
          </label>
          <label className="flex flex-col gap-1.5 md:col-span-3">
            <span className="text-xs font-medium text-[#c5cbd6]">Hero Name</span>
            <input
              type="text"
              value={protagonist}
              onChange={(e) => setProtagonist(e.target.value)}
              placeholder="Kai"
              className="h-11 rounded-lg border border-[#2c313d] bg-[#0b0d11] px-3.5 text-sm text-[#f1f3f5]"
            />
          </label>
        </div>

        {/* Quick Idea Hooks */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[#8891a2]">Quick ideas:</span>
          {STORY_IDEA_SEEDS.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => setTitle(idea)}
              className="rounded-md border border-[#262b36] bg-[#0c0e13] px-2.5 py-1 text-[11px] text-[#b5bcc9] transition-colors hover:border-[#f59e0b]/60 hover:text-white"
            >
              {idea}
            </button>
          ))}
        </div>

        {/* Live Animated Hero Customizer Row */}
        <div className="grid grid-cols-1 items-center gap-4 rounded-xl border border-[#242833] bg-[#0c0e13] p-4 sm:grid-cols-12">
          <div className="flex justify-center sm:col-span-3">
            <div className="relative h-32 w-32 overflow-hidden rounded-xl border border-[#2f3646] bg-[#101526]">
              <canvas
                ref={heroCanvasRef}
                className="h-full w-full object-contain"
                aria-label="Live animated hero character preview"
              />
            </div>
          </div>

          <div className="space-y-3 sm:col-span-9">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#f1f3f5]">Hero Appearance</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewAura((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    previewAura
                      ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-[#fde047]'
                      : 'border-[#2c313d] bg-[#14171f] text-[#b5bcc9] hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  God-Mode Aura
                </button>
                <button
                  type="button"
                  onClick={handleRandomizeHero}
                  className="flex items-center gap-1.5 rounded-md border border-[#3a4254] bg-[#181c26] px-3 py-1.5 text-[11px] font-semibold text-[#f1f3f5] transition-colors hover:border-[#f59e0b]"
                >
                  <Dices className="h-3.5 w-3.5 text-[#f59e0b]" />
                  Randomize Hero
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <select
                value={avatarConfig.hairStyle}
                aria-label="Hero hairstyle"
                onChange={(e) =>
                  onAvatarChange({ ...avatarConfig, hairStyle: e.target.value as HairStyle })
                }
                className="h-9 rounded-lg border border-[#2c313d] bg-[#12151c] px-2.5 text-xs text-[#f1f3f5]"
              >
                <option value="shaggy">Hair: Messy Shaggy</option>
                <option value="spiky">Hair: Spiky Hero</option>
                <option value="swept">Hair: Long Swept</option>
                <option value="curtains">Hair: Curtain Bangs</option>
                <option value="ponytail">Hair: High Ponytail</option>
                <option value="twinbangs">Hair: Twin Bangs</option>
              </select>

              <select
                value={avatarConfig.outfitStyle}
                aria-label="Hero outfit"
                onChange={(e) =>
                  onAvatarChange({ ...avatarConfig, outfitStyle: e.target.value as OutfitStyle })
                }
                className="h-9 rounded-lg border border-[#2c313d] bg-[#12151c] px-2.5 text-xs text-[#f1f3f5]"
              >
                <option value="hoodie">Outfit: Zip Hoodie</option>
                <option value="jacket">Outfit: Street Jacket</option>
                <option value="coat">Outfit: Trench Coat</option>
                <option value="blazer">Outfit: School Blazer</option>
                <option value="turtleneck">Outfit: Turtleneck</option>
              </select>

              <select
                value={avatarConfig.accessory}
                aria-label="Hero accessory"
                onChange={(e) =>
                  onAvatarChange({ ...avatarConfig, accessory: e.target.value as AccessoryStyle })
                }
                className="h-9 rounded-lg border border-[#2c313d] bg-[#12151c] px-2.5 text-xs text-[#f1f3f5]"
              >
                <option value="scarf">Prop: Flowing Scarf</option>
                <option value="headphones">Prop: Headphones</option>
                <option value="glasses">Prop: Glasses</option>
                <option value="bandage">Prop: Bandage</option>
                <option value="none">Prop: None</option>
              </select>
            </div>
          </div>
        </div>

        {/* Duration & Narrator */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <span className="text-xs font-medium text-[#c5cbd6]">Target Duration</span>
            <div className="grid grid-cols-4 gap-1.5 rounded-lg bg-[#0b0d11] p-1">
              {([1, 5, 10, 20] as const).map((min) => (
                <button
                  key={min}
                  type="button"
                  onClick={() => setDurationMin(min)}
                  className={`rounded-md py-2 text-xs font-semibold whitespace-nowrap tabular-nums transition-colors ${
                    durationMin === min
                      ? 'bg-[#252a36] text-[#fcd34d]'
                      : 'text-[#8891a2] hover:text-white'
                  }`}
                >
                  {min} min
                </button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-2">
            <span className="text-xs font-medium text-[#c5cbd6]">Narrator Voice Preset</span>
            <select
              value={narratorId}
              onChange={(e) => setNarratorId(e.target.value as NarratorPresetId)}
              className="h-[42px] rounded-lg border border-[#2c313d] bg-[#0b0d11] px-3 text-xs font-medium text-[#f1f3f5]"
            >
              {NARRATOR_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label} — {preset.description}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Hand-Drawn Style Selector */}
        <div className="space-y-2.5">
          <span className="text-xs font-medium text-[#c5cbd6]">Hand-Drawn Ink Style</span>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {HAND_DRAWN_STYLES.map((style) => {
              const active = styleId === style.id;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => setStyleId(style.id)}
                  className={`flex flex-col gap-2.5 rounded-lg border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-[#f59e0b] bg-[#f59e0b]/10'
                      : 'border-[#252935] bg-[#0d0f14] hover:border-[#3d4455]'
                  }`}
                >
                  <div className="flex h-6 w-full overflow-hidden rounded border border-black/50">
                    {style.palettePreview.map((hex) => (
                      <div key={hex} className="h-full flex-1" style={{ backgroundColor: hex }} />
                    ))}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#f1f3f5]">{style.name}</p>
                    <p className="mt-0.5 text-[11px] text-[#8d95a6]">{style.tagline}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Step 2: One-Click Auto-Generate Pipeline */}
      <section className="space-y-5 rounded-xl border border-[#242833] bg-[#12141a] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#20242e] pb-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#f1f3f5]">
              Step 2. One-click full video generation
            </h2>
            <p className="mt-0.5 text-xs text-[#8d95a6]">
              Auto-assigns emotions, layered backgrounds, blinking, breathing, 5-shape lip-sync, camera moves, and bold subtitles.
            </p>
          </div>

          <button
            type="button"
            disabled={building || !title.trim()}
            onClick={() => void handleBuildEntireVideo()}
            className="flex items-center gap-2 rounded-lg bg-[#f59e0b] px-5 py-3 text-sm font-bold text-[#0c0d10] whitespace-nowrap shadow-sm transition-colors hover:bg-[#fbbf24] disabled:opacity-60"
          >
            {building ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wand2 className="h-4 w-4" />
            )}
            {building ? 'Generating Video...' : 'Auto-Generate Full Video'}
          </button>
        </div>

        {/* Pipeline Step List */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {steps.map((step, idx) => (
            <div
              key={step.label}
              className={`flex items-start gap-3 rounded-lg border px-3.5 py-3 ${
                step.status === 'done'
                  ? 'border-emerald-500/30 bg-emerald-500/5'
                  : step.status === 'running'
                  ? 'border-[#f59e0b]/50 bg-[#f59e0b]/10'
                  : 'border-[#222630] bg-[#0c0e13]'
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {step.status === 'done' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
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
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-emerald-200">
                Your animated video is ready to play &amp; download!
              </p>
              <p className="text-[11px] text-emerald-300/80">
                Preview live blinking, breathing, lip-sync, rain, and subtitles on the timeline or export directly.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenTimeline}
                className="flex items-center gap-1.5 rounded-lg bg-[#f59e0b] px-4 py-2 text-xs font-bold text-[#0c0d10] hover:bg-[#fbbf24]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Open Timeline &amp; Play
              </button>
              <button
                type="button"
                onClick={onOpenExport}
                className="flex items-center gap-1.5 rounded-lg border border-[#3a4254] bg-[#161922] px-3.5 py-2 text-xs font-semibold text-[#f1f3f5] hover:border-[#f59e0b]"
              >
                <Film className="h-3.5 w-3.5" />
                Download Video
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
