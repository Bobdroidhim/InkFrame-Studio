import { useState } from 'react';
import { Download, Loader2, Lock, MonitorPlay, Plus, Sparkles } from 'lucide-react';
import {
  ART_STYLE_LOCK,
  BACKGROUND_PRESETS,
  buildBackgroundPrompt,
} from '../lib/constants';
import { ApiSettings, BackgroundPreset, StudioAsset } from '../types/studio';
import {
  generateImageWithProvider,
  isQuotaOrLimitZeroError,
  shouldUseTextOnlyFreeTier,
} from '../lib/providers';
import { exportBackgroundDataUrl } from '../lib/backgroundRenderer';

interface TabBackgroundGeneratorProps {
  settings: ApiSettings;
  onSaveAsset: (asset: StudioAsset) => void;
  onSendBackgroundToStage: (url: string, label: string) => void;
  onOpenApiKeys: () => void;
}

const MOOD_OPTIONS = [
  'Night navy & warm window glow',
  'Warm afternoon sunlight',
  'Dusk lavender & muted peach',
  'Stormy charcoal & crisp white',
  'Desaturated indie drama slate',
  'Golden hour amber & indigo',
];

export function TabBackgroundGenerator({
  settings,
  onSaveAsset,
  onSendBackgroundToStage,
  onOpenApiKeys,
}: TabBackgroundGeneratorProps) {
  const [selectedPreset, setSelectedPreset] = useState<BackgroundPreset>(BACKGROUND_PRESETS[0]);
  const [customPrompt, setCustomPrompt] = useState(BACKGROUND_PRESETS[0].promptDetail);
  const [mood, setMood] = useState(MOOD_OPTIONS[0]);
  const [previewUrl, setPreviewUrl] = useState<string>(
    () =>
      exportBackgroundDataUrl(BACKGROUND_PRESETS[0].id, 1280, 720) ||
      BACKGROUND_PRESETS[0].starterImage ||
      ''
  );
  const [previewTitle, setPreviewTitle] = useState<string>(BACKGROUND_PRESETS[0].name);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const isAiImageActive = !settings.freeBrowserMode && settings.activeImageProvider !== 'browser';

  const handleSelectPreset = (preset: BackgroundPreset) => {
    setSelectedPreset(preset);
    setCustomPrompt(preset.promptDetail);
    setPreviewTitle(preset.name);
    const vectorBg = exportBackgroundDataUrl(preset.id, 1280, 720);
    setPreviewUrl(vectorBg || preset.starterImage || '');
    setErrorMsg(null);
  };

  const handleGenerate = async () => {
    if (!isAiImageActive || shouldUseTextOnlyFreeTier(settings)) {
      const vectorBg = exportBackgroundDataUrl(selectedPreset.id, 1280, 720);
      if (vectorBg) {
        setPreviewUrl(vectorBg);
        onSaveAsset({
          id: `bg-vec-${Date.now()}`,
          type: 'background',
          name: selectedPreset.name,
          url: vectorBg,
          prompt: customPrompt,
          source: 'canvas',
          createdAt: Date.now(),
        });
        onSendBackgroundToStage(vectorBg, selectedPreset.name);
        setToast('Rendered layered 2D vector background');
        setTimeout(() => setToast(null), 2200);
      } else {
        onOpenApiKeys();
      }
      return;
    }
    setGenerating(true);
    setErrorMsg(null);
    try {
      const fullPrompt = buildBackgroundPrompt(customPrompt, mood);
      const imageUrl = await generateImageWithProvider(settings, fullPrompt, {
        aspectRatio: '16:9',
      });
      setPreviewUrl(imageUrl);
      const name = selectedPreset.name || 'Custom Background';
      setPreviewTitle(name);
      onSaveAsset({
        id: `bg-ai-${Date.now()}`,
        type: 'background',
        name,
        url: imageUrl,
        prompt: fullPrompt,
        source: 'ai',
        createdAt: Date.now(),
      });
      onSendBackgroundToStage(imageUrl, name);
      setToast('Saved 16:9 background to gallery & stage');
      setTimeout(() => setToast(null), 2200);
    } catch (err) {
      if (isQuotaOrLimitZeroError(err)) {
        const vectorBg = exportBackgroundDataUrl(selectedPreset.id, 1280, 720);
        if (vectorBg) {
          setPreviewUrl(vectorBg);
          onSaveAsset({
            id: `bg-vec-${Date.now()}`,
            type: 'background',
            name: selectedPreset.name,
            url: vectorBg,
            prompt: customPrompt,
            source: 'canvas',
            createdAt: Date.now(),
          });
          onSendBackgroundToStage(vectorBg, selectedPreset.name);
          setToast('Rendered with Pro 2D Vector Engine');
          setTimeout(() => setToast(null), 2200);
        }
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Background generation failed.');
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = async () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `bg-${previewTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleSaveCurrentToStage = () => {
    if (!previewUrl) return;
    onSendBackgroundToStage(previewUrl, previewTitle);
    setToast('Loaded background onto stage');
    setTimeout(() => setToast(null), 2000);
  };

  const handleAddCopyToGallery = () => {
    if (!previewUrl) return;
    onSaveAsset({
      id: `bg-${Date.now()}`,
      type: 'background',
      name: previewTitle,
      url: previewUrl,
      prompt: buildBackgroundPrompt(customPrompt, mood),
      source: 'starter',
      createdAt: Date.now(),
    });
    setToast('Added to Asset Gallery');
    setTimeout(() => setToast(null), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#f1f3f5]">
            2D Cartoon Background Generator
          </h1>
          <p className="mt-1 text-sm text-[#9098a9]">
            Create matching 16:9 widescreen layouts with the exact same flat ink outline style as your sprites.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSaveCurrentToStage}
            disabled={!previewUrl}
            className="flex items-center gap-2 rounded-lg border border-[#2c313d] bg-[#181b22] px-3.5 py-2 text-xs font-medium text-[#e2e6ed] whitespace-nowrap transition-colors hover:border-[#434a5c] disabled:opacity-40"
          >
            <MonitorPlay className="h-3.5 w-3.5" />
            Use on Stage
          </button>
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={!previewUrl}
            className="flex items-center gap-2 rounded-lg border border-[#2c313d] bg-[#181b22] px-3.5 py-2 text-xs font-medium text-[#e2e6ed] whitespace-nowrap transition-colors hover:border-[#434a5c] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Download 16:9
          </button>
        </div>
      </div>

      {/* Widescreen 16:9 Preview Canvas */}
      <div className="overflow-hidden rounded-xl border border-[#272b35] bg-[#14161b]">
        <div className="relative aspect-video w-full bg-[#0e1015]">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`16:9 2D cartoon background: ${previewTitle}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
              <p className="text-sm font-medium text-[#d4dae4]">
                No starter preview rendered for {selectedPreset.name} yet
              </p>
              <p className="max-w-md text-xs text-[#8891a2]">
                Generate this 16:9 backdrop with your connected image API key, or choose one of the 4 included flat-2D starter backdrops below.
              </p>
            </div>
          )}

          {previewUrl && (
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/80 via-black/30 to-transparent px-4 pb-3 pt-10">
              <div>
                <p className="font-display text-sm font-semibold text-white">{previewTitle}</p>
                <p className="text-xs text-[#c5cbd6]">16:9 Widescreen · Flat 2D Vector Style</p>
              </div>
              <button
                type="button"
                onClick={handleAddCopyToGallery}
                className="flex items-center gap-1.5 rounded-md border border-white/20 bg-black/60 px-2.5 py-1.5 text-xs font-medium text-white backdrop-blur-xs hover:bg-black/80"
              >
                <Plus className="h-3.5 w-3.5" />
                Save
              </button>
            </div>
          )}

          {generating && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0c0d10]/80 backdrop-blur-xs">
              <Loader2 className="h-8 w-8 animate-spin text-[#f59e0b]" />
              <p className="text-sm font-medium text-[#f1f3f5]">
                Drawing 16:9 background...
              </p>
            </div>
          )}

          {toast && (
            <div className="absolute left-1/2 top-3 -translate-x-1/2 rounded-md border border-[#f59e0b]/40 bg-[#0c0d10]/90 px-3 py-1.5 text-xs font-medium text-[#fcd34d]">
              {toast}
            </div>
          )}
        </div>
      </div>

      {/* Controls Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Preset Selector Grid */}
        <div className="space-y-3 xl:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#f1f3f5]">Scene Presets</h2>
            <span className="text-xs text-[#8891a2]">4 included · 4 prompt templates</span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {BACKGROUND_PRESETS.map((preset) => {
              const active = selectedPreset.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={`group overflow-hidden rounded-lg border text-left transition-colors ${
                    active
                      ? 'border-[#f59e0b] bg-[#1a1d24]'
                      : 'border-[#272b35] bg-[#14161b] hover:border-[#3e4556]'
                  }`}
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-[#0e1015]">
                    {preset.starterImage ? (
                      <img
                        src={preset.starterImage}
                        alt={preset.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col justify-end p-2">
                        <div className="flex h-5 w-full overflow-hidden rounded-sm border border-black/40">
                          {preset.swatches.map((hex) => (
                            <div
                              key={hex}
                              className="h-full flex-1"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="truncate text-xs font-semibold text-[#f1f3f5]">{preset.name}</p>
                    <p className="truncate text-[11px] text-[#8891a2]">{preset.mood}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Prompt Editor & Style Lock */}
        <div className="space-y-4 xl:col-span-5">
          <div className="space-y-3 rounded-xl border border-[#272b35] bg-[#14161b] p-4">
            <h2 className="text-sm font-semibold text-[#f1f3f5]">Scene Details &amp; Palette</h2>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-[#b0b7c4]">Background Description</span>
              <textarea
                rows={4}
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Describe the environment, perspective, and simple background props..."
                className="w-full resize-none rounded-lg border border-[#2c313d] bg-[#0e1015] p-3 text-xs leading-relaxed text-[#f1f3f5] placeholder-[#555d6e]"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-[#b0b7c4]">Flat Color Mood</span>
              <select
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                className="h-10 rounded-lg border border-[#2c313d] bg-[#0e1015] px-3 text-xs text-[#f1f3f5]"
              >
                {MOOD_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={generating || !customPrompt.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2.5 text-xs font-semibold text-[#0c0d10] transition-colors hover:bg-[#fbbf24] disabled:opacity-60"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {isAiImageActive && !shouldUseTextOnlyFreeTier(settings)
                ? `Generate 16:9 Background (${settings.activeImageProvider})`
                : 'Render Layered 2D Background'}
            </button>

            {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
          </div>

          <div className="rounded-xl border border-[#272b35] bg-[#12141a] p-4">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-[#fcd34d]">
              <Lock className="h-3.5 w-3.5" />
              Style Lock Active (Matches Character Sprites)
            </div>
            <p className="font-mono text-[11px] leading-relaxed text-[#9098a9]">
              {ART_STYLE_LOCK}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
