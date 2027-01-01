import { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Subtitles,
  Volume2,
  X,
} from 'lucide-react';
import { AvatarConfig, StoryProject, StudioAsset } from '../types/studio';
import {
  ExportResolutionPreset,
  getSupportedVideoMimeTypes,
  renderTimelineToVideoBlob,
} from '../lib/videoRenderer';
import {
  ThumbnailStyleId,
  buildAutoThumbnailHook,
  buildYouTubeUploadKit,
  renderYouTubeThumbnailDataUrl,
} from '../lib/thumbnailGenerator';
import { formatDurationLabel } from '../lib/constants';
import { useModalAccessibility } from '../hooks/useModalAccessibility';

interface ExportVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: StoryProject;
  assets: StudioAsset[];
  avatarConfig?: AvatarConfig;
  onToast?: (message: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

function formatSrtTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds - Math.floor(seconds)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(
    2,
    '0'
  )},${String(ms).padStart(3, '0')}`;
}

export function ExportVideoModal({
  isOpen,
  onClose,
  project,
  assets,
  avatarConfig,
  onToast,
}: ExportVideoModalProps) {
  const formats = useMemo(() => getSupportedVideoMimeTypes(), []);
  const [modalTab, setModalTab] = useState<'video' | 'youtube'>('video');
  const [selectedMime, setSelectedMime] = useState(formats[0]?.mime ?? 'video/webm');
  const [resolutionPreset, setResolutionPreset] = useState<ExportResolutionPreset>('720p');
  const [includeSubtitles, setIncludeSubtitles] = useState(true);
  const [includeAmbientPad, setIncludeAmbientPad] = useState(true);
  const [enableBgm, setEnableBgm] = useState(project.autoBgmEnabled !== false);
  const [exportChunk, setExportChunk] = useState<string>('all');

  const [thumbHook, setThumbHook] = useState(
    project.thumbnailHookText || buildAutoThumbnailHook(project.title)
  );
  const [thumbStyle, setThumbStyle] = useState<ThumbnailStyleId>('gold');
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [thumbLoading, setThumbLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [sceneLabel, setSceneLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultExt, setResultExt] = useState<'mp4' | 'webm'>('webm');
  const [hasVoice, setHasVoice] = useState(false);
  const [zipping, setZipping] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  useModalAccessibility(isOpen, () => !rendering && onClose(), modalRef, rendering);

  const safeScenes = useMemo(() => (Array.isArray(project?.scenes) ? project.scenes : []), [project?.scenes]);
  const safeTitle = (project?.title ?? '').trim() || 'InkFrame Story';
  const safeAssets = useMemo(() => (Array.isArray(assets) ? assets : []), [assets]);

  const uploadKit = useMemo(() => {
    try {
      return buildYouTubeUploadKit({ ...project, title: safeTitle, scenes: safeScenes });
    } catch {
      return {
        titleIdeas: [safeTitle],
        description: safeTitle,
        chaptersText: '',
        tags: 'animated story, what if story',
      };
    }
  }, [project, safeTitle, safeScenes]);

  const fullDurationSec = useMemo(
    () => safeScenes.reduce((sum, s) => sum + Math.max(1, s?.durationSec || 1), 0),
    [safeScenes]
  );

  const chunkOptions = useMemo(() => {
    const opts: Array<{ id: string; label: string; startIdx: number; endIdx: number }> = [
      {
        id: 'all',
        label: `Full Timeline (${safeScenes.length} scenes · ${formatDurationLabel(fullDurationSec)})`,
        startIdx: 0,
        endIdx: Math.max(0, safeScenes.length - 1),
      },
    ];

    if (safeScenes.length <= 10) return opts;

    // Group by Chapter / Act cleanly for long-form 15m, 20m, 1h+ builds
    const hasActs = safeScenes.some((s) => typeof s?.actNumber === 'number' && s.actNumber > 1);
    if (hasActs) {
      let part = 1;
      let startIdx = 0;
      let currentAct = safeScenes[0]?.actNumber ?? 1;
      for (let i = 1; i <= safeScenes.length; i++) {
        const nextAct = safeScenes[i]?.actNumber ?? currentAct;
        const chunkLen = i - startIdx;
        if (i === safeScenes.length || (nextAct !== currentAct && chunkLen >= 4) || chunkLen >= 24) {
          const endIdx = i - 1;
          const chunkSec = safeScenes
            .slice(startIdx, endIdx + 1)
            .reduce((sum, s) => sum + Math.max(1, s?.durationSec || 1), 0);
          opts.push({
            id: `act-${part}-${startIdx}-${endIdx}`,
            label: `Part ${part} (Act ${currentAct} · Scenes ${startIdx + 1}–${endIdx + 1} · ${formatDurationLabel(chunkSec)})`,
            startIdx,
            endIdx,
          });
          part += 1;
          startIdx = i;
          currentAct = nextAct;
        }
      }
      if (opts.length > 2) return opts;
    }

    const size = fullDurationSec > 900 ? 15 : 10;
    for (let i = 0; i < safeScenes.length; i += size) {
      const endIdx = Math.min(safeScenes.length - 1, i + size - 1);
      const chunkSec = safeScenes
        .slice(i, endIdx + 1)
        .reduce((sum, s) => sum + Math.max(1, s?.durationSec || 1), 0);
      opts.push({
        id: `${i}-${endIdx}`,
        label: `Part ${Math.floor(i / size) + 1} · Scenes ${i + 1}–${endIdx + 1} (${formatDurationLabel(chunkSec)})`,
        startIdx: i,
        endIdx,
      });
    }
    return opts;
  }, [safeScenes, fullDurationSec]);

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    const hook = project?.thumbnailHookText?.trim() || buildAutoThumbnailHook(safeTitle);
    setThumbHook(hook);
    setThumbLoading(true);
    void renderYouTubeThumbnailDataUrl(
      { ...project, title: safeTitle, scenes: safeScenes },
      hook,
      thumbStyle,
      avatarConfig
    )
      .then((url) => {
        if (alive) setThumbUrl(url);
      })
      .catch(() => {
        if (alive) setThumbUrl(safeScenes[0]?.backgroundUrl ?? null);
      })
      .finally(() => {
        if (alive) setThumbLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [isOpen, modalTab, project, safeTitle, safeScenes, thumbStyle, avatarConfig]);

  if (!isOpen) return null;

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const activeRange = chunkOptions.find((o) => o.id === exportChunk) ?? chunkOptions[0];
  const rangedScenes = safeScenes.slice(activeRange.startIdx, activeRange.endIdx + 1);
  const totalSec = rangedScenes.reduce((sum, s) => sum + Math.max(1, s?.durationSec || 1), 0);
  const voiceScenesCount = rangedScenes.filter((s) => Boolean(s?.audioUrl)).length;

  const handleDownloadSrt = () => {
    let cursor = 0;
    const srt = rangedScenes
      .map((s, idx) => {
        const dur = Math.max(1, s.durationSec);
        const block = `${idx + 1}\n${formatSrtTime(cursor)} --> ${formatSrtTime(
          cursor + dur
        )}\n${s.narration}\n`;
        cursor += dur;
        return block;
      })
      .join('\n');
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${project.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 36) || 'inkframe'}-subtitles.srt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onToast?.('Captions (.srt) downloaded', 'success');
  };

  const handleRender = async () => {
    setRendering(true);
    setErrorMsg(null);
    setProgress(0);
    if (resultUrl) {
      URL.revokeObjectURL(resultUrl);
      setResultUrl(null);
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const chosenFormat = formats.find((f) => f.mime === selectedMime) ?? formats[0];
      const { blob, hasVoiceTracks } = await renderTimelineToVideoBlob({
        project,
        mimeType: selectedMime,
        includeSubtitles,
        includeAmbientPad,
        sfxVolume: project.sfxVolume ?? 0.55,
        enableBgm,
        bgmVolume: project.bgmVolume ?? 0.34,
        resolutionPreset,
        avatarConfig,
        sceneRange:
          exportChunk === 'all'
            ? undefined
            : { startIdx: activeRange.startIdx, endIdx: activeRange.endIdx },
        signal: controller.signal,
        onProgress: (info) => {
          setProgress(info.percent);
          setSceneLabel(info.sceneLabel);
        },
      });
      const url = URL.createObjectURL(blob);
      setResultUrl(url);
      setResultExt(chosenFormat.ext);
      setHasVoice(hasVoiceTracks);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setRendering(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleDownloadVideo = () => {
    if (!resultUrl) return;
    const slug = project.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 42);
    const link = document.createElement('a');
    link.href = resultUrl;
    link.download = `${slug || 'inkframe-video'}.${resultExt}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    onToast?.(`Video downloaded (.${resultExt.toUpperCase()})`, 'success');
  };

  const handleExportZip = async () => {
    setZipping(true);
    try {
      const zip = new JSZip();
      const spritesFolder = zip.folder('sprites');
      const bgFolder = zip.folder('backgrounds');
      const scriptFolder = zip.folder('script');

      for (let i = 0; i < safeAssets.length; i++) {
        const asset = safeAssets[i];
        if (!asset?.url) continue;
        try {
          const resp = await fetch(asset.url);
          const blob = await resp.blob();
          const safe = (asset.name || `asset-${i + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, '-');
          const ext = blob.type.includes('jpeg') ? 'jpg' : 'png';
          if (asset.type === 'sprite') {
            spritesFolder?.file(`${String(i + 1).padStart(2, '0')}-${safe}.${ext}`, blob);
          } else {
            bgFolder?.file(`${String(i + 1).padStart(2, '0')}-${safe}.${ext}`, blob);
          }
        } catch {
          // Skip unreachable image
        }
      }

      const txt = project.scenes
        .map(
          (s) =>
            `## Scene ${s.chapterNumber}: ${s.chapterTitle} (${s.durationSec}s · ${s.cameraMotion})\n[Expression: ${s.expression} | Background: ${s.backgroundPreset}]\n${s.narration}\n`
        )
        .join('\n');
      scriptFolder?.file('script.txt', txt);
      scriptFolder?.file('timeline.json', JSON.stringify(project, null, 2));

      let cursor = 0;
      const srt = project.scenes
        .map((s, idx) => {
          const dur = Math.max(1, s.durationSec);
          const block = `${idx + 1}\n${formatSrtTime(cursor)} --> ${formatSrtTime(
            cursor + dur
          )}\n${s.narration}\n`;
          cursor += dur;
          return block;
        })
        .join('\n');
      scriptFolder?.file('subtitles.srt', srt);

      const content = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(content);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${project.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 36)}-bundle.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      onToast?.('Asset Pack (.zip) downloaded', 'success');
    } catch {
      onToast?.('Could not build Asset Pack ZIP', 'error');
    } finally {
      setZipping(false);
    }
  };

  return (
    <div
      data-lenis-prevent
      className="studio-backdrop-enter fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/75 p-4"
      onClick={() => !rendering && onClose()}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        tabIndex={-1}
        className="studio-modal-enter flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#26272c] bg-[#141519] shadow-2xl focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#26272c] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Film className="h-5 w-5 text-[#e4e4e7]" strokeWidth={1.5} />
            <div>
              <h2 id="export-modal-title" className="font-display text-base font-bold text-[#f4f4f5]">
                Export Video (60fps Studio Render)
              </h2>
              <p className="text-xs text-[#a1a1aa] tabular-nums">
                {project.scenes.length} anime scenes · {formatDurationLabel(totalSec)} · SFX, transitions &amp; subtitles baked in
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={rendering}
            onClick={onClose}
            aria-label="Close export modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#26272c] bg-[#1b1c21] text-[#a1a1aa] hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Tab Switcher */}
        <div role="tablist" aria-label="Export mode" className="flex shrink-0 gap-1 border-b border-[#26272c] bg-[#0d0e11] px-6 py-2">
          <button
            type="button"
            role="tab"
            aria-selected={modalTab === 'video'}
            onClick={() => setModalTab('video')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              modalTab === 'video'
                ? 'bg-[#f4f4f5] text-[#0d0e11]'
                : 'text-[#a1a1aa] hover:bg-[#1b1c21] hover:text-white'
            }`}
          >
            <Film className="h-3.5 w-3.5" strokeWidth={1.5} />
            Video Export
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modalTab === 'youtube'}
            onClick={() => setModalTab('youtube')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              modalTab === 'youtube'
                ? 'bg-[#f4f4f5] text-[#0d0e11]'
                : 'text-[#a1a1aa] hover:bg-[#1b1c21] hover:text-white'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
            Thumbnail &amp; YouTube Kit
          </button>
        </div>

        {/* Body */}
        {modalTab === 'youtube' ? (
          <div data-lenis-prevent className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 py-5">
            <div className="space-y-3 rounded-lg border border-[#26272c] bg-[#0d0e11] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#f4f4f5]">
                  Auto YouTube Thumbnail (1280×720)
                </p>
                {thumbUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      const link = document.createElement('a');
                      link.href = thumbUrl;
                      link.download = `thumbnail-${safeTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}.png`;
                      document.body.appendChild(link);
                      link.click();
                      link.remove();
                      onToast?.('Thumbnail PNG (1280×720) downloaded', 'success');
                    }}
                    className="studio-btn flex items-center gap-1.5 rounded-md bg-[#f4f4f5] px-3 py-1.5 text-[11px] font-semibold text-[#0d0e11] hover:bg-white"
                  >
                    <Download className="h-3 w-3" strokeWidth={1.5} />
                    Download PNG
                  </button>
                )}
              </div>

              <div className="relative aspect-video w-full overflow-hidden rounded-md border border-[#26272c] bg-[#0d0e11]">
                {thumbUrl ? (
                  <img src={thumbUrl} alt="YouTube thumbnail" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-[#a1a1aa]">
                    {thumbLoading ? 'Rendering thumbnail...' : 'Click Refresh to generate'}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={thumbHook}
                  onChange={(e) => setThumbHook(e.target.value)}
                  className="h-9 min-w-[180px] flex-1 rounded-md border border-[#26272c] bg-[#141519] px-3 text-xs font-bold uppercase text-[#f4f4f5]"
                />
                <select
                  value={thumbStyle}
                  onChange={(e) => setThumbStyle(e.target.value as ThumbnailStyleId)}
                  className="h-9 rounded-md border border-[#26272c] bg-[#141519] px-2.5 text-xs text-[#f4f4f5]"
                >
                  <option value="gold">Studio Gold</option>
                  <option value="crimson">Crimson Threat</option>
                  <option value="ice">Ice Electric</option>
                </select>
                <button
                  type="button"
                  disabled={thumbLoading}
                  onClick={async () => {
                    setThumbLoading(true);
                    try {
                      setThumbUrl(
                        await renderYouTubeThumbnailDataUrl(project, thumbHook, thumbStyle, avatarConfig)
                      );
                    } finally {
                      setThumbLoading(false);
                    }
                  }}
                  className="studio-btn flex h-9 items-center gap-1.5 rounded-md border border-[#26272c] bg-[#1b1c21] px-3 text-xs font-semibold text-[#f4f4f5] hover:border-[#3f4048]"
                >
                  {thumbLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} /> : <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />}
                  Refresh
                </button>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-[#26272c] bg-[#1b1c21] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#f4f4f5]">Description &amp; Timestamped Chapters</span>
                <button
                  type="button"
                  onClick={() => void copyText('desc', uploadKit.description)}
                  className="flex items-center gap-1 text-[11px] font-medium text-[#d4d4d8] hover:text-white"
                >
                  {copiedKey === 'desc' ? <Check className="h-3 w-3" strokeWidth={1.5} /> : <Copy className="h-3 w-3" strokeWidth={1.5} />}
                  {copiedKey === 'desc' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <textarea
                readOnly
                rows={6}
                value={uploadKit.description}
                className="w-full resize-none rounded-md border border-[#26272c] bg-[#0d0e11] p-2.5 font-mono text-[11px] leading-relaxed text-[#d4d4d8]"
              />
            </div>

            <div className="space-y-2 rounded-lg border border-[#26272c] bg-[#1b1c21] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#f4f4f5]">SEO Tags</span>
                <button
                  type="button"
                  onClick={() => void copyText('tags', uploadKit.tags)}
                  className="flex items-center gap-1 text-[11px] font-medium text-[#d4d4d8] hover:text-white"
                >
                  {copiedKey === 'tags' ? <Check className="h-3 w-3" strokeWidth={1.5} /> : <Copy className="h-3 w-3" strokeWidth={1.5} />}
                  {copiedKey === 'tags' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="rounded-md border border-[#26272c] bg-[#0d0e11] p-2.5 font-mono text-[11px] text-[#d4d4d8]">
                {uploadKit.tags}
              </p>
            </div>
          </div>
        ) : (
        <div data-lenis-prevent className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-6 py-5">
          {/* Resolution, Aspect & Format */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-[#a1a1aa]">Aspect Ratio &amp; Resolution</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: '720p', title: '16:9 HD', desc: '1280×720 · Fast' },
                  { id: '1080p', title: '16:9 Full HD', desc: '1920×1080 · 12Mbps' },
                  { id: '4k', title: '16:9 4K UHD', desc: '3840×2160 · 24Mbps' },
                  { id: 'shorts-9x16', title: '9:16 Vertical', desc: '1080×1920 · Shorts/TikTok' },
                ] as Array<{ id: ExportResolutionPreset; title: string; desc: string }>
              ).map((preset) => {
                const active = resolutionPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    disabled={rendering}
                    onClick={() => setResolutionPreset(preset.id)}
                    className={`studio-btn rounded-lg border px-3 py-2 text-left ${
                      active
                        ? 'border-white/60 bg-white/10 text-white'
                        : 'border-[#26272c] bg-[#0d0e11] text-[#d4d4d8] hover:border-[#3f4048]'
                    }`}
                  >
                    <p className="text-xs font-semibold">{preset.title}</p>
                    <p className="mt-0.5 font-mono text-[10px] opacity-80">{preset.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-[#a1a1aa]">Video Container</span>
                <select
                  value={selectedMime}
                  disabled={rendering}
                  onChange={(e) => setSelectedMime(e.target.value)}
                  className="h-10 rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 text-xs text-[#f4f4f5]"
                >
                  {formats.map((f) => (
                    <option key={f.mime} value={f.mime}>
                      {f.label} (.{f.ext})
                    </option>
                  ))}
                </select>
              </label>

              {chunkOptions.length > 1 && (
                <label className="flex flex-col gap-1.5">
                  <span className="flex items-center justify-between text-xs font-medium text-[#a1a1aa]">
                    <span>Export by Chapter / Act</span>
                    {fullDurationSec > 900 && (
                      <span className="font-mono text-[10px] text-[#a1a1aa]">
                        15m+ Safe Chunk Mode
                      </span>
                    )}
                  </span>
                  <select
                    value={exportChunk}
                    disabled={rendering}
                    onChange={(e) => setExportChunk(e.target.value)}
                    className="h-9 rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 text-xs text-[#f4f4f5]"
                  >
                    {chunkOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="flex flex-col justify-center gap-2 rounded-lg border border-[#26272c] bg-[#1b1c21] px-3.5 py-2.5 text-xs">
              <label className="flex cursor-pointer items-center gap-2 text-[#e4e4e7]">
                <input
                  type="checkbox"
                  checked={includeSubtitles}
                  disabled={rendering}
                  onChange={(e) => setIncludeSubtitles(e.target.checked)}
                  className="accent-[#f4f4f5]"
                />
                Burn in YouTube subtitles
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-[#e4e4e7]">
                <input
                  type="checkbox"
                  checked={includeAmbientPad}
                  disabled={rendering}
                  onChange={(e) => setIncludeAmbientPad(e.target.checked)}
                  className="accent-[#f4f4f5]"
                />
                Include SFX, risers, booms &amp; rain
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-[#e4e4e7]">
                <input
                  type="checkbox"
                  checked={enableBgm}
                  disabled={rendering || !includeAmbientPad}
                  onChange={(e) => setEnableBgm(e.target.checked)}
                  className="accent-[#f4f4f5]"
                />
                Include auto-ducked storytelling BGM
              </label>
            </div>
          </div>

          {/* Audio Status Note */}
          <div className="flex items-start gap-2.5 rounded-lg border border-[#26272c] bg-[#1b1c21] p-3.5 text-xs text-[#a1a1aa]">
            <Volume2 className="mt-0.5 h-4 w-4 shrink-0 text-[#d4d4d8]" strokeWidth={1.5} />
            <p className="leading-relaxed">
              {voiceScenesCount > 0 ? (
                <>
                  <strong className="text-[#f4f4f5]">
                    {voiceScenesCount} of {safeScenes.length} scenes
                  </strong>{' '}
                  have studio MP3 voiceover audio attached and will be muxed straight into the downloaded video.
                </>
              ) : (
                <>
                  In zero-key browser mode, your device&apos;s neural voice plays live during Timeline preview. To bake spoken voice directly into the exported video file, add an OpenAI key in <strong className="text-[#f4f4f5]">API Keys &amp; Models</strong> or upload an MP3 inside the Script tab.
                </>
              )}
            </p>
          </div>

          {/* Live Rendering Progress */}
          {rendering && (
            <div className="space-y-2.5 rounded-lg border border-[#2e2f36] bg-[#1b1c21] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-medium text-[#f4f4f5]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                  {sceneLabel || 'Preparing canvas frames...'}
                </span>
                <span className="font-mono font-semibold text-[#f4f4f5] tabular-nums">
                  {progress}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#0d0e11]">
                <div
                  className="h-full bg-[#f4f4f5] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#a1a1aa]">
                <span>Keep this tab active while recording at 60fps.</span>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="font-medium text-rose-300 hover:underline"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {errorMsg}
            </p>
          )}

          {/* Completed Video Preview */}
          {resultUrl && !rendering && (
            <div className="space-y-3 rounded-lg border border-[#26272c] bg-[#0d0e11] p-3">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
                <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} />
                Video rendered successfully
                {hasVoice ? ' with voiceover audio!' : ' (ready for upload or voiceover layer).'}
              </div>
              <video
                src={resultUrl}
                controls
                className="aspect-video w-full rounded-md bg-black"
              />
              <button
                type="button"
                onClick={handleDownloadVideo}
                className="studio-btn flex w-full items-center justify-center gap-2 rounded-lg bg-[#f4f4f5] px-4 py-2.5 text-xs font-semibold text-[#0d0e11] hover:bg-white"
              >
                <Download className="h-4 w-4" strokeWidth={1.5} />
                Download .{resultExt.toUpperCase()} Video
              </button>
            </div>
          )}
        </div>
        )}

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#26272c] bg-[#141519] px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={rendering || zipping}
              onClick={() => void handleExportZip()}
              className="studio-btn flex items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#1b1c21] px-3 py-2 text-xs font-medium text-[#e4e4e7] hover:border-[#3f4048] disabled:opacity-50"
            >
              {zipping ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} /> : <Archive className="h-3.5 w-3.5" strokeWidth={1.5} />}
              Asset Pack (.zip)
            </button>
            <button
              type="button"
              disabled={rendering}
              onClick={handleDownloadSrt}
              className="studio-btn flex items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#1b1c21] px-3 py-2 text-xs font-medium text-[#e4e4e7] hover:border-[#3f4048] disabled:opacity-50"
            >
              <Subtitles className="h-3.5 w-3.5 text-[#a1a1aa]" strokeWidth={1.5} />
              Download Captions (.srt)
            </button>
          </div>

          <button
            type="button"
            disabled={rendering}
            onClick={() => void handleRender()}
            className="studio-btn flex items-center gap-2 rounded-lg bg-[#f4f4f5] px-5 py-2 text-xs font-semibold text-[#0d0e11] hover:bg-white disabled:opacity-60"
          >
            {rendering ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
            ) : (
              <Film className="h-4 w-4" strokeWidth={1.5} />
            )}
            {rendering ? 'Rendering Video...' : 'Render & Download Video'}
          </button>
        </div>
      </div>
    </div>
  );
}
