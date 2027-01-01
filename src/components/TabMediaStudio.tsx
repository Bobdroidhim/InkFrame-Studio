import { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Loader2,
  PenTool,
  Scissors,
  UserSquare2,
  Video,
} from 'lucide-react';
import {
  ApiSettings,
  ImageProvider,
  StudioAsset,
  VideoProvider,
} from '../types/studio';
import { generateImageWithProvider, generateVideoClipWithProvider } from '../lib/providers';
import { chromaKeyRemoveBackground } from '../lib/voiceEngine';
import { describeVideoApiError } from './VideoGeneratorsPanel';

interface TabMediaStudioProps {
  settings: ApiSettings;
  savedKeyCount: number;
  protagonistName: string;
  referenceImage: string | null;
  onSaveAsset: (asset: StudioAsset) => void;
  onApplyToScene: (url: string, label: string, target: 'sprite' | 'background', videoUrl?: string) => void;
  onOpenApiKeys: () => void;
  onSwitchToFreeVideoEngine?: () => void;
  onToast?: (message: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

const STYLE_PRESETS = [
  {
    id: 'dark-manhwa',
    label: 'Dark Manhwa',
    prompt: 'high-contrast dark Korean manhwa anime art, bold clean black ink outlines, crisp cel shading, dramatic rim lighting, expressive sharp eyes, YouTube animated story aesthetic',
  },
  {
    id: 'webtoon-clean',
    label: 'Clean Webtoon',
    prompt: 'modern Korean webtoon 2D illustration, crisp clean lineart, vibrant selective lighting, smooth cel shading, expressive character acting',
  },
  {
    id: 'shonen-aura',
    label: 'Power Aura',
    prompt: 'dramatic shonen anime key visual, glowing energy aura, sharp dynamic ink shadows, high-impact rim light, intense action composition',
  },
  {
    id: 'cyber-thriller',
    label: 'Cyber Thriller',
    prompt: 'moody dark anime thriller aesthetic, cyan and crimson neon highlights, deep obsidian shadows, rain-slicked cinematic look',
  },
  {
    id: 'drama-slice',
    label: 'Everyday Drama',
    prompt: 'grounded modern 2D animated storytime art, realistic casual clothing folds, cinematic moody lighting, relatable expressive protagonist',
  },
];

const ARCHETYPES = [
  { id: 'underdog', label: 'Underdog Hero', detail: 'ordinary relatable young adult with determined grit' },
  { id: 'secret-billionaire', label: 'Secret Billionaire', detail: 'composed disguised billionaire wearing modest clothes with subtle luxury aura' },
  { id: 'awakened-god', label: 'Awakened God', detail: 'calm overwhelmed godlike entity with faint glowing eyes and hidden power' },
  { id: 'quiet-genius', label: 'Quiet Genius', detail: 'sharp observant strategist with cool focused gaze' },
  { id: 'rival', label: 'Mysterious Rival', detail: 'intense charismatic rival with sleek intimidating posture' },
  { id: 'custom', label: 'Custom Character', detail: '' },
];

const HAIR_STYLES = ['messy shaggy hair', 'spiky anime hair', 'curtain bangs', 'slicked-back hair', 'high ponytail', 'wavy shoulder-length hair'];
const HAIR_COLORS = ['jet black', 'dark charcoal', 'midnight navy', 'silver white', 'chestnut brown', 'crimson red'];
const EYE_COLORS = ['electric blue', 'amber gold', 'ice cyan', 'emerald green', 'crimson red', 'deep obsidian'];
const EXPRESSIONS = ['cold calm smirk', 'shocked wide-eyed', 'angry determined', 'quiet sad reflection', 'glowing power awakening', 'confident speaking'];
const OUTFITS = ['worn dark hoodie', 'tailored luxury charcoal suit', 'high school blazer uniform', 'long tactical trenchcoat', 'streetwear bomber jacket', 'ripped understated coat'];
const BACKGROUNDS = [
  { id: 'chroma', label: 'Green Screen #00FF00 (Cutout)', prompt: 'solid flat pure bright green #00FF00 chroma key background, zero shadows on background, isolated clean character cutout' },
  { id: 'night-rooftop', label: 'Night Rooftop', prompt: 'dramatic night city rooftop overlooking glowing skyline, crisp depth of field' },
  { id: 'neon-rain', label: 'Neon Rain Street', prompt: 'wet midnight city alley reflecting cyan and indigo neon signs, falling rain streaks' },
  { id: 'storm-sky', label: 'Storm Lightning Sky', prompt: 'dark stormy clouds cracked by electric lightning bolts behind character silhouette' },
  { id: 'golden-sunset', label: 'Golden Sunset', prompt: 'cinematic warm golden sunset horizon casting long dramatic rim light' },
  { id: 'penthouse', label: 'Luxury Penthouse', prompt: 'floor-to-ceiling glass skyscraper penthouse overlooking dark city lights' },
];

interface GeneratedItem {
  id: string;
  kind: 'photo' | 'video';
  url: string;
  prompt: string;
  label: string;
  createdAt: number;
}

export function TabMediaStudio({
  settings,
  savedKeyCount,
  protagonistName,
  referenceImage,
  onSaveAsset,
  onApplyToScene,
  onOpenApiKeys,
  onSwitchToFreeVideoEngine,
  onToast,
}: TabMediaStudioProps) {
  const [subMode, setSubMode] = useState<'photo' | 'video'>('photo');
  const [styleId, setStyleId] = useState(STYLE_PRESETS[0].id);
  const [archetypeId, setArchetypeId] = useState(ARCHETYPES[1].id);
  const [hairStyle, setHairStyle] = useState(HAIR_STYLES[0]);
  const [hairColor, setHairColor] = useState(HAIR_COLORS[0]);
  const [eyeColor, setEyeColor] = useState(EYE_COLORS[0]);
  const [expression, setExpression] = useState(EXPRESSIONS[0]);
  const [outfit, setOutfit] = useState(OUTFITS[0]);
  const [bgId, setBgId] = useState('chroma');
  const [aspectRatio, setAspectRatio] = useState<'1:1' | '16:9'>('1:1');
  const [customDetail, setCustomDetail] = useState('');
  const [useRefLock, setUseRefLock] = useState(Boolean(referenceImage));

  const [generating, setGenerating] = useState(false);
  const [cuttingOut, setCuttingOut] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorIsVideo, setErrorIsVideo] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [history, setHistory] = useState<GeneratedItem[]>([]);
  const [activeItem, setActiveItem] = useState<GeneratedItem | null>(null);

  const availableImageProviders = useMemo(() => {
    const list: Array<{ id: ImageProvider; label: string; tag: string }> = [];
    if (settings.geminiKey.trim()) {
      list.push({ id: 'gemini', label: 'Gemini Image (Nano Banana)', tag: 'Free Tier API' });
    }
    if (settings.openrouterKey.trim() && settings.openrouterImageModel.trim()) {
      list.push({ id: 'openrouter', label: 'OpenRouter Image', tag: 'API Key' });
    }
    if (settings.falKey.trim()) {
      list.push({ id: 'fal', label: 'Fal Flux Ultra', tag: 'Paid API' });
    }
    if (settings.openaiKey.trim()) {
      list.push({ id: 'openai', label: 'OpenAI gpt-image-1', tag: 'Paid API' });
    }
    return list;
  }, [settings]);

  const availableVideoProviders = useMemo(() => {
    const list: Array<{ id: VideoProvider; label: string; tag: string }> = [];
    if (settings.geminiKey.trim()) {
      list.push({ id: 'gemini-veo', label: 'Google Veo 2', tag: 'Paid Key Req.' });
    }
    if (settings.falKey.trim()) {
      list.push({ id: 'fal', label: 'Fal Kling v2', tag: 'Paid API' });
    }
    if (settings.runwayKey.trim()) {
      list.push({ id: 'runway', label: 'Runway Gen-4 Turbo', tag: 'Paid API' });
    }
    if (settings.lumaKey.trim()) {
      list.push({ id: 'luma', label: 'Luma Ray-2', tag: 'Paid API' });
    }
    return list;
  }, [settings]);

  const [selectedImageProvider, setSelectedImageProvider] = useState<ImageProvider | ''>('');
  const [selectedVideoProvider, setSelectedVideoProvider] = useState<VideoProvider | ''>('');

  const activeImgProvider: ImageProvider | null =
    (availableImageProviders.some((p) => p.id === selectedImageProvider)
      ? (selectedImageProvider as ImageProvider)
      : availableImageProviders[0]?.id) ?? null;

  const activeVidProvider: VideoProvider | null =
    (availableVideoProviders.some((p) => p.id === selectedVideoProvider)
      ? (selectedVideoProvider as VideoProvider)
      : availableVideoProviders[0]?.id) ?? null;

  const composedPrompt = useMemo(() => {
    const style = STYLE_PRESETS.find((s) => s.id === styleId) ?? STYLE_PRESETS[0];
    const archetype = ARCHETYPES.find((a) => a.id === archetypeId) ?? ARCHETYPES[0];
    const bg = BACKGROUNDS.find((b) => b.id === bgId) ?? BACKGROUNDS[0];
    const framing =
      aspectRatio === '1:1'
        ? 'waist-up portrait framing with headroom above hair, facing three-quarter angle'
        : 'cinematic 16:9 widescreen anime frame, clear focal separation';
    const pieces = [
      style.prompt,
      `Character "${protagonistName || 'Kai'}": ${archetype.detail}`,
      `${hairColor} ${hairStyle}`,
      `${eyeColor} eyes`,
      `expression: ${expression}`,
      `wearing ${outfit}`,
      customDetail.trim(),
      framing,
      `background: ${bg.prompt}`,
      'no text, no watermark, no subtitles, no UI frames',
    ].filter(Boolean);
    return pieces.join(', ');
  }, [styleId, archetypeId, bgId, aspectRatio, protagonistName, hairColor, hairStyle, eyeColor, expression, outfit, customDetail]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(composedPrompt);
      setCopiedPrompt(true);
      onToast?.('Prompt copied', 'success');
      window.setTimeout(() => setCopiedPrompt(false), 1500);
    } catch {
      onToast?.('Could not copy prompt', 'error');
    }
  };

  const handleGeneratePhoto = async () => {
    if (!activeImgProvider) {
      setErrorMsg('Add a free Gemini API key (or OpenRouter/Fal/OpenAI key) in My API Keys to generate custom AI characters.');
      return;
    }
    setGenerating(true);
    setErrorMsg(null);
    try {
      const effectiveSettings: ApiSettings = {
        ...settings,
        freeBrowserMode: false,
        activeImageProvider: activeImgProvider,
      };
      const url = await generateImageWithProvider(effectiveSettings, composedPrompt, {
        aspectRatio,
        referenceImageDataUrl: useRefLock ? referenceImage : null,
        resolutionTier: '1080p',
      });
      const item: GeneratedItem = {
        id: `media-${Date.now()}`,
        kind: 'photo',
        url,
        prompt: composedPrompt,
        label: `${protagonistName || 'Hero'} · ${expression.split(' ')[0]}`,
        createdAt: Date.now(),
      };
      setActiveItem(item);
      setHistory((prev) => [item, ...prev].slice(0, 12));
      onToast?.('Custom AI character image generated!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image generation failed.';
      setErrorMsg(msg);
      onToast?.(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateVideo = async () => {
    if (!activeVidProvider) {
      setErrorMsg('Add a video-capable API key (Google Veo, Fal Kling, Runway, or Luma) in My API Keys, or animate your photo for free in the 60fps Timeline.');
      return;
    }
    setGenerating(true);
    setErrorMsg(null);
    try {
      const effectiveSettings: ApiSettings = {
        ...settings,
        freeBrowserMode: false,
        activeVideoProvider: activeVidProvider,
      };
      const sourceImg = activeItem?.kind === 'photo' ? activeItem.url : undefined;
      const videoUrl = await generateVideoClipWithProvider(effectiveSettings, composedPrompt, {
        imageUrl: sourceImg,
        durationSec: 5,
      });
      const item: GeneratedItem = {
        id: `vid-${Date.now()}`,
        kind: 'video',
        url: videoUrl,
        prompt: composedPrompt,
        label: `${protagonistName || 'Hero'} Video Clip`,
        createdAt: Date.now(),
      };
      setActiveItem(item);
      setHistory((prev) => [item, ...prev].slice(0, 12));
      onToast?.('AI video clip generated!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video generation failed.';
      setErrorIsVideo(true);
      setErrorMsg(msg);
      onToast?.(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleRemoveGreenScreen = async () => {
    if (!activeItem || activeItem.kind !== 'photo') return;
    setCuttingOut(true);
    try {
      const cutoutUrl = await chromaKeyRemoveBackground(activeItem.url, 48);
      const updated: GeneratedItem = {
        ...activeItem,
        id: `cut-${Date.now()}`,
        url: cutoutUrl,
        label: `${activeItem.label} (Cutout)`,
      };
      setActiveItem(updated);
      setHistory((prev) => [updated, ...prev].slice(0, 12));
      onToast?.('Green screen removed — ready for Timeline!', 'success');
    } catch {
      onToast?.('Could not remove background', 'error');
    } finally {
      setCuttingOut(false);
    }
  };

  const handleSaveCurrent = () => {
    if (!activeItem) return;
    onSaveAsset({
      id: activeItem.id,
      name: activeItem.label,
      type: activeItem.kind === 'photo' && bgId === 'chroma' ? 'sprite' : 'background',
      url: activeItem.url,
      videoUrl: activeItem.kind === 'video' ? activeItem.url : undefined,
      mediaKind: activeItem.kind === 'video' ? 'video' : 'image',
      source: 'ai',
      prompt: activeItem.prompt,
      createdAt: activeItem.createdAt,
    });
    onToast?.('Saved to Assets Library', 'success');
  };

  const handleDownload = () => {
    if (!activeItem) return;
    const link = document.createElement('a');
    link.href = activeItem.url;
    link.download = `${activeItem.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${
      activeItem.kind === 'video' ? 'mp4' : 'png'
    }`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    onToast?.(
      activeItem.kind === 'video' ? 'Video clip downloaded' : 'Character PNG downloaded',
      'success'
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#f1f5f9]">
            Photo &amp; Video Studio (API Keys)
          </h1>
          <p className="mt-1 text-sm text-[#94a3b8]">
            Customize &ldquo;What If&rdquo; story-style anime characters and scenes using your own free-tier Gemini / OpenRouter API key — or optional paid video keys.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[#26272c] bg-[#141519] p-1">
          <button
            type="button"
            onClick={() => {
              setSubMode('photo');
              setErrorMsg(null);
            }}
            className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              subMode === 'photo'
                ? 'bg-[#f4f4f5] text-[#0d0e11]'
                : 'text-[#a1a1aa] hover:text-white'
            }`}
          >
            <Camera className="h-3.5 w-3.5" strokeWidth={1.5} />
            Photo / Character
          </button>
          <button
            type="button"
            onClick={() => {
              setSubMode('video');
              setErrorMsg(null);
            }}
            className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              subMode === 'video'
                ? 'bg-[#f4f4f5] text-[#0d0e11]'
                : 'text-[#a1a1aa] hover:text-white'
            }`}
          >
            <Video className="h-3.5 w-3.5" strokeWidth={1.5} />
            AI Video Clip
          </button>
        </div>
      </div>

      {/* Zero-Key Honest Notice Banner */}
      {((subMode === 'photo' && !activeImgProvider) || (subMode === 'video' && !activeVidProvider)) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2e2a20] bg-[#171612] px-4 py-3 text-xs text-[#e4e4e7]">
          <div className="space-y-0.5">
            <p className="font-semibold text-[#f4f4f5]">
              {subMode === 'photo'
                ? `API key required for custom AI character photos (${savedKeyCount} keys saved)`
                : 'Video AI API key required for fluid clip generation'}
            </p>
            <p className="text-[11px] text-[#a1a1aa]">
              {subMode === 'photo'
                ? 'Grab a free Google AI Studio (Gemini) API key in My API Keys — no credit card required — then return here to generate custom “What If” characters.'
                : 'Free-tier API keys cover custom character photos & scripts; fluid AI video clips require a paid Veo, Fal Kling, Runway, or Luma key. You can still animate any generated photo for $0 on the 60fps Timeline.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenApiKeys}
            className="studio-btn flex shrink-0 items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-3.5 py-2 text-[11px] font-semibold text-[#0d0e11] hover:bg-white"
          >
            <KeyRound className="h-3.5 w-3.5" strokeWidth={1.5} />
            Open My API Keys
          </button>
        </div>
      )}

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Look & Character Customizer */}
        <div className="space-y-4 rounded-xl border border-[#26272c] bg-[#141519] p-4 lg:col-span-5">
          {/* Style Preset Chips */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#f4f4f5]">1. Story Art Style</span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {STYLE_PRESETS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStyleId(s.id)}
                  className={`studio-btn rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                    styleId === s.id
                      ? 'border-white/50 bg-white/10 text-white'
                      : 'border-[#26272c] bg-[#0d0e11] text-[#a1a1aa] hover:border-[#3f4048] hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Archetype */}
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#f1f5f9]">2. &ldquo;What If&rdquo; Character Role</span>
            <select
              value={archetypeId}
              onChange={(e) => setArchetypeId(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#252a36] bg-[#0b0d11] px-3 text-xs text-[#f1f5f9]"
            >
              {ARCHETYPES.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>

          {/* Hair / Eyes / Expression / Outfit */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-[11px] text-[#94a3b8]">Hair Style</span>
              <select
                value={hairStyle}
                onChange={(e) => setHairStyle(e.target.value)}
                className="h-8 w-full rounded-md border border-[#252a36] bg-[#0b0d11] px-2 text-[11px] text-[#f1f5f9]"
              >
                {HAIR_STYLES.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#94a3b8]">Hair Color</span>
              <select
                value={hairColor}
                onChange={(e) => setHairColor(e.target.value)}
                className="h-8 w-full rounded-md border border-[#252a36] bg-[#0b0d11] px-2 text-[11px] text-[#f1f5f9]"
              >
                {HAIR_COLORS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#94a3b8]">Eye Color</span>
              <select
                value={eyeColor}
                onChange={(e) => setEyeColor(e.target.value)}
                className="h-8 w-full rounded-md border border-[#252a36] bg-[#0b0d11] px-2 text-[11px] text-[#f1f5f9]"
              >
                {EYE_COLORS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#94a3b8]">Expression / Vibe</span>
              <select
                value={expression}
                onChange={(e) => setExpression(e.target.value)}
                className="h-8 w-full rounded-md border border-[#252a36] bg-[#0b0d11] px-2 text-[11px] text-[#f1f5f9]"
              >
                {EXPRESSIONS.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-[11px] text-[#94a3b8]">Outfit</span>
              <select
                value={outfit}
                onChange={(e) => setOutfit(e.target.value)}
                className="h-8 w-full rounded-md border border-[#252a36] bg-[#0b0d11] px-2 text-[11px] text-[#f1f5f9]"
              >
                {OUTFITS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#94a3b8]">Backdrop</span>
              <select
                value={bgId}
                onChange={(e) => setBgId(e.target.value)}
                className="h-8 w-full rounded-md border border-[#252a36] bg-[#0b0d11] px-2 text-[11px] text-[#f1f5f9]"
              >
                {BACKGROUNDS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Framing & Reference Lock */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1 rounded-md border border-[#26272c] bg-[#0d0e11] p-0.5">
              {(['1:1', '16:9'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAspectRatio(r)}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                    aspectRatio === r ? 'bg-[#26272c] text-white' : 'text-[#a1a1aa]'
                  }`}
                >
                  {r === '1:1' ? '1:1 Cutout' : '16:9 Scene'}
                </button>
              ))}
            </div>
            {referenceImage && (
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#d4d4d8]">
                <input
                  type="checkbox"
                  checked={useRefLock}
                  onChange={(e) => setUseRefLock(e.target.checked)}
                  className="accent-[#f4f4f5]"
                />
                Lock face to hero ref
              </label>
            )}
          </div>

          {/* Custom Look Details */}
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[#d4d4d8]">
              Custom Look / Scene Details (optional)
            </span>
            <textarea
              rows={2}
              value={customDetail}
              onChange={(e) => setCustomDetail(e.target.value)}
              placeholder="e.g. small scar on left cheek, cracked glasses, holding glowing watch, rain drops..."
              className="w-full resize-none rounded-lg border border-[#26272c] bg-[#0d0e11] p-2.5 text-xs text-[#f4f4f5] placeholder-[#52525b] focus:border-[#52525b] focus:outline-none"
            />
          </label>

          {/* Engine Selector */}
          <label className="block space-y-1">
            <span className="flex items-center justify-between text-[11px] text-[#a1a1aa]">
              <span>{subMode === 'photo' ? 'Image API Engine' : 'Video API Engine'}</span>
              <span className="font-mono text-[10px] text-[#a1a1aa]">
                {subMode === 'photo' ? 'Free Tier Supported' : 'Optional Paid API'}
              </span>
            </span>
            {subMode === 'photo' ? (
              <select
                value={activeImgProvider ?? ''}
                disabled={availableImageProviders.length === 0}
                onChange={(e) => setSelectedImageProvider(e.target.value as ImageProvider)}
                className="h-9 w-full rounded-lg border border-[#26272c] bg-[#0d0e11] px-2.5 text-xs text-[#f4f4f5] disabled:opacity-50"
              >
                {availableImageProviders.length === 0 ? (
                  <option value="">No image API key saved yet</option>
                ) : (
                  availableImageProviders.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.tag})
                    </option>
                  ))
                )}
              </select>
            ) : (
              <select
                value={activeVidProvider ?? ''}
                disabled={availableVideoProviders.length === 0}
                onChange={(e) => setSelectedVideoProvider(e.target.value as VideoProvider)}
                className="h-9 w-full rounded-lg border border-[#26272c] bg-[#0d0e11] px-2.5 text-xs text-[#f4f4f5] disabled:opacity-50"
              >
                {availableVideoProviders.length === 0 ? (
                  <option value="">No video API key saved yet</option>
                ) : (
                  availableVideoProviders.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.tag})
                    </option>
                  ))
                )}
              </select>
            )}
          </label>

          {/* Primary Generate Button */}
          <button
            type="button"
            disabled={generating}
            onClick={() => void (subMode === 'photo' ? handleGeneratePhoto() : handleGenerateVideo())}
            className="studio-btn flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#f4f4f5] px-4 text-xs font-semibold text-[#0d0e11] hover:bg-white disabled:opacity-60"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
            ) : subMode === 'photo' ? (
              <Layers className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <Film className="h-4 w-4" strokeWidth={1.5} />
            )}
            {generating
              ? subMode === 'photo'
                ? 'Generating Character Image...'
                : 'Generating AI Video Clip...'
              : subMode === 'photo'
              ? 'Generate Custom Character Photo'
              : 'Generate AI Video Clip'}
          </button>

          {errorMsg && (() => {
            if (errorIsVideo && activeVidProvider) {
              const friendly = describeVideoApiError(errorMsg, activeVidProvider);
              return (
                <div className="space-y-2 rounded-xl border border-white/[0.14] bg-[#0B0B0D] px-3.5 py-3 text-[11px] text-[#F5F5F7]">
                  <p className="leading-snug text-[#F5F5F7]">{friendly.reason}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {onSwitchToFreeVideoEngine && (
                      <button
                        type="button"
                        onClick={() => {
                          onSwitchToFreeVideoEngine();
                          setErrorMsg(null);
                          setErrorIsVideo(false);
                        }}
                        className="inline-flex h-7 items-center rounded-full bg-[#0071E3] px-3 text-[11px] font-medium text-white hover:bg-[#0077ED]"
                      >
                        Switch Back to Free Local Engine
                      </button>
                    )}
                    <a
                      href={friendly.billingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.14] bg-[#111114] px-3 text-[11px] font-medium text-[#F5F5F7] hover:border-white/[0.28]"
                    >
                      {friendly.billingLabel}
                      <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                    </a>
                  </div>
                </div>
              );
            }
            return (
              <p className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                {errorMsg}
              </p>
            );
          })()}
        </div>

        {/* Right: Preview Stage & One-Click Actions */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          <div className="flex min-h-[380px] flex-col overflow-hidden rounded-xl border border-[#26272c] bg-[#141519]">
            <div className="flex items-center justify-between border-b border-[#26272c] px-4 py-2.5 text-xs">
              <span className="font-semibold text-[#f4f4f5]">
                {activeItem ? activeItem.label : 'Output Preview'}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyPrompt()}
                className="flex items-center gap-1 text-[11px] font-medium text-[#d4d4d8] hover:text-white"
              >
                {copiedPrompt ? <Check className="h-3 w-3" strokeWidth={1.5} /> : <Copy className="h-3 w-3" strokeWidth={1.5} />}
                {copiedPrompt ? 'Copied Prompt' : 'Copy Prompt'}
              </button>
            </div>

            <div className="checkerboard-bg relative flex flex-1 items-center justify-center p-4">
              {generating ? (
                <div className="flex h-64 w-full max-w-md flex-col items-center justify-center gap-2 rounded-xl border border-[#26272c] bg-[#0d0e11]/95 text-xs text-[#d4d4d8]">
                  <Loader2 className="h-6 w-6 animate-spin text-[#f4f4f5]" strokeWidth={1.5} />
                  <span>
                    {subMode === 'photo'
                      ? 'Rendering custom anime artwork via your API key...'
                      : 'Rendering video clip via your API key...'}
                  </span>
                </div>
              ) : activeItem ? (
                activeItem.kind === 'video' ? (
                  <video
                    src={activeItem.url}
                    controls
                    autoPlay
                    loop
                    className="max-h-[420px] w-full rounded-lg bg-black shadow-xl"
                  />
                ) : (
                  <img
                    src={activeItem.url}
                    alt={activeItem.label}
                    className="max-h-[420px] rounded-lg object-contain shadow-xl"
                  />
                )
              ) : (
                <div className="max-w-sm space-y-2 text-center">
                  <PenTool className="mx-auto h-7 w-7 text-[#71717a]" strokeWidth={1.5} />
                  <p className="text-xs font-semibold text-[#d4d4d8]">
                    Customize your &ldquo;What If&rdquo; look and hit Generate
                  </p>
                  <p className="text-[11px] text-[#a1a1aa]">
                    Your generated character photos can be cut out from green screen in one click and animated free with walks, zooms, speed lines, and lip-flap on the Timeline.
                  </p>
                </div>
              )}
            </div>

            {/* One-Click Actions */}
            {activeItem && (
              <div className="flex flex-wrap items-center gap-2 border-t border-[#26272c] bg-[#141519] p-3">
                {activeItem.kind === 'photo' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onApplyToScene(activeItem.url, activeItem.label, 'sprite')}
                      className="studio-btn flex items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-3 py-1.5 text-[11px] font-semibold text-[#0d0e11] hover:bg-white"
                    >
                      <UserSquare2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Animate Free (60fps Hero)
                    </button>
                    <button
                      type="button"
                      onClick={() => onApplyToScene(activeItem.url, activeItem.label, 'background')}
                      className="studio-btn flex items-center gap-1.5 rounded-lg border border-[#2e2f36] bg-[#1b1c21] px-3 py-1.5 text-[11px] font-medium text-[#f4f4f5] hover:border-[#3f4048]"
                    >
                      <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Use as Scene BG
                    </button>
                    <button
                      type="button"
                      disabled={cuttingOut}
                      onClick={() => void handleRemoveGreenScreen()}
                      className="studio-btn flex items-center gap-1.5 rounded-lg border border-[#2e2f36] bg-[#1b1c21] px-3 py-1.5 text-[11px] font-medium text-[#e4e4e7] hover:border-[#3f4048] disabled:opacity-50"
                    >
                      {cuttingOut ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                      ) : (
                        <Scissors className="h-3.5 w-3.5" strokeWidth={1.5} />
                      )}
                      Cutout #00FF00
                    </button>
                  </>
                )}
                {activeItem.kind === 'video' && (
                  <button
                    type="button"
                    onClick={() =>
                      onApplyToScene(activeItem.url, activeItem.label, 'background', activeItem.url)
                    }
                    className="studio-btn flex items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-3 py-1.5 text-[11px] font-semibold text-[#0d0e11] hover:bg-white"
                  >
                    <Film className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Send Video to Timeline
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveCurrent}
                  className="studio-btn rounded-lg border border-[#2e2f36] bg-[#1b1c21] px-3 py-1.5 text-[11px] font-medium text-[#e4e4e7] hover:border-[#3f4048]"
                >
                  Save to Assets
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="studio-btn ml-auto flex items-center gap-1 rounded-lg border border-[#2e2f36] bg-[#1b1c21] px-3 py-1.5 text-[11px] font-medium text-[#e4e4e7] hover:border-[#3f4048]"
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Download
                </button>
              </div>
            )}
          </div>

          {/* Session History Strip */}
          {history.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[#26272c] bg-[#141519] p-3">
              <p className="text-[11px] font-semibold text-[#a1a1aa]">
                Generated This Session ({history.length})
              </p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveItem(item)}
                    className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border ${
                      activeItem?.id === item.id
                        ? 'border-white/60'
                        : 'border-[#26272c] hover:border-[#3f4048]'
                    }`}
                  >
                    {item.kind === 'video' ? (
                      <div className="flex h-full w-full items-center justify-center bg-[#0d0e11] text-[#d4d4d8]">
                        <Film className="h-5 w-5" strokeWidth={1.5} />
                      </div>
                    ) : (
                      <img src={item.url} alt={item.label} className="h-full w-full object-cover" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
