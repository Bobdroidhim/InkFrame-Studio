import { useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Volume2,
  X,
} from 'lucide-react';
import { AvatarConfig, StoryProject, StudioAsset } from '../types/studio';
import {
  getSupportedVideoMimeTypes,
  renderTimelineToVideoBlob,
} from '../lib/videoRenderer';

interface ExportVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: StoryProject;
  assets: StudioAsset[];
  avatarConfig?: AvatarConfig;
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
}: ExportVideoModalProps) {
  const formats = useMemo(() => getSupportedVideoMimeTypes(), []);
  const [selectedMime, setSelectedMime] = useState(formats[0]?.mime ?? 'video/webm');
  const [includeSubtitles, setIncludeSubtitles] = useState(true);
  const [includeAmbientPad, setIncludeAmbientPad] = useState(true);

  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [sceneLabel, setSceneLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultExt, setResultExt] = useState<'mp4' | 'webm'>('webm');
  const [hasVoice, setHasVoice] = useState(false);
  const [zipping, setZipping] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  if (!isOpen) return null;

  const totalSec = project.scenes.reduce((sum, s) => sum + Math.max(1, s.durationSec), 0);
  const voiceScenesCount = project.scenes.filter((s) => Boolean(s.audioUrl)).length;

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
        avatarConfig,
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
  };

  const handleExportZip = async () => {
    setZipping(true);
    try {
      const zip = new JSZip();
      const spritesFolder = zip.folder('sprites');
      const bgFolder = zip.folder('backgrounds');
      const scriptFolder = zip.folder('script');

      for (let i = 0; i < assets.length; i++) {
        const asset = assets[i];
        try {
          const resp = await fetch(asset.url);
          const blob = await resp.blob();
          const safe = asset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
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
    } finally {
      setZipping(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={() => !rendering && onClose()}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#2a2f3c] bg-[#111318] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#222630] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Film className="h-5 w-5 text-[#f59e0b]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#f1f3f5]">
                Export Video (1280×720 · 30fps)
              </h2>
              <p className="text-xs text-[#8d95a6] tabular-nums">
                {project.scenes.length} scenes · {Math.round(totalSec)}s total · rendered directly in your browser
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={rendering}
            onClick={onClose}
            aria-label="Close export modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2a2f3c] bg-[#171a21] text-[#9098a9] hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 overflow-y-auto px-6 py-5">
          {/* Format & Options */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[#b5bcc9]">Video Format</span>
              <select
                value={selectedMime}
                disabled={rendering}
                onChange={(e) => setSelectedMime(e.target.value)}
                className="h-10 rounded-lg border border-[#2b303c] bg-[#0c0e13] px-3 text-xs text-[#f1f3f5]"
              >
                {formats.map((f) => (
                  <option key={f.mime} value={f.mime}>
                    {f.label} (.{f.ext})
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col justify-center gap-2 rounded-lg border border-[#252935] bg-[#14171e] px-3.5 py-2.5 text-xs">
              <label className="flex cursor-pointer items-center gap-2 text-[#dce1ea]">
                <input
                  type="checkbox"
                  checked={includeSubtitles}
                  disabled={rendering}
                  onChange={(e) => setIncludeSubtitles(e.target.checked)}
                  className="accent-[#f59e0b]"
                />
                Burn in YouTube subtitles
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-[#dce1ea]">
                <input
                  type="checkbox"
                  checked={includeAmbientPad}
                  disabled={rendering}
                  onChange={(e) => setIncludeAmbientPad(e.target.checked)}
                  className="accent-[#f59e0b]"
                />
                Include subtle ambient audio bed
              </label>
            </div>
          </div>

          {/* Audio Status Note */}
          <div className="flex items-start gap-2.5 rounded-lg border border-[#252935] bg-[#14171e] p-3.5 text-xs text-[#a5aebf]">
            <Volume2 className="mt-0.5 h-4 w-4 shrink-0 text-[#f59e0b]" />
            <p className="leading-relaxed">
              {voiceScenesCount > 0 ? (
                <>
                  <strong className="text-[#f1f3f5]">
                    {voiceScenesCount} of {project.scenes.length} scenes
                  </strong>{' '}
                  have studio MP3 voiceover audio attached and will be muxed straight into the downloaded video.
                </>
              ) : (
                <>
                  In zero-key browser mode, your device&apos;s neural voice plays live during Timeline preview. To bake spoken voice directly into the exported video file, add an OpenAI key in <strong className="text-[#f1f3f5]">API Keys &amp; Models</strong> or upload an MP3 inside the Script tab.
                </>
              )}
            </p>
          </div>

          {/* Live Rendering Progress */}
          {rendering && (
            <div className="space-y-2.5 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/10 p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-medium text-[#fcd34d]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {sceneLabel || 'Preparing canvas frames...'}
                </span>
                <span className="font-mono font-semibold text-[#fcd34d] tabular-nums">
                  {progress}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#0c0e13]">
                <div
                  className="h-full bg-[#f59e0b] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#c5cbd6]">
                <span>Keep this tab active while recording at 30fps.</span>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="font-medium text-red-300 hover:underline"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {errorMsg}
            </p>
          )}

          {/* Completed Video Preview */}
          {resultUrl && !rendering && (
            <div className="space-y-3 rounded-lg border border-[#2c313d] bg-[#0c0e13] p-3">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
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
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2.5 text-xs font-semibold text-[#0c0d10] hover:bg-[#fbbf24]"
              >
                <Download className="h-4 w-4" />
                Download .{resultExt.toUpperCase()} Video
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#222630] px-6 py-3.5">
          <button
            type="button"
            disabled={rendering || zipping}
            onClick={() => void handleExportZip()}
            className="flex items-center gap-2 rounded-lg border border-[#2c313d] bg-[#171a21] px-3.5 py-2 text-xs font-medium text-[#d4dae4] hover:border-[#495164] disabled:opacity-50"
          >
            {zipping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
            Download Asset Pack (.zip)
          </button>

          <button
            type="button"
            disabled={rendering}
            onClick={() => void handleRender()}
            className="flex items-center gap-2 rounded-lg bg-[#f59e0b] px-5 py-2 text-xs font-semibold text-[#0c0d10] hover:bg-[#fbbf24] disabled:opacity-60"
          >
            {rendering ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Film className="h-4 w-4" />
            )}
            {rendering ? 'Rendering Video...' : 'Render & Download Video'}
          </button>
        </div>
      </div>
    </div>
  );
}
