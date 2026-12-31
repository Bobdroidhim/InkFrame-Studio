import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  BACKGROUND_PRESETS,
  EXPRESSION_PRESETS,
  NARRATOR_PRESETS,
  STORY_IDEA_SEEDS,
  estimateSceneDuration,
  resolveBackgroundUrl,
} from '../lib/constants';
import {
  ApiSettings,
  AvatarConfig,
  ExpressionId,
  StoryProject,
  TimelineScene,
} from '../types/studio';
import {
  buildLocalStoryBlueprint,
  extractScenesFromAIResponse,
  generateOpenAITTS,
  generateTextWithProvider,
} from '../lib/providers';
import { exportAvatarDataUrl } from '../lib/avatarRenderer';

interface TabStoryWriterProps {
  settings: ApiSettings;
  story: StoryProject;
  avatarConfig: AvatarConfig;
  onStoryChange: (next: StoryProject) => void;
  onPreviewScene: (scene: TimelineScene) => void;
  onOpenApiKeys: () => void;
}

export function TabStoryWriter({
  settings,
  story,
  avatarConfig,
  onStoryChange,
  onPreviewScene,
  onOpenApiKeys,
}: TabStoryWriterProps) {
  const [generating, setGenerating] = useState(false);
  const [ttsSceneId, setTtsSceneId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const isAiTextActive = !settings.freeBrowserMode && settings.activeTextProvider !== 'browser';
  const totalWords = story.scenes.reduce(
    (sum, s) => sum + s.narration.trim().split(/\s+/).filter(Boolean).length,
    0
  );
  const totalSec = Math.round(story.scenes.reduce((sum, s) => sum + Math.max(1, s.durationSec), 0));

  const handleGenerateStory = async () => {
    setGenerating(true);
    setErrorMsg(null);
    try {
      if (!isAiTextActive) {
        const scenes = buildLocalStoryBlueprint(
          story.title,
          story.protagonistName,
          story.lengthMinutes,
          avatarConfig
        );
        onStoryChange({ ...story, scenes, updatedAt: Date.now() });
        return;
      }

      const chapterCount =
        story.lengthMinutes === 1 ? 4 : story.lengthMinutes === 5 ? 6 : story.lengthMinutes === 10 ? 7 : 9;
      const validBgIds = BACKGROUND_PRESETS.map((b) => b.id).join(', ');
      const validExprs = EXPRESSION_PRESETS.map((e) => e.id).join(', ');

      const systemPrompt = `You are a YouTube 2D storytime animator writing gripping second-person ("You...") "What If..." scripts. Return ONLY a valid JSON array of scenes. Each item: {"chapterNumber":1,"chapterTitle":"...","narration":"2nd-person spoken paragraph","expression": one of [${validExprs}],"backgroundPreset": one of [${validBgIds}],"cameraMotion": one of ["static","zoom-in","shake","pan-left","pan-right"],"cameraNote":"Short staging note"}`;

      const raw = await generateTextWithProvider(
        settings,
        systemPrompt,
        `Write a ${story.lengthMinutes}-minute story for "${story.title}". Protagonist: "${
          story.protagonistName || 'Kai'
        }". Create exactly ${chapterCount} scenes.`
      );
      const parsed = extractScenesFromAIResponse(raw, avatarConfig);
      onStoryChange({ ...story, scenes: parsed, updatedAt: Date.now() });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Story generation failed.');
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
    const closed = exportAvatarDataUrl(
      { ...avatarConfig, expression: expr, backgroundMode: 'transparent' },
      768,
      { mouthOpen: false }
    );
    const open = exportAvatarDataUrl(
      { ...avatarConfig, expression: expr, backgroundMode: 'transparent' },
      768,
      { mouthOpen: true }
    );
    updateScene(sceneId, { expression: expr, spriteUrl: closed, spriteOpenUrl: open });
  };

  const handleSceneTts = async (scene: TimelineScene) => {
    if (!settings.openaiKey.trim()) {
      // Preview using browser neural voice immediately if no key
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

  const addScene = () => {
    const nextNum = story.scenes.length + 1;
    const closed = exportAvatarDataUrl(
      { ...avatarConfig, expression: 'talking', backgroundMode: 'transparent' },
      768,
      { mouthOpen: false }
    );
    const open = exportAvatarDataUrl(
      { ...avatarConfig, expression: 'talking', backgroundMode: 'transparent' },
      768,
      { mouthOpen: true }
    );
    const narration = 'You pause at the edge of the hallway as every sound fades away...';
    const newScene: TimelineScene = {
      id: `scene-${Date.now()}`,
      chapterNumber: nextNum,
      chapterTitle: `New Scene ${nextNum}`,
      narration,
      expression: 'talking',
      backgroundPreset: 'night-rooftop',
      backgroundUrl: resolveBackgroundUrl('night-rooftop'),
      spriteUrl: closed,
      spriteOpenUrl: open,
      durationSec: estimateSceneDuration(narration),
      cameraMotion: 'zoom-in',
      characterX: 0,
      characterScale: 0.92,
      flipHorizontal: false,
      lipSync: true,
      cameraNote: 'Medium hold',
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
            {story.scenes.length} scenes · {totalWords} words · {totalSec}s
          </span>
          <button
            type="button"
            onClick={() => void handleCopyScript()}
            className="flex items-center gap-1.5 rounded-lg border border-[#2c313d] bg-[#161922] px-3 py-2 text-xs font-medium text-[#e2e6ed] hover:border-[#495164]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#f59e0b]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy Script'}
          </button>
        </div>
      </div>

      {/* Prompt Bar */}
      <div className="space-y-4 rounded-xl border border-[#242833] bg-[#12141a] p-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <label className="flex flex-col gap-1.5 lg:col-span-6">
            <span className="text-xs font-medium text-[#c5cbd6]">Video Title</span>
            <input
              type="text"
              value={story.title}
              onChange={(e) => onStoryChange({ ...story, title: e.target.value, updatedAt: Date.now() })}
              className="h-10 rounded-lg border border-[#2c313d] bg-[#0b0d11] px-3 text-sm text-[#f1f3f5]"
            />
          </label>
          <label className="flex flex-col gap-1.5 lg:col-span-2">
            <span className="text-xs font-medium text-[#c5cbd6]">Hero Name</span>
            <input
              type="text"
              value={story.protagonistName}
              onChange={(e) =>
                onStoryChange({ ...story, protagonistName: e.target.value, updatedAt: Date.now() })
              }
              className="h-10 rounded-lg border border-[#2c313d] bg-[#0b0d11] px-3 text-sm text-[#f1f3f5]"
            />
          </label>
          <div className="flex flex-col gap-1.5 lg:col-span-4">
            <span className="text-xs font-medium text-[#c5cbd6]">Target Length</span>
            <div className="grid h-10 grid-cols-4 gap-1 rounded-lg bg-[#0b0d11] p-1">
              {([1, 5, 10, 20] as const).map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() =>
                    onStoryChange({ ...story, lengthMinutes: len, updatedAt: Date.now() })
                  }
                  className={`rounded-md text-xs font-medium tabular-nums ${
                    story.lengthMinutes === len
                      ? 'bg-[#252a36] text-[#fcd34d]'
                      : 'text-[#8891a2] hover:text-white'
                  }`}
                >
                  {len}m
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
              className="rounded-md border border-[#262b36] bg-[#0c0e13] px-2.5 py-1 text-[11px] text-[#b0b7c4] hover:border-[#f59e0b]/60 hover:text-white"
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
            className="flex items-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2.5 text-xs font-semibold text-[#0c0d10] hover:bg-[#fbbf24] disabled:opacity-60"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {isAiTextActive
              ? `Rewrite Script (${settings.activeTextProvider})`
              : 'Generate Free Blueprint Script'}
          </button>
          <button
            type="button"
            onClick={addScene}
            className="flex items-center gap-1.5 rounded-lg border border-[#2c313d] bg-[#161922] px-3.5 py-2.5 text-xs font-medium text-[#e2e6ed] hover:border-[#495164]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Scene
          </button>
          {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
        </div>
      </div>

      {/* Scene List */}
      <div className="divide-y divide-[#20242e] rounded-xl border border-[#242833] bg-[#12141a]">
        {story.scenes.map((scene) => (
          <div key={scene.id} className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-[#f59e0b] tabular-nums">
                  {String(scene.chapterNumber).padStart(2, '0')}
                </span>
                <input
                  type="text"
                  value={scene.chapterTitle}
                  onChange={(e) => updateScene(scene.id, { chapterTitle: e.target.value })}
                  className="min-w-0 flex-1 bg-transparent font-display text-sm font-semibold text-[#f1f3f5] focus:rounded focus:bg-[#0b0d11] focus:px-2"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={scene.expression}
                  onChange={(e) => handleSwapExpression(scene.id, e.target.value as ExpressionId)}
                  className="h-8 rounded-md border border-[#2a2f3c] bg-[#0b0d11] px-2 text-xs text-[#e2e6ed]"
                >
                  {EXPRESSION_PRESETS.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.shortLabel}
                    </option>
                  ))}
                </select>

                <select
                  value={scene.backgroundPreset}
                  onChange={(e) => {
                    const bgId = e.target.value;
                    updateScene(scene.id, {
                      backgroundPreset: bgId,
                      backgroundUrl: resolveBackgroundUrl(bgId),
                    });
                  }}
                  className="h-8 rounded-md border border-[#2a2f3c] bg-[#0b0d11] px-2 text-xs text-[#e2e6ed]"
                >
                  {BACKGROUND_PRESETS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={ttsSceneId === scene.id}
                  onClick={() => void handleSceneTts(scene)}
                  className="flex h-8 items-center gap-1 rounded-md border border-[#2a2f3c] bg-[#181c25] px-2.5 text-xs font-medium text-[#e2e6ed] hover:border-[#f59e0b]"
                >
                  {ttsSceneId === scene.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-[#f59e0b]" />
                  )}
                  {settings.openaiKey.trim() ? 'Gen MP3' : 'Speak'}
                </button>

                <button
                  type="button"
                  onClick={() => fileRefs.current[scene.id]?.click()}
                  title="Upload custom voiceover MP3 or WAV"
                  className="flex h-8 items-center gap-1 rounded-md border border-[#2a2f3c] bg-[#181c25] px-2.5 text-xs font-medium text-[#c5cbd6] hover:border-[#495164]"
                >
                  <Upload className="h-3.5 w-3.5" />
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
                  className="flex h-8 items-center gap-1 rounded-md bg-[#f59e0b] px-2.5 text-xs font-semibold text-[#0c0d10] hover:bg-[#fbbf24]"
                >
                  <Play className="h-3 w-3 fill-current" />
                  Timeline
                </button>

                <button
                  type="button"
                  disabled={story.scenes.length <= 1}
                  onClick={() => removeScene(scene.id)}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-[#767f91] hover:bg-[#1d212b] hover:text-red-300 disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <textarea
              rows={2}
              value={scene.narration}
              onChange={(e) =>
                updateScene(scene.id, {
                  narration: e.target.value,
                  durationSec: estimateSceneDuration(e.target.value),
                })
              }
              className="w-full resize-y rounded-lg border border-[#212530] bg-[#0b0d11] p-3 text-sm leading-relaxed text-[#e6e9ef]"
            />

            {scene.audioUrl && (
              <div className="flex items-center gap-3 rounded-lg bg-[#0b0d11] px-3 py-1.5">
                <span className="text-[11px] font-medium text-violet-300">Audio attached</span>
                <audio controls src={scene.audioUrl} className="h-7 flex-1" />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
