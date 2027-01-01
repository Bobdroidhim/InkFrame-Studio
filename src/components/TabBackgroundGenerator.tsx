import { DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Film,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  MonitorPlay,
  Plus,
  Upload,
  Video,
} from 'lucide-react';
import {
  ART_STYLE_LOCK,
  BACKGROUND_PRESETS,
  buildBackgroundPrompt,
} from '../lib/constants';
import {
  ApiSettings,
  AssetResolutionTier,
  BackgroundPreset,
  StudioAsset,
} from '../types/studio';
import {
  ANIME_STYLE_SUFFIX,
  PollinationsQueueStatus,
  computeStorySeed,
  getResolutionDimensions,
  renderUpscaledAssetDataUrl,
  resolvePreloadedAnimeImage,
  subscribePollinationsQueue,
} from '../lib/animeImageEngine';
import {
  generateImageWithProvider,
  generateVideoClipWithProvider,
  isQuotaOrLimitZeroError,
  shouldUseTextOnlyFreeTier,
} from '../lib/providers';
import { StudioImage, predecodeImageUrls } from './StudioImage';
import { ACCEPTED_MEDIA_ACCEPT, importLocalMediaFile } from '../lib/mediaImport';
import { ToastVariant } from './ToastHost';
import { describeVideoApiError } from './VideoGeneratorsPanel';

interface TabBackgroundGeneratorProps {
  settings: ApiSettings;
  onSaveAsset: (asset: StudioAsset) => void;
  onSendBackgroundToStage: (url: string, label: string, videoUrl?: string) => void;
  onOpenApiKeys: () => void;
  onSwitchToFreeVideoEngine?: () => void;
  onToast?: (message: string, variant?: ToastVariant) => void;
}

const MOOD_OPTIONS = [
  'Night navy & glowing neon rim light',
  'Golden late-afternoon window beams',
  'Dusk lavender & burnt amber horizon',
  'Heavy rainstorm & stark lightning flash',
  'Crimson sunset shadows & drifting embers',
  'Celestial indigo & blazing golden aura',
];

const CATEGORY_TABS: Array<{
  id: 'all' | 'urban' | 'school' | 'action' | 'fantasy' | 'scifi';
  label: string;
}> = [
  { id: 'all', label: 'All Packs' },
  { id: 'urban', label: 'Urban & Night' },
  { id: 'school', label: 'School & Interior' },
  { id: 'action', label: 'Action & Storm' },
  { id: 'fantasy', label: 'Fantasy & Shrine' },
  { id: 'scifi', label: 'Sci-Fi & Cyber' },
];

export function TabBackgroundGenerator({
  settings,
  onSaveAsset,
  onSendBackgroundToStage,
  onOpenApiKeys,
  onSwitchToFreeVideoEngine,
  onToast,
}: TabBackgroundGeneratorProps) {
  const [selectedPreset, setSelectedPreset] = useState<BackgroundPreset>(BACKGROUND_PRESETS[0]);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'urban' | 'school' | 'action' | 'fantasy' | 'scifi'>('all');
  const [resolutionTier, setResolutionTier] = useState<AssetResolutionTier>('4k');
  const [customPrompt, setCustomPrompt] = useState(BACKGROUND_PRESETS[0].promptDetail);
  const [mood, setMood] = useState(MOOD_OPTIONS[0]);
  const [previewUrl, setPreviewUrl] = useState<string>(
    () => BACKGROUND_PRESETS[0].starterImage || ''
  );
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>(BACKGROUND_PRESETS[0].name);
  const [generating, setGenerating] = useState(false);
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [videoStatus, setVideoStatus] = useState<string | null>(null);
  const [queueStatus, setQueueStatus] = useState<PollinationsQueueStatus>({
    busy: false,
    waitingSec: 0,
    rateLimited: false,
    message: null,
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorIsVideo, setErrorIsVideo] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [importingMedia, setImportingMedia] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribePollinationsQueue(setQueueStatus);
  }, []);

  useEffect(() => {
    void predecodeImageUrls(BACKGROUND_PRESETS.map((preset) => preset.starterImage));
  }, []);

  const handleImportMediaFiles = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    setImportingMedia(true);
    setImportError(null);
    const result = await importLocalMediaFile(file);
    setImportingMedia(false);
    if (!result.ok) {
      setImportError(result.error);
      onToast?.(result.error, 'error');
      return;
    }
    const posterUrl = result.thumbnailUrl;
    const videoUrl = result.mediaKind === 'video' ? result.url : undefined;
    const asset: StudioAsset = {
      id: `bg-upload-${Date.now()}`,
      type: 'background',
      name: result.cleanName,
      url: posterUrl,
      videoUrl,
      mediaKind: result.mediaKind,
      source: 'upload',
      resolution: '4k',
      createdAt: Date.now(),
    };
    setPreviewUrl(posterUrl);
    setPreviewVideoUrl(videoUrl ?? null);
    setPreviewTitle(result.cleanName);
    onSaveAsset(asset);
    const okMsg =
      result.mediaKind === 'video'
        ? `Imported video "${result.cleanName}" into Library & Assets`
        : `Imported image "${result.cleanName}" into Library & Assets`;
    setToast(okMsg);
    setTimeout(() => setToast(null), 2600);
    onToast?.(okMsg, 'success');
  };

  const handleMediaDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    void handleImportMediaFiles(e.dataTransfer.files);
  };

  const isPaidAiActive =
    !settings.freeBrowserMode &&
    settings.activeImageProvider !== 'browser' &&
    !shouldUseTextOnlyFreeTier(settings);

  const hasPaidVideoGenerator =
    !settings.freeBrowserMode && settings.activeVideoProvider !== 'none';

  const filteredPresets = useMemo(() => {
    if (categoryFilter === 'all') return BACKGROUND_PRESETS;
    return BACKGROUND_PRESETS.filter((b) => b.category === categoryFilter);
  }, [categoryFilter]);

  const dims = getResolutionDimensions(resolutionTier);

  const handleSelectPreset = (preset: BackgroundPreset) => {
    setSelectedPreset(preset);
    setCustomPrompt(preset.promptDetail);
    setPreviewTitle(preset.name);
    setPreviewVideoUrl(null);
    // Keep preview clean without firing unqueued Pollinations calls
    setPreviewUrl(preset.starterImage || '');
    setErrorMsg(null);
  };

  const handleGenerate = async () => {
    setGenerating(true);
    setErrorMsg(null);
    setPreviewVideoUrl(null);
    const fullPrompt = `${customPrompt.trim()}, ${mood}, ultra crisp 4K animation layout, wide 16:9 scenic environment, empty scene${ANIME_STYLE_SUFFIX}`;
    const seed = computeStorySeed(`${selectedPreset.id}-${mood}-${Date.now() % 97}`);
    try {
      let imageUrl = '';
      if (isPaidAiActive) {
        try {
          imageUrl = await generateImageWithProvider(
            settings,
            buildBackgroundPrompt(customPrompt, mood),
            { aspectRatio: '16:9', resolutionTier }
          );
        } catch (err) {
          if (!isQuotaOrLimitZeroError(err)) {
            throw err;
          }
        }
      }

      if (!imageUrl) {
        const resolved = await resolvePreloadedAnimeImage(
          fullPrompt,
          seed,
          selectedPreset.starterImage || BACKGROUND_PRESETS[0].starterImage || '',
          {
            width: dims.genWidth,
            height: dims.genHeight,
            onQueueStatus: setQueueStatus,
          }
        );

        if (resolved.isFallback && resolved.rateLimited) {
          const msg =
            resolved.notice ||
            'Pollinations free tier is limited to 1 image per 45 seconds. Please wait for cooldown before retrying.';
          setErrorMsg(msg);
          onToast?.(msg, 'warning');
          return;
        }
        imageUrl = resolved.url;
      }

      setPreviewUrl(imageUrl);
      const name = selectedPreset.name || 'Custom 4K Anime World';
      setPreviewTitle(name);
      onSaveAsset({
        id: `bg-4k-${Date.now()}`,
        type: 'background',
        name: `${name} (${resolutionTier.toUpperCase()})`,
        url: imageUrl,
        prompt: fullPrompt,
        source: 'ai',
        resolution: resolutionTier,
        createdAt: Date.now(),
      });
      onSendBackgroundToStage(imageUrl, name);
      const msg = `Generated ${resolutionTier.toUpperCase()} world & loaded onto stage`;
      setToast(msg);
      setTimeout(() => setToast(null), 2400);
      onToast?.(msg, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '4K backdrop generation failed.';
      setErrorMsg(msg);
      onToast?.(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateVideoClip = async () => {
    if (!hasPaidVideoGenerator) {
      onOpenApiKeys();
      return;
    }
    setGeneratingVideo(true);
    setErrorMsg(null);
    setVideoStatus(`Submitting to ${settings.activeVideoProvider.toUpperCase()} generator...`);
    const prompt = `${customPrompt.trim()}, ${mood}, smooth atmospheric anime camera glide, subtle drifting particles, high-budget 2D anime background cinematography`;
    try {
      const vidUrl = await generateVideoClipWithProvider(settings, prompt, {
        imageUrl: previewUrl || undefined,
        durationSec: 5,
      });
      setPreviewVideoUrl(vidUrl);
      const name = `${previewTitle} (AI Motion Clip)`;
      onSaveAsset({
        id: `vid-clip-${Date.now()}`,
        type: 'background',
        name,
        url: previewUrl || BACKGROUND_PRESETS[0].starterImage || '',
        videoUrl: vidUrl,
        prompt,
        source: 'ai',
        resolution: '4k',
        createdAt: Date.now(),
      });
      onSendBackgroundToStage(previewUrl || BACKGROUND_PRESETS[0].starterImage || '', name, vidUrl);
      const ok = `Animated video clip rendered via ${settings.activeVideoProvider}`;
      setToast(ok);
      setTimeout(() => setToast(null), 2800);
      onToast?.(ok, 'success');
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'Paid video clip request failed. Verify provider key or network access.';
      setErrorIsVideo(true);
      setErrorMsg(errMsg);
      onToast?.(errMsg, 'error');
    } finally {
      setGeneratingVideo(false);
      setVideoStatus(null);
    }
  };

  const handleDownload = async () => {
    if (previewVideoUrl) {
      const link = document.createElement('a');
      link.href = previewVideoUrl;
      link.download = `clip-${previewTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.mp4`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
    if (!previewUrl) return;
    setDownloading(true);
    try {
      const masterDataUrl = await renderUpscaledAssetDataUrl(previewUrl, resolutionTier);
      const link = document.createElement('a');
      link.href = masterDataUrl;
      link.download = `${previewTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${resolutionTier}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setToast(`Exported ${dims.exportWidth}×${dims.exportHeight} master PNG`);
      setTimeout(() => setToast(null), 2200);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloading(false);
    }
  };

  const handleSaveCurrentToStage = () => {
    if (!previewUrl) return;
    onSendBackgroundToStage(previewUrl, previewTitle, previewVideoUrl ?? undefined);
    setToast(previewVideoUrl ? 'Loaded animated video clip onto stage' : 'Loaded backdrop onto stage');
    setTimeout(() => setToast(null), 2000);
  };

  const handleAddCopyToGallery = () => {
    if (!previewUrl) return;
    onSaveAsset({
      id: `bg-${Date.now()}`,
      type: 'background',
      name: `${previewTitle} (${resolutionTier.toUpperCase()})`,
      url: previewUrl,
      videoUrl: previewVideoUrl ?? undefined,
      prompt: buildBackgroundPrompt(customPrompt, mood),
      source: 'ai',
      resolution: resolutionTier,
      createdAt: Date.now(),
    });
    setToast('Saved to Asset Gallery');
    setTimeout(() => setToast(null), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#86868B]">
            Scene Background &amp; Video Library
          </p>
          <h1 className="apple-display mt-0.5 text-2xl font-bold text-[#F5F5F7]">
            Environments &amp; Video Clips
          </h1>
          <p className="mt-1 max-w-[62ch] text-sm text-[#86868B]">
            Browse 18 categorized anime worlds (1376×768 native starter frames), export upscaled HD or 4K PNG backdrops, or render optional clips with your own video key.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[#26272c] bg-[#141519] p-1">
            {(['720p', '1080p', '4k'] as AssetResolutionTier[]).map((tier) => (
              <button
                key={tier}
                type="button"
                aria-pressed={resolutionTier === tier}
                onClick={() => setResolutionTier(tier)}
                className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold uppercase transition-colors ${
                  resolutionTier === tier
                    ? 'bg-[#f4f4f5] text-[#0d0e11]'
                    : 'text-[#a1a1aa] hover:text-white'
                }`}
              >
                {tier === '4k' ? '4K UHD' : tier.toUpperCase()}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSaveCurrentToStage}
            disabled={!previewUrl}
            className="studio-btn flex items-center gap-2 rounded-lg border border-[#26272c] bg-[#141519] px-3.5 py-2 text-xs font-medium text-[#e4e4e7] whitespace-nowrap hover:border-[#3f4048] disabled:opacity-40"
          >
            <MonitorPlay className="h-3.5 w-3.5" strokeWidth={1.5} />
            Use on Stage
          </button>

          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={!previewUrl || downloading}
            className="studio-btn flex items-center gap-2 rounded-lg border border-[#26272c] bg-[#141519] px-3.5 py-2 text-xs font-medium text-[#e4e4e7] whitespace-nowrap hover:border-[#3f4048] disabled:opacity-40"
          >
            {downloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
            ) : (
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            {previewVideoUrl
              ? 'Download MP4 Clip'
              : `Download ${dims.exportWidth}×${dims.exportHeight}`}
          </button>
        </div>
      </div>

      {queueStatus.busy && queueStatus.message && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[#2e2f36] bg-[#141519] px-4 py-2.5 text-xs text-[#d4d4d8]">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#e4e4e7]" strokeWidth={1.5} />
          <span className="font-medium tabular-nums">{queueStatus.message}</span>
        </div>
      )}

      {/* Widescreen 16:9 / 4K Preview Viewport */}
      <div className="overflow-hidden rounded-xl border border-[#26272c] bg-[#141519]">
        <div className="relative aspect-video w-full bg-zinc-900">
          {previewVideoUrl ? (
            <video
              src={previewVideoUrl}
              controls
              autoPlay
              loop
              muted
              className="h-full w-full object-cover"
            />
          ) : previewUrl ? (
            <StudioImage
              src={previewUrl}
              alt={`4K anime world: ${previewTitle}`}
              crossOrigin="anonymous"
              className="h-full w-full"
              imgClassName="object-cover"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-sm font-semibold text-[#f4f4f5]">
                {selectedPreset.name} — Ready to Render
              </p>
              <p className="max-w-md text-xs text-[#a1a1aa]">
                Click <span className="font-semibold text-white">Render {resolutionTier.toUpperCase()} Image</span> on the right to generate this backdrop in crisp {dims.exportWidth}×{dims.exportHeight}.
              </p>
            </div>
          )}

          {previewUrl && (
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/85 via-black/35 to-transparent px-4 pb-3 pt-10">
              <div>
                <p className="font-display text-sm font-semibold text-white">{previewTitle}</p>
                <p className="font-mono text-xs text-[#d4d4d8]">
                  {previewVideoUrl
                    ? `AI Video Motion Clip · ${settings.activeVideoProvider}`
                    : `${dims.genWidth}×${dims.genHeight} Preview · Upscaled ${dims.exportWidth}×${dims.exportHeight} (${resolutionTier.toUpperCase()}) Export`}
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddCopyToGallery}
                className="flex items-center gap-1.5 rounded-md border border-white/20 bg-black/70 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-black/90"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                Save Asset
              </button>
            </div>
          )}

          {(generating || generatingVideo) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0d0e11]/90 px-6 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-[#f4f4f5]" strokeWidth={1.5} />
              <p className="text-sm font-medium text-[#f4f4f5]">
                {generatingVideo
                  ? videoStatus || 'Generating AI motion video clip...'
                  : queueStatus.message ||
                    `Rendering ${resolutionTier.toUpperCase()} (${dims.exportWidth}×${dims.exportHeight}) backdrop...`}
              </p>
            </div>
          )}

          {toast && (
            <div className="studio-pop absolute left-1/2 top-3 -translate-x-1/2 rounded-md border border-[#3f4048] bg-[#141519]/95 px-3 py-1.5 text-xs font-medium text-[#f4f4f5]">
              {toast}
            </div>
          )}
        </div>
      </div>

      {/* Controls & Categorized 4K Pack Browser */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-3 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#F5F5F7]">Location Packs</h2>
            <span className="font-mono text-xs text-[#8891a2] tabular-nums">
              {filteredPresets.length} / {BACKGROUND_PRESETS.length} environments
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_TABS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                aria-pressed={categoryFilter === cat.id}
                onClick={() => setCategoryFilter(cat.id)}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  categoryFilter === cat.id
                    ? 'border-white/50 bg-white/10 text-white'
                    : 'border-[#26272c] bg-[#141519] text-[#a1a1aa] hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {filteredPresets.map((preset, idx) => {
              const active = selectedPreset.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  title={`${preset.name} — ${preset.mood}`}
                  onClick={() => handleSelectPreset(preset)}
                  className={`studio-card studio-card-rise group flex flex-col overflow-hidden rounded-lg border text-left ${
                    active
                      ? 'border-white/60 bg-[#1b1c21]'
                      : 'border-[#26272c] bg-[#141519] hover:border-[#3f4048]'
                  }`}
                  style={{ animationDelay: `${idx * 25}ms` }}
                >
                  <div
                    className="relative aspect-video w-full overflow-hidden bg-[#111114]"
                    style={{
                      background: `linear-gradient(135deg, ${preset.swatches[0] ?? '#181c25'}, ${preset.swatches[1] ?? preset.swatches[0] ?? '#111114'})`,
                    }}
                  >
                    {preset.starterImage ? (
                      <StudioImage
                        src={preset.starterImage}
                        alt={preset.name}
                        eager
                        placeholderBackground={`linear-gradient(135deg, ${preset.swatches[0] ?? '#181c25'}, ${preset.swatches[1] ?? preset.swatches[0] ?? '#111114'})`}
                        className="h-full w-full"
                        imgClassName="object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col justify-between p-2.5">
                        <span className="font-mono text-[9px] uppercase tracking-wider text-[#86868B]">
                          {preset.category || 'scenic'} · 1376×768 native
                        </span>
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
                  <div className="flex-1 p-2.5">
                    <p className="line-clamp-2 text-xs font-semibold leading-snug text-[#f4f4f5]">
                      {preset.name}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#a1a1aa]">
                      {preset.mood}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-4 xl:col-span-5">
          <div className="space-y-3 rounded-xl border border-[#26272c] bg-[#141519] p-4">
            <h2 className="text-sm font-semibold text-[#f4f4f5]">4K Art &amp; Pro Video Generator</h2>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-[#a1a1aa]">Environment Prompt</span>
              <textarea
                rows={4}
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Describe architecture, weather, time of day, and composition..."
                className="w-full resize-none rounded-lg border border-[#26272c] bg-[#0d0e11] p-3 text-xs leading-relaxed text-[#f4f4f5] placeholder-[#52525b]"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-[#a1a1aa]">Atmospheric Lighting</span>
              <select
                value={mood}
                title={mood}
                onChange={(e) => setMood(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 text-xs text-[#f4f4f5]"
              >
                {MOOD_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={generating || generatingVideo || !customPrompt.trim()}
                className="studio-btn flex w-full items-center justify-center gap-2 rounded-lg bg-[#f4f4f5] px-4 py-2.5 text-xs font-semibold text-[#0d0e11] hover:bg-white disabled:opacity-60"
              >
                {generating ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Layers className="h-4 w-4" strokeWidth={1.5} />
                )}
                {isPaidAiActive
                  ? `Render ${resolutionTier.toUpperCase()} Visual (${settings.activeImageProvider})`
                  : `Render ${resolutionTier.toUpperCase()} Image (Free Flux + Upscaler)`}
              </button>

              <button
                type="button"
                onClick={() => void handleGenerateVideoClip()}
                disabled={generating || generatingVideo || !customPrompt.trim()}
                className={`studio-btn flex w-full items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold ${
                  hasPaidVideoGenerator
                    ? 'border-white/40 bg-[#1b1c21] text-white hover:border-white/60'
                    : 'border-[#26272c] bg-[#0d0e11] text-[#a1a1aa] hover:border-[#3f4048] hover:text-white'
                } disabled:opacity-60`}
              >
                {generatingVideo ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                ) : hasPaidVideoGenerator ? (
                  <Video className="h-4 w-4 text-[#e4e4e7]" strokeWidth={1.5} />
                ) : (
                  <KeyRound className="h-3.5 w-3.5" strokeWidth={1.5} />
                )}
                {hasPaidVideoGenerator
                  ? `Animate Video Clip (${settings.activeVideoProvider.toUpperCase()})`
                  : 'Connect Paid Video AI (Fal Kling v2 / Veo / Runway / Luma)'}
              </button>
            </div>

            {errorMsg && (() => {
              if (errorIsVideo && settings.activeVideoProvider !== 'none') {
                const friendly = describeVideoApiError(errorMsg, settings.activeVideoProvider);
                return (
                  <div className="space-y-2 rounded-xl border border-white/[0.14] bg-[#0B0B0D] px-3.5 py-3 text-xs text-[#F5F5F7]">
                    <span className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.5} />
                      <span className="text-[11px] leading-snug text-[#F5F5F7]">{friendly.reason}</span>
                    </span>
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
                <div className="flex items-start justify-between gap-2 rounded-md border border-amber-500/30 bg-[#1a1612] px-3 py-2 text-xs text-amber-200">
                  <span className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.5} />
                    {errorMsg}
                  </span>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => {
                      setErrorIsVideo(false);
                      void handleGenerate();
                    }}
                    className="shrink-0 rounded border border-amber-400/40 px-2 py-0.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/15"
                  >
                    Retry
                  </button>
                </div>
              );
            })()}
          </div>

          {/* Unified + Import Media Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleMediaDrop}
            className={`space-y-2.5 rounded-xl border p-4 transition-colors ${
              dragActive
                ? 'border-white/50 bg-white/10'
                : 'border-dashed border-[#2e2f36] bg-[#141519]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#f4f4f5]">Import Media</p>
                <p className="text-[11px] text-[#a1a1aa]">
                  Drop or browse PNG, JPG, WebP, MP4, or WebM to use as a backdrop or video plate.
                </p>
              </div>
              <button
                type="button"
                disabled={importingMedia}
                onClick={() => mediaInputRef.current?.click()}
                className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[#2e2f36] bg-[#1b1c21] px-3 py-1.5 text-xs font-semibold text-[#e4e4e7] hover:border-[#4b4d58] disabled:opacity-60"
              >
                {importingMedia ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
                )}
                Import Media
              </button>
              <input
                ref={mediaInputRef}
                type="file"
                accept={ACCEPTED_MEDIA_ACCEPT}
                onChange={(e) => {
                  void handleImportMediaFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>

            {importError && (
              <p role="alert" className="rounded-md border border-rose-500/40 bg-rose-950/35 px-3 py-1.5 text-[11px] text-rose-200">
                {importError}
              </p>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-[#26272c] bg-[#141519] p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[#e4e4e7]">
              <span className="flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 text-[#a1a1aa]" strokeWidth={1.5} />
                Locked 4K Art Direction
              </span>
              <span className="flex items-center gap-1 font-mono text-[10px] text-[#a1a1aa]">
                <Film className="h-3 w-3" strokeWidth={1.5} />
                16:9 / 4K
              </span>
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
