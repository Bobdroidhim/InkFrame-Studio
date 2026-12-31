import { DragEvent, useEffect, useRef, useState } from 'react';
import {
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
  SKIN_TONES,
  buildCharacterPrompt,
} from '../lib/constants';
import {
  AccessoryStyle,
  ApiSettings,
  AvatarConfig,
  ExpressionId,
  EyeStyle,
  HairStyle,
  OutfitStyle,
  SpriteBackgroundMode,
  StudioAsset,
} from '../types/studio';
import { exportAvatarDataUrl, renderAvatarToCanvas } from '../lib/avatarRenderer';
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
  onOpenApiKeys,
}: TabCharacterMakerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [customPose, setCustomPose] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [aiPreviewUrl, setAiPreviewUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const isAiImageActive = !settings.freeBrowserMode && settings.activeImageProvider !== 'browser';

  // Redraw built-in HTML5 Canvas vector avatar instantaneously
  useEffect(() => {
    if (canvasRef.current) {
      renderAvatarToCanvas(canvasRef.current, avatarConfig, 512);
    }
  }, [avatarConfig]);

  const showNotice = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 2200);
  };

  const updateAvatar = (patch: Partial<AvatarConfig>) => {
    setAiPreviewUrl(null);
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

  const activeExpression =
    EXPRESSION_PRESETS.find((e) => e.id === avatarConfig.expression) ?? EXPRESSION_PRESETS[0];

  const handleSaveCurrentSprite = () => {
    const url = aiPreviewUrl ?? exportAvatarDataUrl(avatarConfig, 1024);
    const label = customPose.trim()
      ? `${activeExpression.shortLabel} · Custom`
      : `Sprite · ${activeExpression.shortLabel}`;
    const asset: StudioAsset = {
      id: `sprite-${Date.now()}`,
      type: 'sprite',
      name: label,
      url,
      expression: avatarConfig.expression,
      backgroundMode: avatarConfig.backgroundMode,
      prompt: buildCharacterPrompt(
        avatarConfig.expression,
        customPose,
        avatarConfig.backgroundMode,
        Boolean(referenceImage),
        avatarConfig.styleId
      ),
      source: aiPreviewUrl ? 'ai' : 'canvas',
      createdAt: Date.now(),
    };
    onSaveAsset(asset);
    onSendToStage(url, label);
    showNotice('Saved sprite to gallery & stage');
  };

  const handleDownloadPng = () => {
    const url = aiPreviewUrl ?? exportAvatarDataUrl(avatarConfig, 1024);
    const link = document.createElement('a');
    link.href = url;
    link.download = `character-${avatarConfig.expression}-${avatarConfig.backgroundMode}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleUseCanvasAsReference = () => {
    const url = exportAvatarDataUrl({ ...avatarConfig, backgroundMode: 'transparent' }, 1024);
    onReferenceChange(url);
    showNotice('Locked current avatar as base reference');
  };

  const handleGenerateAiSprite = async () => {
    if (!isAiImageActive || shouldUseTextOnlyFreeTier(settings)) {
      // Zero-error free-tier routing: render upgraded Pro 2D Vector sprite immediately
      setAiPreviewUrl(null);
      const vectorUrl = exportAvatarDataUrl(avatarConfig, 1024, {
        powerAura: avatarConfig.expression === 'god-mode',
      });
      const label = `Pro Vector · ${activeExpression.shortLabel}`;
      onSaveAsset({
        id: `sprite-vec-${Date.now()}`,
        type: 'sprite',
        name: label,
        url: vectorUrl,
        expression: avatarConfig.expression,
        backgroundMode: avatarConfig.backgroundMode,
        source: 'canvas',
        createdAt: Date.now(),
      });
      onSendToStage(vectorUrl, label);
      showNotice('Rendered Pro 2D Vector sprite (free tier)');
      return;
    }
    setGenerating(true);
    setErrorMsg(null);
    try {
      const prompt = buildCharacterPrompt(
        avatarConfig.expression,
        customPose,
        avatarConfig.backgroundMode,
        Boolean(referenceImage),
        avatarConfig.styleId
      );
      const imageUrl = await generateImageWithProvider(settings, prompt, {
        aspectRatio: '1:1',
        referenceImageDataUrl: referenceImage,
      });
      setAiPreviewUrl(imageUrl);
      const label = `AI Sprite · ${activeExpression.shortLabel}`;
      onSaveAsset({
        id: `sprite-ai-${Date.now()}`,
        type: 'sprite',
        name: label,
        url: imageUrl,
        expression: avatarConfig.expression,
        backgroundMode: avatarConfig.backgroundMode,
        prompt,
        source: 'ai',
        createdAt: Date.now(),
      });
      onSendToStage(imageUrl, label);
      showNotice('Generated & saved AI sprite');
    } catch (err) {
      if (isQuotaOrLimitZeroError(err)) {
        // Silent instant fallback to upgraded Pro 2D Vector renderer — zero error popups
        setAiPreviewUrl(null);
        const fallbackUrl = exportAvatarDataUrl(avatarConfig, 1024, {
          powerAura: avatarConfig.expression === 'god-mode',
        });
        const label = `Pro Vector · ${activeExpression.shortLabel}`;
        onSaveAsset({
          id: `sprite-vec-${Date.now()}`,
          type: 'sprite',
          name: label,
          url: fallbackUrl,
          expression: avatarConfig.expression,
          backgroundMode: avatarConfig.backgroundMode,
          source: 'canvas',
          createdAt: Date.now(),
        });
        onSendToStage(fallbackUrl, label);
        showNotice('Rendered with Pro 2D Vector Engine');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Sprite generation failed.');
      }
    } finally {
      setGenerating(false);
    }
  };

  const previewBgClass =
    avatarConfig.backgroundMode === 'transparent'
      ? 'checkerboard-bg'
      : avatarConfig.backgroundMode === 'chroma'
      ? 'bg-[#00FF00]'
      : 'bg-[#101526]';

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#f1f3f5]">
            Character Sprite &amp; Pose Maker
          </h1>
          <p className="mt-1 text-sm text-[#9098a9]">
            Lock one reference face, swap expressions in one click, or build a crisp vector avatar offline.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="flex items-center gap-2 rounded-lg border border-[#2c313d] bg-[#181b22] px-3.5 py-2 text-xs font-medium text-[#e2e6ed] whitespace-nowrap transition-colors hover:border-[#434a5c]"
          >
            <Download className="h-3.5 w-3.5" />
            Download PNG
          </button>
          <button
            type="button"
            onClick={handleSaveCurrentSprite}
            className="flex items-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2 text-xs font-semibold text-[#0c0d10] whitespace-nowrap transition-colors hover:bg-[#fbbf24]"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            Save to Gallery
          </button>
        </div>
      </div>

      {/* Main Two-Column Studio Bench */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Left: Live Character Preview Stage + Reference Uploader */}
        <div className="space-y-4 xl:col-span-6">
          <div className="overflow-hidden rounded-xl border border-[#272b35] bg-[#14161b]">
            {/* Preview Canvas */}
            <div className={`relative flex aspect-square w-full items-center justify-center ${previewBgClass}`}>
              {aiPreviewUrl ? (
                <img
                  src={aiPreviewUrl}
                  alt={`Generated character sprite - ${activeExpression.label}`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              ) : (
                <canvas
                  ref={canvasRef}
                  className="h-full w-full object-contain"
                  aria-label="Live 2D vector character sprite preview"
                />
              )}

              {generating && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0c0d10]/80 backdrop-blur-xs">
                  <Loader2 className="h-8 w-8 animate-spin text-[#f59e0b]" />
                  <p className="text-sm font-medium text-[#f1f3f5]">
                    Drawing {activeExpression.shortLabel} pose...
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
              {/* Background / Chroma Key Switch */}
              <div className="flex items-center gap-1 rounded-lg bg-[#0d0f13] p-1">
                {(
                  [
                    { id: 'transparent', label: 'Transparent' },
                    { id: 'chroma', label: 'Green #00FF00' },
                    { id: 'dark-sky', label: 'Dark Sky' },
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
                  Locks exact face, hair &amp; outfit across AI-generated poses.
                </p>
              </div>
              <button
                type="button"
                onClick={handleUseCanvasAsReference}
                className="rounded-md border border-[#2c313d] bg-[#1b1f27] px-2.5 py-1.5 text-[11px] font-medium text-[#d4dae4] whitespace-nowrap transition-colors hover:border-[#f59e0b]/60"
              >
                Use Avatar as Ref
              </button>
            </div>

            {referenceImage ? (
              <div className="flex items-center gap-3 rounded-lg border border-[#2c313d] bg-[#0e1015] p-2.5">
                <img
                  src={referenceImage}
                  alt="Uploaded base character reference"
                  className="checkerboard-bg-sm h-16 w-16 shrink-0 rounded-md object-contain"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-[#f1f3f5]">Reference locked</p>
                  <p className="text-[11px] text-[#8891a2]">
                    Sent with every AI pose generation prompt.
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
                  Drag &amp; drop 1 base character image, or click to browse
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

        {/* Right: Expressions, Custom Pose, Mandatory Art Style Lock & Vector Customizer */}
        <div className="space-y-5 xl:col-span-6">
          {/* One-Click Expression & Acting Buttons */}
          <div className="space-y-3 rounded-xl border border-[#272b35] bg-[#14161b] p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#f1f3f5]">
                One-Click Expression &amp; Acting
              </h2>
              <span className="font-mono text-[11px] text-[#8891a2]">7 presets</span>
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

            {/* Custom Pose Input */}
            <div className="space-y-1.5 pt-1">
              <label htmlFor="custom-pose" className="text-xs font-medium text-[#b0b7c4]">
                Custom Pose / Action (optional for AI generation)
              </label>
              <input
                id="custom-pose"
                type="text"
                value={customPose}
                onChange={(e) => setCustomPose(e.target.value)}
                placeholder="e.g. Leaning against locker with arms crossed, looking skeptical..."
                className="h-10 w-full rounded-lg border border-[#2c313d] bg-[#0e1015] px-3 text-xs text-[#f1f3f5] placeholder-[#555d6e]"
              />
            </div>

            {/* AI Generate Action */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void handleGenerateAiSprite()}
                disabled={generating}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2.5 text-xs font-semibold text-[#0c0d10] whitespace-nowrap transition-colors hover:bg-[#fbbf24] disabled:opacity-60"
              >
                {generating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {isAiImageActive && !shouldUseTextOnlyFreeTier(settings)
                  ? `Generate AI Sprite (${settings.activeImageProvider})`
                  : 'Render Pro 2D Vector Sprite'}
              </button>
              {aiPreviewUrl && (
                <button
                  type="button"
                  onClick={() => setAiPreviewUrl(null)}
                  className="rounded-lg border border-[#2c313d] bg-[#181b22] px-3 py-2.5 text-xs font-medium text-[#c5cbd6] whitespace-nowrap hover:text-[#f1f3f5]"
                >
                  Back to Vector
                </button>
              )}
            </div>
            {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
          </div>

          {/* Built-in HTML5 Canvas Vector Avatar Customizer (Charat Genesis Style) */}
          <div className="space-y-4 rounded-xl border border-[#272b35] bg-[#14161b] p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#f1f3f5]">
                  Zero-Key Vector Avatar Customizer
                </h2>
                <p className="text-xs text-[#8891a2]">
                  Instant offline 2D vector sprites with thick black ink outlines.
                </p>
              </div>
              <span className="text-[11px] font-medium text-[#9098a9]">Canvas 2D</span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {/* Hair Style */}
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-[#b0b7c4]">Hairstyle</span>
                <select
                  value={avatarConfig.hairStyle}
                  onChange={(e) => updateAvatar({ hairStyle: e.target.value as HairStyle })}
                  className="h-9 rounded-lg border border-[#2c313d] bg-[#0e1015] px-2.5 text-xs text-[#f1f3f5]"
                >
                  <option value="shaggy">Messy Shaggy</option>
                  <option value="spiky">Spiky Protagonist</option>
                  <option value="curtains">Curtain Bangs</option>
                  <option value="swept">Swept Side</option>
                  <option value="ponytail">High Ponytail</option>
                  <option value="twinbangs">Twin Side Bangs</option>
                </select>
              </label>

              {/* Eye Style */}
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-[#b0b7c4]">Eye Shape</span>
                <select
                  value={avatarConfig.eyeStyle}
                  onChange={(e) => updateAvatar({ eyeStyle: e.target.value as EyeStyle })}
                  className="h-9 rounded-lg border border-[#2c313d] bg-[#0e1015] px-2.5 text-xs text-[#f1f3f5]"
                >
                  <option value="sharp">Sharp</option>
                  <option value="determined">Determined</option>
                  <option value="soft">Soft Wide</option>
                  <option value="tired">Tired Half-Lid</option>
                </select>
              </label>

              {/* Outfit */}
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-[#b0b7c4]">Outfit</span>
                <select
                  value={avatarConfig.outfitStyle}
                  onChange={(e) => updateAvatar({ outfitStyle: e.target.value as OutfitStyle })}
                  className="h-9 rounded-lg border border-[#2c313d] bg-[#0e1015] px-2.5 text-xs text-[#f1f3f5]"
                >
                  <option value="hoodie">Zip Hoodie</option>
                  <option value="coat">Long Trench Coat</option>
                  <option value="blazer">School Blazer &amp; Tie</option>
                  <option value="jacket">Street Jacket</option>
                  <option value="turtleneck">Minimal Turtleneck</option>
                </select>
              </label>

              {/* Accessory */}
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-[#b0b7c4]">Accessory</span>
                <select
                  value={avatarConfig.accessory}
                  onChange={(e) => updateAvatar({ accessory: e.target.value as AccessoryStyle })}
                  className="h-9 rounded-lg border border-[#2c313d] bg-[#0e1015] px-2.5 text-xs text-[#f1f3f5]"
                >
                  <option value="scarf">Flowing Scarf</option>
                  <option value="headphones">Over-Ear Headphones</option>
                  <option value="glasses">Rectangular Glasses</option>
                  <option value="bandage">Cheek Bandage</option>
                  <option value="none">None</option>
                </select>
              </label>
            </div>

            {/* Flat Color Swatch Pickers */}
            <div className="space-y-3 border-t border-[#222630] pt-3">
              {[
                {
                  label: 'Hair Color',
                  value: avatarConfig.hairColor,
                  swatches: HAIR_COLORS,
                  onPick: (hex: string) => updateAvatar({ hairColor: hex }),
                },
                {
                  label: 'Skin Tone',
                  value: avatarConfig.skinColor,
                  swatches: SKIN_TONES,
                  onPick: (hex: string) => updateAvatar({ skinColor: hex }),
                },
                {
                  label: 'Eye Color',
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
                  label: 'Accent & Scarf',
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
                    <input
                      type="color"
                      value={row.value}
                      onChange={(e) => row.onPick(e.target.value)}
                      aria-label={`Custom ${row.label}`}
                      className="h-6 w-6 cursor-pointer rounded border border-[#333947] bg-transparent p-0"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Mandatory Non-AI Art Style Lock */}
          <div className="rounded-xl border border-[#272b35] bg-[#12141a] p-4">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-[#fcd34d]">
              <Lock className="h-3.5 w-3.5" />
              Mandatory Non-AI Art Style Lock (Auto-Injected)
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
