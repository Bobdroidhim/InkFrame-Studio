import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Copy,
  CopyPlus,
  Loader2,
  Mic,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  BACKGROUND_PRESETS,
  CHARACTER_MOTION_PRESETS,
  DURATION_PRESETS,
  EXPRESSION_PRESETS,
  NARRATOR_PRESETS,
  STORY_IDEA_SEEDS,
  estimateSceneDuration,
  formatDurationLabel,
  resolveBackgroundUrl,
} from '../lib/constants';
import {
  ApiSettings,
  AvatarConfig,
  CharacterMotionId,
  ExpressionId,
  StoryProject,
  TimelineScene,
  VectorCharacterPose,
} from '../types/studio';

const CAMERA_FRAMING_OPTIONS: Array<{
  id: NonNullable<TimelineScene['cameraFraming']>;
  label: string;
}> = [
  { id: 'wide', label: 'Wide Shot' },
  { id: 'medium', label: 'Medium Shot' },
  { id: 'close-up', label: 'Close-Up' },
  { id: 'two-shot', label: 'Two-Shot' },
  { id: 'over-the-shoulder', label: 'Over Shoulder' },
  { id: 'low-angle', label: 'Low Angle' },
  { id: 'prop-insert', label: 'Prop Insert' },
];

const VECTOR_POSE_OPTIONS: Array<{ id: VectorCharacterPose; label: string }> = [
  { id: 'standing', label: 'Standing' },
  { id: 'pointing', label: 'Pointing' },
  { id: 'shocked', label: 'Shocked' },
  { id: 'walking', label: 'Walking' },
  { id: 'sitting', label: 'Sitting' },
  { id: 'lying-down', label: 'Lying Down' },
  { id: 'low-angle-feet', label: 'Low-Angle Feet' },
];
import {
  generateCompleteAnimationScript,
  generateOpenAITTS,
} from '../lib/providers';
import {
  PollinationsQueueStatus,
  buildAnimeScenePrompt,
  buildCharacterAnchor,
  computeStorySeed,
  resolvePreloadedAnimeImage,
  subscribePollinationsQueue,
} from '../lib/animeImageEngine';
import { regenerateSingleVectorScene } from '../lib/vectorDirectorPipeline';

import type { ToastVariant } from './ToastHost';

interface TabStoryWriterProps {
  settings: ApiSettings;
  story: StoryProject;
  avatarConfig: AvatarConfig;
  onStoryChange: (next: StoryProject) => void;
  onPreviewScene: (scene: TimelineScene) => void;
  onOpenApiKeys: () => void;
  onToast?: (toast: { title: string; detail?: string; variant?: ToastVariant }) => void;
}

function AutoResizeTextarea({
  value,
  onChange,
  ariaLabel,
}: {
  value: string;
  onChange: (val: string) => void;
  ariaLabel: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(114, el.scrollHeight + 4)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={4}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="min-h-[114px] w-full resize-y overflow-hidden rounded-lg border border-[#212530] bg-[#0b0d11] p-3 text-sm leading-relaxed text-[#e6e9ef]"
    />
  );
}

export function TabStoryWriter({
  settings,
  story,
  avatarConfig,
  onStoryChange,
  onPreviewScene,
  onOpenApiKeys,
  onToast,
}: TabStoryWriterProps) {
  const [generating, setGenerating] = useState(false);
  const [regenSceneId, setRegenSceneId] = useState<string | null>(null);
  const [ttsSceneId, setTtsSceneId] = useState<string | null>(null);
  const [recordingSceneId, setRecordingSceneId] = useState<string | null>(null);
  const [regenNonceMap, setRegenNonceMap] = useState<Record<string, number>>({});
  const [scriptGenCount, setScriptGenCount] = useState(0);
  const [scriptToast, setScriptToast] = useState<string | null>(null);
  const [queueStatus, setQueueStatus] = useState<PollinationsQueueStatus>({
    busy: false,
    waitingSec: 0,
    rateLimited: false,
    message: null,
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    return subscribePollinationsQueue(setQueueStatus);
  }, []);

  const isAiTextActive = !settings.freeBrowserMode && settings.activeTextProvider !== 'browser';
  const totalWords = story.scenes.reduce(
    (sum, s) => sum + s.narration.trim().split(/\s+/).filter(Boolean).length,
    0
  );
  const totalSec = Math.round(story.scenes.reduce((sum, s) => sum + Math.max(1, s.durationSec), 0));

  const handleGenerateStory = async () => {
    setGenerating(true);
    setErrorMsg(null);
    setScriptToast(null);
    try {
      const anchor =
        story.characterAnchor?.trim() ||
        buildCharacterAnchor(avatarConfig, story.protagonistName);
      const nextIteration = scriptGenCount + 1;
      setScriptGenCount(nextIteration);
      // Roll a deterministic variation seed per click so Blueprint generation always yields fresh scenes matched to title & duration
      const nextSeed =
        computeStorySeed(`${story.title.trim()}-${story.protagonistName.trim() || 'Kai'}`) +
        nextIteration * 7919;

      const res = await generateCompleteAnimationScript({
        rawPrompt: story.title,
        title: story.title,
        protagonist: story.protagonistName,
        lengthMinutes: story.lengthMinutes,
        avatarConfig,
        characterAnchor: anchor,
        consistentSeed: nextSeed,
        settings,
      });

      const generatedWords = res.scenes.reduce(
        (sum, s) => sum + s.narration.trim().split(/\s+/).filter(Boolean).length,
        0
      );

      onStoryChange({
        ...story,
        characterAnchor: anchor,
        consistentSeed: nextSeed,
        scenes: res.scenes,
        updatedAt: Date.now(),
      });
      const msg = `Generated ${res.scenes.length} scenes · ${generatedWords} words · Seed #${nextSeed}`;
      setScriptToast(msg);
      onToast?.({ title: 'Script regenerated', detail: msg, variant: 'success' });
      window.setTimeout(() => setScriptToast(null), 4000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Story generation failed.';
      setErrorMsg(msg);
      onToast?.({ title: 'Script generation failed', detail: msg, variant: 'error' });
    } finally {
      setGenerating(false);
    }
  };

  const updateScene = (id: string, patch: Partial<TimelineScene>) => {
    onStoryChange({
      ...story,
      scenes: story.scenes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      updatedAt: Date.now(),
    });
  };

  const handleSwapExpression = (sceneId: string, expr: ExpressionId) => {
    const target = story.scenes.find((s) => s.id === sceneId);
    const isVector =
      target?.renderMode === 'vector-puppet' || story.visualRenderMode === 'vector-puppet';
    if (isVector) {
      const nextPlacements =
        target?.vectorPlacements && target.vectorPlacements.length > 0
          ? target.vectorPlacements.map((p, idx) =>
              idx === 0 ? { ...p, expression: expr } : p
            )
          : undefined;
      updateScene(sceneId, {
        expression: expr,
        useVectorArt: true,
        renderMode: 'vector-puppet',
        vectorPlacements: nextPlacements,
      });
      return;
    }
    const isGod = expr === 'god-mode';
    const fallbackBg = resolveBackgroundUrl(target?.backgroundPreset || 'night-rooftop');
    updateScene(sceneId, {
      expression: expr,
      backgroundUrl: target?.backgroundUrl || fallbackBg,
      powerAura: isGod,
      mood: isGod ? 'power' : target?.mood,
      useVectorArt: false,
    });
  };

  const handleSceneTts = async (scene: TimelineScene) => {
    if (!settings.openaiKey.trim()) {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const narrator =
          NARRATOR_PRESETS.find((n) => n.id === story.narratorPreset) ?? NARRATOR_PRESETS[0];
        const utter = new SpeechSynthesisUtterance(scene.narration);
        utter.pitch = narrator.pitch;
        utter.rate = narrator.rate;
        window.speechSynthesis.speak(utter);
      } else {
        onOpenApiKeys();
      }
      return;
    }

    setTtsSceneId(scene.id);
    setErrorMsg(null);
    try {
      const narrator =
        NARRATOR_PRESETS.find((n) => n.id === story.narratorPreset) ?? NARRATOR_PRESETS[0];
      const blob = await generateOpenAITTS(
        settings.openaiKey,
        scene.narration,
        narrator.openaiVoice,
        narrator.rate
      );
      const url = URL.createObjectURL(blob);
      updateScene(scene.id, {
        audioUrl: url,
        durationSec: estimateSceneDuration(scene.narration, narrator.rate),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'TTS generation failed.');
    } finally {
      setTtsSceneId(null);
    }
  };

  const handleUploadAudio = (sceneId: string, file?: File | null) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const audio = new Audio(url);
    audio.onloadedmetadata = () => {
      updateScene(sceneId, {
        audioUrl: url,
        durationSec: Math.max(2, Math.round(audio.duration * 10) / 10),
      });
    };
    audio.onerror = () => {
      updateScene(sceneId, { audioUrl: url });
    };
  };

  const handleToggleMicRecord = async (sceneId: string) => {
    if (recordingSceneId === sceneId && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
    setErrorMsg(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new Error('Microphone recording is not supported in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      recorderRef.current = rec;
      const startTs = performance.now();
      setRecordingSceneId(sceneId);

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const url = URL.createObjectURL(blob);
        const recDuration = Math.max(2, Math.round(((performance.now() - startTs) / 1000) * 10) / 10);
        updateScene(sceneId, { audioUrl: url, durationSec: recDuration });
        stream.getTracks().forEach((t) => t.stop());
        recordStreamRef.current = null;
        recorderRef.current = null;
        setRecordingSceneId(null);
      };
      rec.start();
    } catch (err) {
      setRecordingSceneId(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Allow microphone permission to record live voiceover.'
      );
    }
  };

  const handleRegenSceneArt = async (scene: TimelineScene) => {
    setRegenSceneId(scene.id);
    setErrorMsg(null);
    if (scene.renderMode === 'vector-puppet' || story.visualRenderMode === 'vector-puppet') {
      try {
        const nextScene = await regenerateSingleVectorScene({
          scene,
          story,
          settings,
        });
        updateScene(scene.id, nextScene);
        onToast?.({
          title: `Scene ${String(scene.chapterNumber).padStart(2, '0')} regenerated`,
          detail: 'Updated vector pose, prop gag, framing & beat pacing.',
          variant: 'success',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to regenerate scene.';
        setErrorMsg(msg);
      } finally {
        setRegenSceneId(null);
      }
      return;
    }

    const nextNonce = (regenNonceMap[scene.id] ?? 0) + 1;
    setRegenNonceMap((prev) => ({ ...prev, [scene.id]: nextNonce }));
    const anchor =
      story.characterAnchor?.trim() ||
      buildCharacterAnchor(avatarConfig, story.protagonistName);
    const seed =
      (story.consistentSeed ?? computeStorySeed(`${story.title}-${story.protagonistName}`)) +
      scene.chapterNumber * 17 +
      nextNonce * 37;
    const isGod = scene.expression === 'god-mode' || Boolean(scene.powerAura);
    const fullPrompt = buildAnimeScenePrompt({
      characterAnchor: anchor,
      visualPrompt: scene.visualPrompt,
      expression: scene.expression,
      backgroundPreset: scene.backgroundPreset || 'night-rooftop',
      mood: scene.mood,
      powerAura: isGod,
    });
    const fallbackUrl = resolveBackgroundUrl(scene.backgroundPreset || 'night-rooftop');

    try {
      const resolved = await resolvePreloadedAnimeImage(fullPrompt, seed, fallbackUrl, {
        width: 1280,
        height: 720,
        onQueueStatus: setQueueStatus,
      });
      if (resolved.isFallback && resolved.rateLimited) {
        const msg =
          resolved.notice ||
          'Pollinations rate-limit active (1 image per 45s). Please wait for cooldown before retrying.';
        setErrorMsg(msg);
        onToast?.({ title: 'Image cooldown active', detail: msg, variant: 'warning' });
        return;
      }
      updateScene(scene.id, {
        backgroundUrl: resolved.url,
        spriteUrl: resolved.url,
        spriteOpenUrl: resolved.url,
        useVectorArt: false,
      });
    } finally {
      setRegenSceneId(null);
    }
  };

  const addScene = () => {
    const nextNum = story.scenes.length + 1;
    const narration = 'You pause at the edge of the hallway as every sound fades away...';
    const bgUrl = resolveBackgroundUrl('night-rooftop');
    const newScene: TimelineScene = {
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
    onStoryChange({
      ...story,
      scenes: [...story.scenes, newScene],
      updatedAt: Date.now(),
    });
  };

  const removeScene = (id: string) => {
    if (story.scenes.length <= 1) return;
    onStoryChange({
      ...story,
      scenes: story.scenes
        .filter((s) => s.id !== id)
        .map((s, idx) => ({ ...s, chapterNumber: idx + 1 })),
      updatedAt: Date.now(),
    });
  };

  const duplicateScene = (id: string) => {
    const idx = story.scenes.findIndex((s) => s.id === id);
    if (idx === -1) return;
    const orig = story.scenes[idx];
    const copy: TimelineScene = {
      ...orig,
      id: `scene-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      chapterTitle: `${orig.chapterTitle} (Copy)`,
    };
    const nextScenes = [
      ...story.scenes.slice(0, idx + 1),
      copy,
      ...story.scenes.slice(idx + 1),
    ].map((s, i) => ({ ...s, chapterNumber: i + 1 }));
    onStoryChange({ ...story, scenes: nextScenes, updatedAt: Date.now() });
    onToast?.({ title: `Duplicated Scene ${orig.chapterNumber}`, variant: 'info' });
  };

  const splitScene = (id: string) => {
    const idx = story.scenes.findIndex((s) => s.id === id);
    if (idx === -1) return;
    const orig = story.scenes[idx];
    const text = orig.narration.trim();
    const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
    let partA = text;
    let partB = text;
    if (sentences.length >= 2) {
      const mid = Math.ceil(sentences.length / 2);
      partA = sentences.slice(0, mid).join(' ');
      partB = sentences.slice(mid).join(' ');
    } else {
      const words = text.split(/\s+/).filter(Boolean);
      const mid = Math.max(1, Math.ceil(words.length / 2));
      partA = words.slice(0, mid).join(' ');
      partB = words.slice(mid).join(' ') || partA;
    }
    const first: TimelineScene = {
      ...orig,
      narration: partA,
      durationSec: Math.max(3, estimateSceneDuration(partA)),
    };
    const second: TimelineScene = {
      ...orig,
      id: `scene-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      chapterTitle: `${orig.chapterTitle} (Pt 2)`,
      narration: partB,
      durationSec: Math.max(3, estimateSceneDuration(partB)),
      audioUrl: undefined,
    };
    const nextScenes = [
      ...story.scenes.slice(0, idx),
      first,
      second,
      ...story.scenes.slice(idx + 1),
    ].map((s, i) => ({ ...s, chapterNumber: i + 1 }));
    onStoryChange({ ...story, scenes: nextScenes, updatedAt: Date.now() });
    onToast?.({ title: `Split Scene ${orig.chapterNumber} into 2 beats`, variant: 'info' });
  };

  const moveScene = (id: string, dir: -1 | 1) => {
    const idx = story.scenes.findIndex((s) => s.id === id);
    const targetIdx = idx + dir;
    if (idx === -1 || targetIdx < 0 || targetIdx >= story.scenes.length) return;
    const next = [...story.scenes];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    const renumbered = next.map((s, i) => ({ ...s, chapterNumber: i + 1 }));
    onStoryChange({ ...story, scenes: renumbered, updatedAt: Date.now() });
  };

  const handleCopyScript = async () => {
    const text = story.scenes
      .map(
        (s) =>
          `## Scene ${s.chapterNumber}: ${s.chapterTitle}\n[${s.expression} | ${s.backgroundPreset} | ${s.cameraMotion}]\n${s.narration}`
      )
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#f1f3f5]">
            Script &amp; Voiceover Editor
          </h1>
          <p className="mt-1 text-sm text-[#9098a9]">
            Edit scenes, generate spoken audio with OpenAI TTS, or upload your own MP3/WAV narration per scene.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-xs text-[#9098a9] tabular-nums">
            {story.scenes.length} scenes · {totalWords} words · {formatDurationLabel(totalSec)}
          </span>
          <button
            type="button"
            onClick={() => void handleCopyScript()}
            className="flex items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#141519] px-3 py-2 text-xs font-medium text-[#e4e4e7] hover:border-[#3f4048]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-white" strokeWidth={1.5} /> : <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />}
            {copied ? 'Copied' : 'Copy Script'}
          </button>
        </div>
      </div>

      {queueStatus.busy && queueStatus.message && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[#2e2f36] bg-[#141519] px-4 py-2.5 text-xs text-[#d4d4d8]">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#e4e4e7]" strokeWidth={1.5} />
          <span className="font-medium tabular-nums">{queueStatus.message}</span>
        </div>
      )}

      {/* Prompt Bar */}
      <div className="space-y-4 rounded-xl border border-[#26272c] bg-[#141519] p-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <label className="flex flex-col gap-1.5 lg:col-span-6">
            <span className="text-xs font-medium text-[#a1a1aa]">Video Title</span>
            <input
              type="text"
              value={story.title}
              title={story.title}
              onChange={(e) => onStoryChange({ ...story, title: e.target.value, updatedAt: Date.now() })}
              className="h-10 w-full rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 text-sm text-[#f4f4f5]"
            />
          </label>
          <label className="flex flex-col gap-1.5 lg:col-span-2">
            <span className="text-xs font-medium text-[#a1a1aa]">Hero Name</span>
            <input
              type="text"
              value={story.protagonistName}
              title={story.protagonistName}
              onChange={(e) =>
                onStoryChange({ ...story, protagonistName: e.target.value, updatedAt: Date.now() })
              }
              className="h-10 w-full rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 text-sm text-[#f4f4f5]"
            />
          </label>
          <div className="flex flex-col gap-1.5 lg:col-span-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#a1a1aa]">Target Length</span>
              <input
                type="number"
                min={1}
                max={180}
                value={story.lengthMinutes}
                onChange={(e) =>
                  onStoryChange({
                    ...story,
                    lengthMinutes: Math.max(1, Math.min(180, Number(e.target.value) || 1)),
                    updatedAt: Date.now(),
                  })
                }
                aria-label="Target length minutes"
                className="h-6 w-14 rounded border border-[#26272c] bg-[#0d0e11] px-1.5 font-mono text-[11px] text-[#e4e4e7] tabular-nums"
              />
            </div>
            <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0d0e11] p-1 sm:grid-cols-7">
              {DURATION_PRESETS.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  aria-pressed={story.lengthMinutes === preset.minutes}
                  onClick={() =>
                    onStoryChange({ ...story, lengthMinutes: preset.minutes, updatedAt: Date.now() })
                  }
                  className={`whitespace-nowrap rounded-md px-1 py-1.5 text-[11px] font-medium tabular-nums transition-colors ${
                    story.lengthMinutes === preset.minutes
                      ? 'bg-[#f4f4f5] text-[#0d0e11]'
                      : 'text-[#a1a1aa] hover:bg-[#1b1c21] hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {STORY_IDEA_SEEDS.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => onStoryChange({ ...story, title: idea, updatedAt: Date.now() })}
              className="rounded-md border border-[#26272c] bg-[#0d0e11] px-2.5 py-1 text-[11px] text-[#a1a1aa] hover:border-[#3f4048] hover:text-white"
            >
              {idea}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={generating || !story.title.trim()}
            onClick={() => void handleGenerateStory()}
            className="flex items-center gap-2 rounded-lg bg-[#f4f4f5] px-4 py-2.5 text-xs font-semibold text-[#0d0e11] hover:bg-white disabled:opacity-60"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : <Clapperboard className="h-4 w-4" strokeWidth={1.5} />}
            {isAiTextActive
              ? `Rewrite Script (${settings.activeTextProvider})`
              : 'Generate Free Blueprint Script'}
          </button>
          <button
            type="button"
            onClick={addScene}
            className="flex items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#1b1c21] px-3.5 py-2.5 text-xs font-medium text-[#e4e4e7] hover:border-[#3f4048]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
            Add Scene
          </button>

          {scriptToast && (
            <span className="flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-[#111915] px-2.5 py-1 text-xs font-medium text-emerald-300">
              <Check className="h-3.5 w-3.5 text-emerald-400" strokeWidth={1.5} />
              {scriptToast}
            </span>
          )}

          {errorMsg && (
            <span className="flex items-center gap-1.5 text-xs text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              {errorMsg}
            </span>
          )}
        </div>
      </div>

      {/* Scene List */}
      <div className="divide-y divide-[#26272c] rounded-xl border border-[#26272c] bg-[#141519]">
        {story.scenes.map((scene, sceneIdx) => (
          <div key={scene.id} className="space-y-3 p-5">
            <div className="space-y-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 font-mono text-xs font-semibold text-[#d4d4d8] tabular-nums">
                  {String(scene.chapterNumber).padStart(2, '0')}
                </span>
                <input
                  type="text"
                  value={scene.chapterTitle}
                  title={scene.chapterTitle}
                  onChange={(e) => updateScene(scene.id, { chapterTitle: e.target.value })}
                  className="min-w-0 flex-1 rounded px-1.5 py-0.5 font-display text-sm font-semibold text-[#f4f4f5] focus:bg-[#0d0e11]"
                />
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={sceneIdx === 0}
                    onClick={() => moveScene(scene.id, -1)}
                    aria-label={`Move scene ${scene.chapterNumber} up`}
                    title="Move Up"
                    className="studio-btn flex h-7 w-7 items-center justify-center rounded-md border border-[#26272c] bg-[#1b1c21] text-[#a1a1aa] hover:border-[#3f4048] hover:text-white disabled:opacity-30"
                  >
                    <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    disabled={sceneIdx === story.scenes.length - 1}
                    onClick={() => moveScene(scene.id, 1)}
                    aria-label={`Move scene ${scene.chapterNumber} down`}
                    title="Move Down"
                    className="studio-btn flex h-7 w-7 items-center justify-center rounded-md border border-[#26272c] bg-[#1b1c21] text-[#a1a1aa] hover:border-[#3f4048] hover:text-white disabled:opacity-30"
                  >
                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateScene(scene.id)}
                    aria-label={`Duplicate scene ${scene.chapterNumber}`}
                    title="Duplicate Beat"
                    className="studio-btn flex h-7 items-center gap-1 rounded-md border border-[#26272c] bg-[#1b1c21] px-2 text-[11px] font-medium text-[#d4d4d8] hover:border-[#3f4048] hover:text-white"
                  >
                    <CopyPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span className="hidden sm:inline">Duplicate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => splitScene(scene.id)}
                    aria-label={`Split scene ${scene.chapterNumber}`}
                    title="Split Beat into 2"
                    className="studio-btn flex h-7 items-center gap-1 rounded-md border border-[#26272c] bg-[#1b1c21] px-2 text-[11px] font-medium text-[#d4d4d8] hover:border-[#3f4048] hover:text-white"
                  >
                    <Scissors className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span className="hidden sm:inline">Split</span>
                  </button>
                  <button
                    type="button"
                    disabled={story.scenes.length <= 1}
                    onClick={() => removeScene(scene.id)}
                    aria-label={`Remove scene ${scene.chapterNumber}`}
                    title={`Remove Scene ${scene.chapterNumber}`}
                    className="studio-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#26272c] bg-[#1b1c21] text-[#a1a1aa] hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={scene.expression}
                  title={`Expression: ${EXPRESSION_PRESETS.find((e) => e.id === scene.expression)?.label ?? scene.expression}`}
                  onChange={(e) => handleSwapExpression(scene.id, e.target.value as ExpressionId)}
                  className="h-8 min-w-[106px] max-w-[138px] flex-1 rounded-md border border-[#2a2f3c] bg-[#0b0d11] px-2 text-xs text-[#e2e6ed]"
                >
                  {EXPRESSION_PRESETS.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.shortLabel}
                    </option>
                  ))}
                </select>

                {(() => {
                  const isVector =
                    scene.renderMode === 'vector-puppet' || story.visualRenderMode === 'vector-puppet';
                  const rooms = story.vectorRooms ?? [];
                  if (isVector && rooms.length > 0) {
                    const currentRoomId =
                      scene.locationId && rooms.some((r) => r.id === scene.locationId)
                        ? scene.locationId
                        : rooms[0].id;
                    const currentRoom = rooms.find((r) => r.id === currentRoomId) ?? rooms[0];
                    return (
                      <select
                        value={currentRoomId}
                        aria-label={`Scene ${scene.chapterNumber} room`}
                        title={`Room: ${currentRoom?.name || currentRoomId}`}
                        onChange={(e) => {
                          const nextRoom = rooms.find((r) => r.id === e.target.value);
                          if (!nextRoom) return;
                          updateScene(scene.id, {
                            locationId: nextRoom.id,
                            vectorRoomSvg: nextRoom.svgMarkup,
                            backgroundUrl: nextRoom.dataUrl,
                            spriteUrl: nextRoom.dataUrl,
                            spriteOpenUrl: nextRoom.dataUrl,
                            useVectorArt: true,
                          });
                        }}
                        className="h-8 min-w-[130px] max-w-[185px] flex-1 rounded-md border border-[#2a2f3c] bg-[#0b0d11] px-2 text-xs text-[#e2e6ed]"
                      >
                        {rooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            Room: {r.name}
                          </option>
                        ))}
                      </select>
                    );
                  }
                  return (
                    <select
                      value={scene.backgroundPreset}
                      title={`Background: ${BACKGROUND_PRESETS.find((b) => b.id === scene.backgroundPreset)?.name ?? scene.backgroundPreset}`}
                      onChange={(e) => {
                        const bgId = e.target.value;
                        updateScene(scene.id, {
                          backgroundPreset: bgId,
                          backgroundUrl: resolveBackgroundUrl(bgId),
                        });
                      }}
                      className="h-8 min-w-[140px] max-w-[205px] flex-1 rounded-md border border-[#2a2f3c] bg-[#0b0d11] px-2 text-xs text-[#e2e6ed]"
                    >
                      {BACKGROUND_PRESETS.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  );
                })()}

                {(scene.renderMode === 'vector-puppet' || story.visualRenderMode === 'vector-puppet') && (
                  <>
                    <select
                      value={scene.cameraFraming || 'medium'}
                      aria-label={`Scene ${scene.chapterNumber} camera framing`}
                      title="Camera Framing (synced with Timeline)"
                      onChange={(e) => {
                        const nextFraming = e.target.value as NonNullable<TimelineScene['cameraFraming']>;
                        updateScene(scene.id, {
                          cameraFraming: nextFraming,
                          cameraNote: `Vector Puppet (${nextFraming})`,
                        });
                      }}
                      className="h-8 min-w-[118px] max-w-[155px] flex-1 rounded-md border border-[#2a2f3c] bg-[#0b0d11] px-2 text-xs text-[#e2e6ed]"
                    >
                      {CAMERA_FRAMING_OPTIONS.map((f) => (
                        <option key={f.id} value={f.id}>
                          Cam: {f.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={scene.vectorPlacements?.[0]?.pose || 'standing'}
                      aria-label={`Scene ${scene.chapterNumber} puppet pose`}
                      title="Hero Puppet Pose (synced with Timeline)"
                      onChange={(e) => {
                        const nextPose = e.target.value as VectorCharacterPose;
                        const existing = scene.vectorPlacements ?? [];
                        const updated =
                          existing.length > 0
                            ? existing.map((p, idx) =>
                                idx === 0
                                  ? {
                                      ...p,
                                      pose: nextPose,
                                      lookAt: nextPose === 'walking' ? ('movement' as const) : p.lookAt,
                                    }
                                  : p
                              )
                            : [
                                {
                                  castId: story.vectorCast?.[0]?.id || 'hero',
                                  pose: nextPose,
                                  xPercent: 0,
                                  talking: true,
                                  expression: scene.expression,
                                },
                              ];
                        updateScene(scene.id, {
                          vectorPlacements: updated,
                          renderMode: 'vector-puppet',
                          useVectorArt: true,
                        });
                      }}
                      className="h-8 min-w-[115px] max-w-[155px] flex-1 rounded-md border border-[#2a2f3c] bg-[#0b0d11] px-2 text-xs text-[#e2e6ed]"
                    >
                      {VECTOR_POSE_OPTIONS.map((p) => (
                        <option key={p.id} value={p.id}>
                          Pose: {p.label}
                        </option>
                      ))}
                    </select>
                  </>
                )}

                <select
                  value={scene.characterMotion || 'stand-idle'}
                  title="Character Motion Path"
                  onChange={(e) => updateScene(scene.id, { characterMotion: e.target.value as CharacterMotionId })}
                  className="h-8 min-w-[125px] max-w-[160px] flex-1 rounded-md border border-[#2a2f3c] bg-[#0b0d11] px-2 text-xs text-[#e2e6ed]"
                >
                  {CHARACTER_MOTION_PRESETS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={regenSceneId === scene.id}
                  onClick={() => void handleRegenSceneArt(scene)}
                  title="1-click regenerate this single scene composition without rebuilding the video"
                  className="studio-btn flex h-8 shrink-0 items-center gap-1 rounded-md border border-[#26272c] bg-[#1b1c21] px-2 text-xs font-medium whitespace-nowrap text-[#d4d4d8] hover:border-[#3f4048] hover:text-white disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${regenSceneId === scene.id ? 'animate-spin' : ''}`} strokeWidth={1.5} />
                  {regenSceneId === scene.id ? 'Rolling...' : 'Regenerate Scene'}
                </button>

                <button
                  type="button"
                  onClick={() => void handleToggleMicRecord(scene.id)}
                  title={recordingSceneId === scene.id ? 'Stop microphone recording' : 'Record live mic voiceover'}
                  className={`studio-btn flex h-8 shrink-0 items-center gap-1 rounded-md border px-2 text-xs font-medium whitespace-nowrap ${
                    recordingSceneId === scene.id
                      ? 'border-red-500/70 bg-red-500/20 text-red-200'
                      : 'border-[#26272c] bg-[#1b1c21] text-[#d4d4d8] hover:border-[#3f4048]'
                  }`}
                >
                  {recordingSceneId === scene.id ? (
                    <Square className="h-3 w-3 fill-current" strokeWidth={1.5} />
                  ) : (
                    <Mic className="h-3.5 w-3.5 text-[#a1a1aa]" strokeWidth={1.5} />
                  )}
                  {recordingSceneId === scene.id ? 'Stop Rec' : 'Record'}
                </button>

                <button
                  type="button"
                  disabled={ttsSceneId === scene.id}
                  onClick={() => void handleSceneTts(scene)}
                  className="studio-btn flex h-8 shrink-0 items-center gap-1 rounded-md border border-[#26272c] bg-[#1b1c21] px-2 text-xs font-medium whitespace-nowrap text-[#e4e4e7] hover:border-[#3f4048]"
                >
                  {ttsSceneId === scene.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-[#a1a1aa]" strokeWidth={1.5} />
                  )}
                  {settings.openaiKey.trim() ? 'Gen MP3' : 'Speak'}
                </button>

                <button
                  type="button"
                  onClick={() => fileRefs.current[scene.id]?.click()}
                  title="Upload custom voiceover MP3 or WAV"
                  className="studio-btn flex h-8 shrink-0 items-center gap-1 rounded-md border border-[#26272c] bg-[#1b1c21] px-2 text-xs font-medium whitespace-nowrap text-[#d4d4d8] hover:border-[#3f4048]"
                >
                  <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
                  MP3
                </button>
                <input
                  ref={(el) => {
                    fileRefs.current[scene.id] = el;
                  }}
                  type="file"
                  accept="audio/*"
                  onChange={(e) => handleUploadAudio(scene.id, e.target.files?.[0])}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => onPreviewScene(scene)}
                  className="studio-btn flex h-8 shrink-0 items-center gap-1 rounded-md bg-[#f4f4f5] px-2.5 text-xs font-semibold whitespace-nowrap text-[#0d0e11] hover:bg-white"
                >
                  <Play className="h-3 w-3 fill-current" strokeWidth={1.5} />
                  Timeline
                </button>
              </div>
            </div>

            <AutoResizeTextarea
              ariaLabel={`Scene ${scene.chapterNumber} narration`}
              value={scene.narration}
              onChange={(val) =>
                updateScene(scene.id, {
                  narration: val,
                  durationSec: estimateSceneDuration(val),
                })
              }
            />

            {scene.audioUrl && (
              <div className="flex items-center gap-3 rounded-lg bg-[#0d0e11] px-3 py-1.5">
                <span className="text-[11px] font-medium text-[#d4d4d8]">Audio attached</span>
                <audio controls src={scene.audioUrl} className="h-7 flex-1" />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
