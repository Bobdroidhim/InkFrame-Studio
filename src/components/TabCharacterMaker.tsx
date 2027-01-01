import { DragEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Dices,
  Download,
  FlipHorizontal2,
  Layers,
  Loader2,
  Lock,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ACCENT_COLORS,
  ART_STYLE_LOCK,
  EXPRESSION_PRESETS,
  EYE_COLORS,
  HAIR_COLORS,
  OUTFIT_COLORS,
  buildRandomAvatarConfig,
  resolveBackgroundUrl,
} from '../lib/constants';
import {
  AccessoryStyle,
  ApiSettings,
  AvatarConfig,
  ExpressionId,
  HairStyle,
  OutfitStyle,
  SpriteBackgroundMode,
  StudioAsset,
} from '../types/studio';
import {
  PollinationsQueueStatus,
  buildAnimeCharacterPortraitPrompt,
  buildCharacterAnchor,
  resolvePreloadedAnimeImage,
  subscribePollinationsQueue,
} from '../lib/animeImageEngine';
import {
  generateImageWithProvider,
  isQuotaOrLimitZeroError,
  shouldUseTextOnlyFreeTier,
} from '../lib/providers';

import { AnimeHeroSprite, renderHeroSpriteToDataUrl } from './AnimeHeroSprite';
import { StudioImage } from './StudioImage';
import type { ToastVariant } from './ToastHost';

interface TabCharacterMakerProps {
  settings: ApiSettings;
  avatarConfig: AvatarConfig;
  heroName: string;
  seed: number;
  characterAnchor: string;
  onHeroNameChange: (name: string) => void;
  onSeedChange: (seed: number) => void;
  onCharacterAnchorChange: (anchor: string) => void;
  onAvatarChange: (next: AvatarConfig) => void;
  referenceImage: string | null;
  onReferenceChange: (dataUrl: string | null) => void;
  onSaveAsset: (asset: StudioAsset) => void;
  onSendToStage: (spriteUrl: string, label: string) => void;
  onOpenApiKeys: () => void;
  onToast?: (toast: { title: string; detail?: string; variant?: ToastVariant }) => void;
}

export function TabCharacterMaker({
  settings,
  avatarConfig,
  heroName,
  seed,
  characterAnchor,
  onHeroNameChange,
  onSeedChange,
  onCharacterAnchorChange,
  onAvatarChange,
  referenceImage,
  onReferenceChange,
  onSaveAsset,
  onSendToStage,
  onToast,
}: TabCharacterMakerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const spriteStageRef = useRef<HTMLDivElement | null>(null);
  const [customPose, setCustomPose] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [aiPortraitUrl, setAiPortraitUrl] = useState<string | null>(null);
  const [previewLayer, setPreviewLayer] = useState<'sprite' | 'ai'>('sprite');
  const [queueStatus, setQueueStatus] = useState<PollinationsQueueStatus>({
    busy: false,
    waitingSec: 0,
    rateLimited: false,
    message: null,
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  useEffect(() => {
    return subscribePollinationsQueue(setQueueStatus);
  }, []);

  const isPaidAiActive =
    !settings.freeBrowserMode &&
    settings.activeImageProvider !== 'browser' &&
    !shouldUseTextOnlyFreeTier(settings);

  const activeExpression =
    EXPRESSION_PRESETS.find((e) => e.id === avatarConfig.expression) ?? EXPRESSION_PRESETS[0];

  const effectiveAnchor =
    characterAnchor.trim() || buildCharacterAnchor(avatarConfig, heroName);

  const showNotice = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 2200);
  };

  const updateAvatar = (patch: Partial<AvatarConfig>) => {
    const next = { ...avatarConfig, ...patch };
    onAvatarChange(next);
    onCharacterAnchorChange(buildCharacterAnchor(next, heroName));
  };

  const handleFile = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please upload a PNG, JPG, or WebP character image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onReferenceChange(reader.result);
        setErrorMsg(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    handleFile(e.dataTransfer.files?.[0]);
  };

  const handleGenerateAnimePortrait = async () => {
    setGenerating(true);
    setErrorMsg(null);
    const prompt = buildAnimeCharacterPortraitPrompt({
      characterAnchor: effectiveAnchor,
      expression: avatarConfig.expression,
      customPose,
      backgroundMode: avatarConfig.backgroundMode,
    });
    try {
      let imageUrl = '';
      if (isPaidAiActive) {
        try {
          imageUrl = await generateImageWithProvider(settings, prompt, {
            aspectRatio: '1:1',
            referenceImageDataUrl: referenceImage,
          });
        } catch (err) {
          if (!isQuotaOrLimitZeroError(err)) {
            throw err;
          }
        }
      }

      if (!imageUrl) {
        const resolved = await resolvePreloadedAnimeImage(
          prompt,
          seed,
          resolveBackgroundUrl('night-rooftop'),
          {
            width: 1024,
            height: 1024,
            allowSolidBg: avatarConfig.backgroundMode !== 'dark-sky',
            onQueueStatus: setQueueStatus,
          }
        );

        if (resolved.isFallback && resolved.rateLimited) {
          const msg =
            resolved.notice ||
            'Pollinations free tier is limited to 1 image per 45 seconds. Please wait for the cooldown before retrying.';
          setErrorMsg(msg);
          onToast?.({ title: 'Image cooldown active', detail: msg, variant: 'warning' });
          return;
        }
        imageUrl = resolved.url;
      }

      setAiPortraitUrl(imageUrl);
      setPreviewLayer('ai');
      const label = `Anime · ${activeExpression.shortLabel}`;
      onSaveAsset({
        id: `sprite-anime-${Date.now()}`,
        type: 'sprite',
        name: label,
        url: imageUrl,
        expression: avatarConfig.expression,
        backgroundMode: avatarConfig.backgroundMode,
        prompt,
        source: 'ai',
        createdAt: Date.now(),
      });
      showNotice('Generated & saved 2D anime portrait');
      onToast?.({ title: 'Generated 2D anime portrait', detail: label, variant: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Anime portrait generation failed.';
      setErrorMsg(msg);
      onToast?.({ title: 'Portrait generation failed', detail: msg, variant: 'error' });
    } finally {
      setGenerating(false);
    }
  };

  const captureSpritePng = async (bgMode: SpriteBackgroundMode): Promise<string> => {
    if (previewLayer === 'ai' && aiPortraitUrl) return aiPortraitUrl;
    const svg = spriteStageRef.current?.querySelector('svg') ?? null;
    return renderHeroSpriteToDataUrl(svg, { backgroundMode: bgMode, size: 768 });
  };

  const handleSaveCurrentSprite = async () => {
    const label = customPose.trim()
      ? `${activeExpression.shortLabel} · Custom`
      : `Anime · ${activeExpression.shortLabel}`;
    const captured = await captureSpritePng('transparent');
    if (!captured) return;
    onSaveAsset({
      id: `sprite-${Date.now()}`,
      type: 'sprite',
      name: label,
      url: captured,
      expression: avatarConfig.expression,
      backgroundMode: 'transparent',
      prompt: effectiveAnchor,
      source: previewLayer === 'ai' ? 'ai' : 'canvas',
      createdAt: Date.now(),
    });
    onSendToStage(captured, label);
    showNotice('Saved anime portrait to gallery & stage');
    onToast?.({ title: 'Sent sprite to stage', detail: label, variant: 'success' });
  };

  const handleDownloadPng = async () => {
    const captured = await captureSpritePng(avatarConfig.backgroundMode);
    if (!captured) return;
    const link = document.createElement('a');
    link.href = captured;
    link.download = `anime-${(heroName || 'hero').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${avatarConfig.expression}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    onToast?.({ title: 'Downloaded character PNG', variant: 'success' });
  };

  const handleRandomize = () => {
    const next = buildRandomAvatarConfig(avatarConfig);
    onSeedChange(Math.floor(Math.random() * 899999) + 100000);
    onAvatarChange(next);
    onCharacterAnchorChange(buildCharacterAnchor(next, heroName));
  };

  const previewBgClass =
    avatarConfig.backgroundMode === 'transparent'
      ? 'checkerboard-bg'
      : avatarConfig.backgroundMode === 'chroma'
      ? 'bg-[#00FF00]'
      : 'bg-gradient-to-b from-[#070c1a] via-[#101935] to-[#1a2240]';

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#f1f3f5]">
            2D Anime Character &amp; Anchor Studio
          </h1>
          <p className="mt-1 text-sm text-[#9098a9]">
            Lock one consistent protagonist description and seed across Auto-Studio, Character, Script, and Timeline.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRandomize}
            className="studio-btn flex items-center gap-2 rounded-lg border border-[#26272c] bg-[#141519] px-3.5 py-2 text-xs font-medium text-[#e4e4e7] whitespace-nowrap hover:border-[#3f4048]"
          >
            <Dices className="h-3.5 w-3.5 text-[#a1a1aa]" strokeWidth={1.5} />
            Randomize
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            className="studio-btn flex items-center gap-2 rounded-lg border border-[#26272c] bg-[#141519] px-3.5 py-2 text-xs font-medium text-[#e4e4e7] whitespace-nowrap hover:border-[#3f4048]"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            Download PNG
          </button>
          <button
            type="button"
            onClick={() => void handleSaveCurrentSprite()}
            className="studio-btn flex items-center gap-2 rounded-lg bg-[#f4f4f5] px-4 py-2 text-xs font-semibold text-[#0d0e11] whitespace-nowrap hover:bg-white"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            Send to Stage
          </button>
        </div>
      </div>

      {queueStatus.busy && queueStatus.message && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[#2e2f36] bg-[#141519] px-4 py-2.5 text-xs text-[#d4d4d8]">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#e4e4e7]" strokeWidth={1.5} />
          <span className="font-medium tabular-nums">{queueStatus.message}</span>
        </div>
      )}

      {/* Main Two-Column Studio Bench */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Left: Live Anime Portrait Stage + Reference Uploader */}
        <div className="space-y-4 xl:col-span-6">
          <div className="overflow-hidden rounded-xl border border-[#272b35] bg-[#14161b]">
            <div
              ref={spriteStageRef}
              className={`relative flex aspect-square w-full items-center justify-center overflow-hidden transition-colors duration-200 ${previewBgClass}`}
            >
              {/* Dark Sky Decorative Crescent & Stars */}
              {avatarConfig.backgroundMode === 'dark-sky' && previewLayer === 'sprite' && (
                <svg
                  viewBox="0 0 400 400"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full opacity-75"
                >
                  <circle cx="318" cy="74" r="24" fill="#fde68a" opacity="0.22" />
                  <circle cx="318" cy="74" r="16" fill="#fef3c7" opacity="0.72" />
                  <circle cx="64" cy="58" r="1.8" fill="#ffffff" />
                  <circle cx="114" cy="96" r="1.2" fill="#cbd5e1" />
                  <circle cx="212" cy="48" r="1.6" fill="#fef08a" />
                  <circle cx="256" cy="110" r="1.1" fill="#ffffff" />
                  <circle cx="88" cy="160" r="1.4" fill="#bae6fd" />
                  <circle cx="348" cy="158" r="1.4" fill="#ffffff" />
                </svg>
              )}

              {previewLayer === 'ai' && aiPortraitUrl ? (
                <StudioImage
                  src={aiPortraitUrl}
                  alt={`AI 2D anime portrait - ${activeExpression.label}`}
                  crossOrigin="anonymous"
                  referrerPolicy="no-referrer"
                  className={`h-full w-full object-cover transition-transform duration-300 ${
                    avatarConfig.flipHorizontal ? '-scale-x-100' : ''
                  }`}
                />
              ) : (
                <div className="relative z-[1] flex h-full w-full items-end justify-center pt-4">
                  <AnimeHeroSprite
                    avatarConfig={avatarConfig}
                    godModeAura={avatarConfig.expression === 'god-mode'}
                    className="h-[92%] w-[92%] drop-shadow-[0_10px_20px_rgba(0,0,0,0.45)] transition-transform duration-200"
                  />
                </div>
              )}

              {aiPortraitUrl && (
                <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1 rounded-md border border-white/15 bg-black/80 p-0.5">
                  <button
                    type="button"
                    aria-pressed={previewLayer === 'sprite'}
                    onClick={() => setPreviewLayer('sprite')}
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      previewLayer === 'sprite' ? 'bg-[#f4f4f5] text-[#0d0e11]' : 'text-[#a1a1aa]'
                    }`}
                  >
                    2D Sprite
                  </button>
                  <button
                    type="button"
                    aria-pressed={previewLayer === 'ai'}
                    onClick={() => setPreviewLayer('ai')}
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      previewLayer === 'ai' ? 'bg-[#f4f4f5] text-[#0d0e11]' : 'text-[#a1a1aa]'
                    }`}
                  >
                    AI Portrait
                  </button>
                </div>
              )}

              {generating && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#0d0e11]/90 px-6 text-center">
                  <Loader2 className="h-7 w-7 animate-spin text-[#f4f4f5]" strokeWidth={1.5} />
                  <p className="text-sm font-medium text-[#f4f4f5]">
                    {queueStatus.message || `Illustrating ${activeExpression.shortLabel} anime portrait...`}
                  </p>
                </div>
              )}

              {savedToast && (
                <div className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-md border border-[#3f4048] bg-[#141519]/95 px-3 py-1.5 text-xs font-medium text-[#f4f4f5]">
                  {savedToast}
                </div>
              )}
            </div>

            {/* Stage Controls Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#26272c] bg-[#141519] px-4 py-3">
              <div className="flex items-center gap-1 rounded-lg bg-[#0d0e11] p-1">
                {(
                  [
                    { id: 'dark-sky', label: 'Dark Sky' },
                    { id: 'chroma', label: 'Green #00FF00' },
                    { id: 'transparent', label: 'Portrait' },
                  ] as Array<{ id: SpriteBackgroundMode; label: string }>
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={avatarConfig.backgroundMode === mode.id}
                    onClick={() => {
                      setPreviewLayer('sprite');
                      updateAvatar({ backgroundMode: mode.id });
                    }}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      avatarConfig.backgroundMode === mode.id
                        ? mode.id === 'chroma'
                          ? 'bg-[#00FF00] font-semibold text-[#052e05]'
                          : 'bg-[#26272c] text-[#f4f4f5]'
                        : 'text-[#8c95a6] hover:text-[#e2e6ed]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                aria-pressed={avatarConfig.flipHorizontal}
                onClick={() => updateAvatar({ flipHorizontal: !avatarConfig.flipHorizontal })}
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  avatarConfig.flipHorizontal
                    ? 'border-white/50 bg-white/10 text-white'
                    : 'border-[#26272c] bg-[#18191e] text-[#a1a1aa] hover:text-[#f4f4f5]'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                Flip
              </button>
            </div>
          </div>

          {/* Base Character Reference Uploader */}
          <div className="rounded-xl border border-[#26272c] bg-[#141519] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#f4f4f5]">Base Character Reference</h2>
                <p className="text-xs text-[#a1a1aa]">
                  Optional image reference sent with paid Gemini/OpenAI generations.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const captured = await captureSpritePng(avatarConfig.backgroundMode);
                  if (!captured) return;
                  onReferenceChange(captured);
                  showNotice('Locked current anime portrait as reference');
                }}
                className="rounded-md border border-[#26272c] bg-[#1b1c21] px-2.5 py-1.5 text-[11px] font-medium text-[#d4d4d8] whitespace-nowrap transition-colors hover:border-[#3f4048]"
              >
                Lock Current
              </button>
            </div>

            {referenceImage ? (
              <div className="flex items-center gap-3 rounded-lg border border-[#2c313d] bg-[#0e1015] p-2.5">
                <img
                  src={referenceImage}
                  alt="Uploaded base character reference"
                  className="h-16 w-16 shrink-0 rounded-md bg-zinc-900 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-[#f1f3f5]">Reference locked</p>
                  <p className="text-[11px] text-[#8891a2]">
                    Attached automatically when using a paid image key.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onReferenceChange(null)}
                  aria-label="Remove reference image"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-[#8891a2] hover:bg-[#1e222b] hover:text-red-300"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                }}
                className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-4 py-5 text-center transition-colors ${
                  isDragging
                    ? 'border-white/50 bg-white/10'
                    : 'border-[#2e2f36] bg-[#0d0e11] hover:border-[#4b4d58]'
                }`}
              >
                <Upload className="h-5 w-5 text-[#a1a1aa]" strokeWidth={1.5} />
                <p className="text-xs font-medium text-[#e4e4e7]">
                  Drag &amp; drop a reference face, or click to browse
                </p>
                <p className="text-[11px] text-[#71717a]">PNG, JPG, or WebP</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                  className="hidden"
                />
              </div>
            )}
          </div>
        </div>

        {/* Right: Expressions, Custom Pose, Anchor Editor & Attributes */}
        <div className="space-y-5 xl:col-span-6">
          {/* Expressions & Generate */}
          <div className="space-y-3 rounded-xl border border-[#26272c] bg-[#141519] p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#f4f4f5]">
                Anime Expression &amp; Acting Preset
              </h2>
              <span className="font-mono text-[11px] tabular-nums text-[#a1a1aa]">
                Seed #{seed}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {EXPRESSION_PRESETS.map((expr) => {
                const active = avatarConfig.expression === expr.id;
                return (
                  <button
                    key={expr.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateAvatar({ expression: expr.id as ExpressionId })}
                    className={`rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'border-white/50 bg-white/10 text-white'
                        : 'border-[#26272c] bg-[#0d0e11] text-[#a1a1aa] hover:border-[#3f4048] hover:text-[#f4f4f5]'
                    }`}
                  >
                    {expr.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-3">
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-xs font-medium text-[#a1a1aa]">Custom Pose / Action</span>
                <input
                  type="text"
                  value={customPose}
                  onChange={(e) => setCustomPose(e.target.value)}
                  placeholder="e.g. Looking over shoulder in rain, golden sparks..."
                  className="h-10 rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 text-xs text-[#f4f4f5] placeholder-[#52525b]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[#a1a1aa]">Seed Lock</span>
                <input
                  type="number"
                  min={1}
                  value={seed}
                  onChange={(e) => onSeedChange(Math.max(1, Number(e.target.value) || 100000))}
                  className="h-10 rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 font-mono text-xs tabular-nums text-[#e4e4e7]"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => void handleGenerateAnimePortrait()}
              disabled={generating}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#f4f4f5] px-4 py-2.5 text-xs font-semibold text-[#0d0e11] whitespace-nowrap transition-colors hover:bg-white disabled:opacity-60"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
              ) : (
                <Layers className="h-4 w-4" strokeWidth={1.5} />
              )}
              {isPaidAiActive
                ? `Generate HD Anime Portrait (${settings.activeImageProvider})`
                : 'Generate HD Anime Portrait (Pollinations Flux)'}
            </button>

            {errorMsg && (
              <div className="flex items-start justify-between gap-2 rounded-lg border border-amber-500/30 bg-[#1a1612] px-3 py-2 text-xs text-amber-200">
                <span className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.5} />
                  {errorMsg}
                </span>
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void handleGenerateAnimePortrait()}
                  className="shrink-0 rounded border border-amber-400/40 px-2 py-0.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/15"
                >
                  Retry
                </button>
              </div>
            )}
          </div>

          {/* Character Anchor Builder */}
          <div className="space-y-4 rounded-xl border border-[#272b35] bg-[#14161b] p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#f1f3f5]">
                  Protagonist Trait &amp; Anchor Builder
                </h2>
                <p className="text-xs text-[#8891a2]">
                  Controls the exact anime appearance description locked into every scene.
                </p>
              </div>
              <input
                type="text"
                value={heroName}
                onChange={(e) => {
                  const val = e.target.value;
                  onHeroNameChange(val);
                  onCharacterAnchorChange(buildCharacterAnchor(avatarConfig, val));
                }}
                aria-label="Hero name"
                className="h-8 w-28 rounded-md border border-[#2c313d] bg-[#0e1015] px-2.5 text-xs font-medium text-[#f1f3f5]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-[#b0b7c4]">Hairstyle</span>
                <select
                  value={avatarConfig.hairStyle}
                  title="Hairstyle preset"
                  onChange={(e) => updateAvatar({ hairStyle: e.target.value as HairStyle })}
                  className="h-9 w-full rounded-lg border border-[#2c313d] bg-[#0e1015] px-2.5 text-xs text-[#f1f3f5]"
                >
                  <option value="shaggy">Messy Shaggy</option>
                  <option value="spiky">Spiky Hero</option>
                  <option value="curtains">Curtain Bangs</option>
                  <option value="swept">Long Windswept</option>
                  <option value="ponytail">High Ponytail</option>
                  <option value="twinbangs">Twin Side Bangs</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-[#b0b7c4]">Outfit</span>
                <select
                  value={avatarConfig.outfitStyle}
                  title="Outfit preset"
                  onChange={(e) => updateAvatar({ outfitStyle: e.target.value as OutfitStyle })}
                  className="h-9 w-full rounded-lg border border-[#2c313d] bg-[#0e1015] px-2.5 text-xs text-[#f1f3f5]"
                >
                  <option value="hoodie">High-Collar Hoodie</option>
                  <option value="coat">Long Trench Coat</option>
                  <option value="blazer">School Blazer</option>
                  <option value="jacket">Street Jacket</option>
                  <option value="turtleneck">Black Turtleneck</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="text-xs text-[#b0b7c4]">Signature Prop</span>
                <select
                  value={avatarConfig.accessory}
                  title="Signature accessory prop"
                  onChange={(e) => updateAvatar({ accessory: e.target.value as AccessoryStyle })}
                  className="h-9 w-full rounded-lg border border-[#2c313d] bg-[#0e1015] px-2.5 text-xs text-[#f1f3f5]"
                >
                  <option value="scarf">Flowing Scarf</option>
                  <option value="headphones">Over-Ear Headphones</option>
                  <option value="glasses">Dark-Framed Glasses</option>
                  <option value="bandage">Cheek Bandage</option>
                  <option value="none">None</option>
                </select>
              </label>
            </div>

            <div className="space-y-2.5 border-t border-[#222630] pt-3">
              {[
                {
                  label: 'Hair Color',
                  value: avatarConfig.hairColor,
                  swatches: HAIR_COLORS,
                  onPick: (hex: string) => updateAvatar({ hairColor: hex }),
                },
                {
                  label: 'Eye Glow',
                  value: avatarConfig.eyeColor,
                  swatches: EYE_COLORS,
                  onPick: (hex: string) => updateAvatar({ eyeColor: hex }),
                },
                {
                  label: 'Outfit Base',
                  value: avatarConfig.outfitPrimary,
                  swatches: OUTFIT_COLORS,
                  onPick: (hex: string) => updateAvatar({ outfitPrimary: hex }),
                },
                {
                  label: 'Scarf / Accent',
                  value: avatarConfig.outfitAccent,
                  swatches: ACCENT_COLORS,
                  onPick: (hex: string) =>
                    updateAvatar({ outfitAccent: hex, accessoryColor: hex }),
                },
              ].map((row) => (
                <div key={row.label} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[#b0b7c4]">{row.label}</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {row.swatches.map((s) => {
                      const active = row.value.toLowerCase() === s.hex.toLowerCase();
                      return (
                        <button
                          key={s.hex}
                          type="button"
                          aria-label={`${row.label}: ${s.label}`}
                          aria-pressed={active}
                          title={s.label}
                          onClick={() => row.onPick(s.hex)}
                          className={`h-6 w-6 rounded-md border transition-transform hover:scale-110 ${
                            active
                              ? 'border-white ring-2 ring-white/50'
                              : 'border-[#3f4048]'
                          }`}
                          style={{ backgroundColor: s.hex }}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <label className="flex flex-col gap-1.5 border-t border-[#26272c] pt-3">
              <span className="text-xs font-medium text-[#d4d4d8]">Editable Character Anchor Prompt</span>
              <textarea
                rows={2}
                value={effectiveAnchor}
                onChange={(e) => onCharacterAnchorChange(e.target.value)}
                className="w-full resize-none rounded-lg border border-[#26272c] bg-[#0d0e11] p-2.5 font-mono text-[11px] leading-relaxed text-[#e4e4e7]"
              />
            </label>
          </div>

          {/* Locked Dark Anime Style Suffix */}
          <div className="rounded-xl border border-[#26272c] bg-[#141519] p-4">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-[#e4e4e7]">
              <Lock className="h-3.5 w-3.5 text-[#a1a1aa]" strokeWidth={1.5} />
              Locked Dark Anime / Webtoon Style Suffix
            </div>
            <p className="font-mono text-[11px] leading-relaxed text-[#a1a1aa]">
              {ART_STYLE_LOCK}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
