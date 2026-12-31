import { DragEvent, useEffect, useRef, useState } from 'react';
import {
  Dices,
  Download,
  FlipHorizontal2,
  Loader2,
  Lock,
  Plus,
  Sparkles,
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
  buildAnimeCharacterPortraitPrompt,
  buildCharacterAnchor,
  buildPollinationsUrl,
  computeStorySeed,
  resolvePreloadedAnimeImage,
} from '../lib/animeImageEngine';
import {
  generateImageWithProvider,
  isQuotaOrLimitZeroError,
  shouldUseTextOnlyFreeTier,
} from '../lib/providers';

interface TabCharacterMakerProps {
  settings: ApiSettings;
  avatarConfig: AvatarConfig;
  onAvatarChange: (next: AvatarConfig) => void;
  referenceImage: string | null;
  onReferenceChange: (dataUrl: string | null) => void;
  onSaveAsset: (asset: StudioAsset) => void;
  onSendToStage: (spriteUrl: string, label: string) => void;
  onOpenApiKeys: () => void;
}

export function TabCharacterMaker({
  settings,
  avatarConfig,
  onAvatarChange,
  referenceImage,
  onReferenceChange,
  onSaveAsset,
  onSendToStage,
}: TabCharacterMakerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [heroName, setHeroName] = useState('Kai');
  const [customPose, setCustomPose] = useState('');
  const [anchorOverride, setAnchorOverride] = useState('');
  const [seed, setSeed] = useState<number>(() => computeStorySeed('Kai-dark-anime'));
  const [isDragging, setIsDragging] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>(() =>
    resolveBackgroundUrl('night-rooftop')
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const isPaidAiActive =
    !settings.freeBrowserMode &&
    settings.activeImageProvider !== 'browser' &&
    !shouldUseTextOnlyFreeTier(settings);

  const activeExpression =
    EXPRESSION_PRESETS.find((e) => e.id === avatarConfig.expression) ?? EXPRESSION_PRESETS[0];

  const characterAnchor =
    anchorOverride.trim() || buildCharacterAnchor(avatarConfig, heroName);

  // Build initial anime preview URL immediately without calling paid APIs
  useEffect(() => {
    const prompt = buildAnimeCharacterPortraitPrompt({
      characterAnchor,
      expression: avatarConfig.expression,
      customPose,
      backgroundMode: avatarConfig.backgroundMode,
    });
    const url = buildPollinationsUrl(prompt, seed, {
      width: 1024,
      height: 1024,
      model: 'turbo',
    });
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    let cancelled = false;
    const t = window.setTimeout(() => {
      img.onload = () => {
        if (!cancelled) setPreviewUrl(url);
      };
      img.src = url;
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [characterAnchor, avatarConfig.expression, avatarConfig.backgroundMode, customPose, seed]);

  const showNotice = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 2200);
  };

  const updateAvatar = (patch: Partial<AvatarConfig>) => {
    setAnchorOverride('');
    onAvatarChange({ ...avatarConfig, ...patch });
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
      characterAnchor,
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
          { width: 1024, height: 1024 }
        );
        imageUrl = resolved.url;
      }

      setPreviewUrl(imageUrl);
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
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Anime portrait generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveCurrentSprite = () => {
    const label = customPose.trim()
      ? `${activeExpression.shortLabel} · Custom`
      : `Anime · ${activeExpression.shortLabel}`;
    onSaveAsset({
      id: `sprite-${Date.now()}`,
      type: 'sprite',
      name: label,
      url: previewUrl,
      expression: avatarConfig.expression,
      backgroundMode: avatarConfig.backgroundMode,
      prompt: characterAnchor,
      source: 'ai',
      createdAt: Date.now(),
    });
    onSendToStage(previewUrl, label);
    showNotice('Saved anime portrait to gallery & stage');
  };

  const handleDownloadPng = () => {
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `anime-${heroName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${avatarConfig.expression}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleRandomize = () => {
    const next = buildRandomAvatarConfig(avatarConfig);
    setAnchorOverride('');
    setSeed(Math.floor(Math.random() * 899999) + 100000);
    onAvatarChange(next);
  };

  const previewBgClass =
    avatarConfig.backgroundMode === 'transparent'
      ? 'checkerboard-bg'
      : avatarConfig.backgroundMode === 'chroma'
      ? 'bg-[#00FF00]'
      : 'bg-[#0b0d14]';

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#f1f3f5]">
            2D Anime Character &amp; Anchor Studio
          </h1>
          <p className="mt-1 text-sm text-[#9098a9]">
            Lock one consistent protagonist description and seed for every scene in your dark webtoon story.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRandomize}
            className="studio-btn flex items-center gap-2 rounded-lg border border-[#2c313d] bg-[#181b22] px-3.5 py-2 text-xs font-medium text-[#e2e6ed] whitespace-nowrap hover:border-[#f59e0b]"
          >
            <Dices className="h-3.5 w-3.5 text-[#f59e0b]" />
            Randomize
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="studio-btn flex items-center gap-2 rounded-lg border border-[#2c313d] bg-[#181b22] px-3.5 py-2 text-xs font-medium text-[#e2e6ed] whitespace-nowrap hover:border-[#434a5c]"
          >
            <Download className="h-3.5 w-3.5" />
            Download PNG
          </button>
          <button
            type="button"
            onClick={handleSaveCurrentSprite}
            className="studio-btn flex items-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2 text-xs font-semibold text-[#0c0d10] whitespace-nowrap hover:bg-[#fbbf24]"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            Send to Stage
          </button>
        </div>
      </div>

      {/* Main Two-Column Studio Bench */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Left: Live Anime Portrait Stage + Reference Uploader */}
        <div className="space-y-4 xl:col-span-6">
          <div className="overflow-hidden rounded-xl border border-[#272b35] bg-[#14161b]">
            <div className={`relative flex aspect-square w-full items-center justify-center overflow-hidden ${previewBgClass}`}>
              <img
                src={previewUrl}
                alt={`2D anime character portrait - ${activeExpression.label}`}
                crossOrigin="anonymous"
                referrerPolicy="no-referrer"
                className={`h-full w-full object-cover transition-transform duration-300 ${
                  avatarConfig.flipHorizontal ? '-scale-x-100' : ''
                }`}
              />

              {generating && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0c0d10]/80 backdrop-blur-xs">
                  <Loader2 className="h-8 w-8 animate-spin text-[#f59e0b]" />
                  <p className="text-sm font-medium text-[#f1f3f5]">
                    Illustrating {activeExpression.shortLabel} anime portrait...
                  </p>
                </div>
              )}

              {savedToast && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md border border-[#f59e0b]/40 bg-[#0c0d10]/90 px-3 py-1.5 text-xs font-medium text-[#fcd34d]">
                  {savedToast}
                </div>
              )}
            </div>

            {/* Stage Controls Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#272b35] bg-[#14161b] px-4 py-3">
              <div className="flex items-center gap-1 rounded-lg bg-[#0d0f13] p-1">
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
                    onClick={() => updateAvatar({ backgroundMode: mode.id })}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      avatarConfig.backgroundMode === mode.id
                        ? mode.id === 'chroma'
                          ? 'bg-[#00FF00] font-semibold text-[#052e05]'
                          : 'bg-[#262b36] text-[#f1f3f5]'
                        : 'text-[#8c95a6] hover:text-[#e2e6ed]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => updateAvatar({ flipHorizontal: !avatarConfig.flipHorizontal })}
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  avatarConfig.flipHorizontal
                    ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fcd34d]'
                    : 'border-[#2c313d] bg-[#181b22] text-[#b0b7c4] hover:text-[#f1f3f5]'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                Flip
              </button>
            </div>
          </div>

          {/* Base Character Reference Uploader */}
          <div className="rounded-xl border border-[#272b35] bg-[#14161b] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#f1f3f5]">Base Character Reference</h2>
                <p className="text-xs text-[#8891a2]">
                  Optional image reference sent with paid Gemini/OpenAI generations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onReferenceChange(previewUrl);
                  showNotice('Locked current anime portrait as reference');
                }}
                className="rounded-md border border-[#2c313d] bg-[#1b1f27] px-2.5 py-1.5 text-[11px] font-medium text-[#d4dae4] whitespace-nowrap transition-colors hover:border-[#f59e0b]/60"
              >
                Lock Current
              </button>
            </div>

            {referenceImage ? (
              <div className="flex items-center gap-3 rounded-lg border border-[#2c313d] bg-[#0e1015] p-2.5">
                <img
                  src={referenceImage}
                  alt="Uploaded base character reference"
                  className="h-16 w-16 shrink-0 rounded-md object-cover"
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
                    ? 'border-[#f59e0b] bg-[#f59e0b]/10'
                    : 'border-[#333947] bg-[#0e1015] hover:border-[#4c5569]'
                }`}
              >
                <Upload className="h-5 w-5 text-[#8891a2]" />
                <p className="text-xs font-medium text-[#d4dae4]">
                  Drag &amp; drop a reference face, or click to browse
                </p>
                <p className="text-[11px] text-[#6d7688]">PNG, JPG, or WebP</p>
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
          <div className="space-y-3 rounded-xl border border-[#272b35] bg-[#14161b] p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#f1f3f5]">
                Anime Expression &amp; Acting Preset
              </h2>
              <span className="font-mono text-[11px] text-[#8891a2]">Seed #{seed}</span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {EXPRESSION_PRESETS.map((expr) => {
                const active = avatarConfig.expression === expr.id;
                return (
                  <button
                    key={expr.id}
                    type="button"
                    onClick={() => updateAvatar({ expression: expr.id as ExpressionId })}
                    className={`rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fcd34d]'
                        : 'border-[#282d38] bg-[#0e1015] text-[#c5cbd6] hover:border-[#3e4556] hover:text-[#f1f3f5]'
                    }`}
                  >
                    {expr.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-3">
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-xs font-medium text-[#b0b7c4]">Custom Pose / Action</span>
                <input
                  type="text"
                  value={customPose}
                  onChange={(e) => setCustomPose(e.target.value)}
                  placeholder="e.g. Looking over shoulder in rain, golden sparks..."
                  className="h-10 rounded-lg border border-[#2c313d] bg-[#0e1015] px-3 text-xs text-[#f1f3f5] placeholder-[#555d6e]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[#b0b7c4]">Seed Lock</span>
                <input
                  type="number"
                  value={seed}
                  onChange={(e) => setSeed(Math.max(1, Number(e.target.value) || 100000))}
                  className="h-10 rounded-lg border border-[#2c313d] bg-[#0e1015] px-3 font-mono text-xs text-[#fcd34d]"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => void handleGenerateAnimePortrait()}
              disabled={generating}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2.5 text-xs font-semibold text-[#0c0d10] whitespace-nowrap transition-colors hover:bg-[#fbbf24] disabled:opacity-60"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {isPaidAiActive
                ? `Generate HD Anime Portrait (${settings.activeImageProvider})`
                : 'Generate HD Anime Portrait (Pollinations Flux)'}
            </button>
            {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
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
                onChange={(e) => setHeroName(e.target.value)}
                aria-label="Hero name"
                className="h-8 w-24 rounded-md border border-[#2c313d] bg-[#0e1015] px-2.5 text-xs font-medium text-[#f1f3f5]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-[#b0b7c4]">Hairstyle</span>
                <select
                  value={avatarConfig.hairStyle}
                  onChange={(e) => updateAvatar({ hairStyle: e.target.value as HairStyle })}
                  className="h-9 rounded-lg border border-[#2c313d] bg-[#0e1015] px-2.5 text-xs text-[#f1f3f5]"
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
                  onChange={(e) => updateAvatar({ outfitStyle: e.target.value as OutfitStyle })}
                  className="h-9 rounded-lg border border-[#2c313d] bg-[#0e1015] px-2.5 text-xs text-[#f1f3f5]"
                >
                  <option value="hoodie">High-Collar Hoodie</option>
                  <option value="coat">Long Trench Coat</option>
                  <option value="blazer">School Blazer</option>
                  <option value="jacket">Street Jacket</option>
                  <option value="turtleneck">Black Turtleneck</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-[#b0b7c4]">Signature Prop</span>
                <select
                  value={avatarConfig.accessory}
                  onChange={(e) => updateAvatar({ accessory: e.target.value as AccessoryStyle })}
                  className="h-9 rounded-lg border border-[#2c313d] bg-[#0e1015] px-2.5 text-xs text-[#f1f3f5]"
                >
                  <option value="scarf">Flowing Scarf</option>
                  <option value="headphones">Headphones</option>
                  <option value="glasses">Glasses</option>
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
                    {row.swatches.map((s) => (
                      <button
                        key={s.hex}
                        type="button"
                        title={s.label}
                        onClick={() => row.onPick(s.hex)}
                        className={`h-6 w-6 rounded-md border transition-transform hover:scale-110 ${
                          row.value.toLowerCase() === s.hex.toLowerCase()
                            ? 'border-white ring-2 ring-[#f59e0b]'
                            : 'border-[#333947]'
                        }`}
                        style={{ backgroundColor: s.hex }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <label className="flex flex-col gap-1.5 border-t border-[#222630] pt-3">
              <span className="text-xs font-medium text-[#c5cbd6]">Editable Character Anchor Prompt</span>
              <textarea
                rows={2}
                value={characterAnchor}
                onChange={(e) => setAnchorOverride(e.target.value)}
                className="w-full resize-none rounded-lg border border-[#2c313d] bg-[#0e1015] p-2.5 font-mono text-[11px] leading-relaxed text-[#e2e6ed]"
              />
            </label>
          </div>

          {/* Locked Dark Anime Style Suffix */}
          <div className="rounded-xl border border-[#272b35] bg-[#12141a] p-4">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-[#fcd34d]">
              <Lock className="h-3.5 w-3.5" />
              Locked Dark Anime / Webtoon Style Suffix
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
