import { DragEvent, PointerEvent, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Sparkles,
  Subtitles,
  Trash2,
  User,
  Video,
  Volume2,
} from 'lucide-react';
import { StudioAsset, TimelineScene } from '../types/studio';
import {
  CAMERA_MOTION_PRESETS,
  EXPRESSION_PRESETS,
  formatDurationLabel,
} from '../lib/constants';
import { StudioImage } from './StudioImage';

interface MultiTrackTimelineProps {
  scenes: TimelineScene[];
  activeSceneId: string | null;
  currentTimeSec: number;
  isPlaying?: boolean;
  onSelectScene: (sceneId: string, startSec: number) => void;
  onScrub: (sec: number) => void;
  onAddScene: () => void;
  onDuplicateScene: (sceneId: string) => void;
  onMoveScene?: (sceneId: string, dir: -1 | 1) => void;
  onDeleteScene: (sceneId: string) => void;
  onRegenerateScene?: (sceneId: string) => void;
  onDropAssetOnScene: (sceneId: string, asset: StudioAsset) => void;
  onQuickSwapCamera: (sceneId: string) => void;
  sfxVolume?: number;
  onSfxVolumeChange?: (vol: number) => void;
  onAutoDirectFx?: () => void;
}

const PX_PER_SEC = 18;

export function MultiTrackTimeline({
  scenes,
  activeSceneId,
  currentTimeSec,
  isPlaying = false,
  onSelectScene,
  onScrub,
  onAddScene,
  onDuplicateScene,
  onMoveScene,
  onDeleteScene,
  onRegenerateScene,
  onDropAssetOnScene,
  onQuickSwapCamera,
  sfxVolume = 0.55,
  onSfxVolumeChange,
  onAutoDirectFx,
}: MultiTrackTimelineProps) {
  const scrubbingRef = useRef(false);
  const totalDuration = useMemo(
    () => scenes.reduce((sum, s) => sum + Math.max(2, s.durationSec), 0),
    [scenes]
  );

  const pxPerSec = useMemo(
    () => (totalDuration > 300 ? Math.max(2.2, 5400 / totalDuration) : PX_PER_SEC),
    [totalDuration]
  );

  const layout = useMemo(() => {
    let cursor = 0;
    return scenes.map((scene) => {
      const dur = Math.max(2, scene.durationSec);
      const start = cursor;
      cursor += dur;
      return {
        scene,
        start,
        duration: dur,
        widthPx: Math.min(240, Math.max(114, dur * pxPerSec)),
      };
    });
  }, [scenes, pxPerSec]);

  const totalWidthPx = useMemo(
    () => Math.max(700, layout.reduce((sum, item) => sum + item.widthPx + 4, 0)),
    [layout]
  );

  const playheadLeftPx = useMemo(() => {
    for (let i = 0; i < layout.length; i++) {
      const item = layout[i];
      if (!isPlaying && activeSceneId && item.scene.id === activeSceneId) {
        const localFrac = Math.max(0, Math.min(1, (currentTimeSec - item.start) / item.duration));
        const preceding = layout.slice(0, i).reduce((acc, x) => acc + x.widthPx + 4, 0);
        return preceding + localFrac * item.widthPx;
      }
    }
    for (let i = 0; i < layout.length; i++) {
      const item = layout[i];
      if (currentTimeSec < item.start + item.duration || i === layout.length - 1) {
        const localFrac = Math.max(0, Math.min(1, (currentTimeSec - item.start) / item.duration));
        const preceding = layout.slice(0, i).reduce((acc, x) => acc + x.widthPx + 4, 0);
        return preceding + localFrac * item.widthPx;
      }
    }
    return 0;
  }, [layout, currentTimeSec, isPlaying, activeSceneId]);

  const scrubAtClientX = (el: HTMLDivElement, clientX: number) => {
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, clientX - rect.left);
    let acc = 0;
    for (const item of layout) {
      if (x <= acc + item.widthPx) {
        const frac = (x - acc) / item.widthPx;
        onScrub(item.start + frac * item.duration);
        return;
      }
      acc += item.widthPx + 4;
    }
    onScrub(totalDuration);
  };

  const handleRulerPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    scrubbingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubAtClientX(e.currentTarget, e.clientX);
  };

  const handleRulerPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    scrubAtClientX(e.currentTarget, e.clientX);
  };

  const handleRulerPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    scrubbingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>, sceneId: string) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData('application/inkframe-asset');
    if (!raw) return;
    try {
      const asset = JSON.parse(raw) as StudioAsset;
      onDropAssetOnScene(sceneId, asset);
    } catch {
      // Ignore invalid drag payload
    }
  };

  return (
    <div className="flex h-[256px] shrink-0 flex-col border-t border-[#222630] bg-[#0e1015] select-none">
      {/* Timeline Toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-[#1d212a] bg-[#12151c] px-4">
        <div className="flex items-center gap-3">
          <span className="font-display text-xs font-semibold text-[#f1f3f5]">Timeline</span>
          <span className="font-mono text-[11px] text-[#8891a2] tabular-nums">
            {scenes.length} scenes · {formatDurationLabel(totalDuration)}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {onSfxVolumeChange && (
            <label className="hidden items-center gap-2 text-[11px] text-[#9098a9] sm:flex">
              <Volume2 className="h-3.5 w-3.5 text-indigo-400" />
              <span>SFX</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={sfxVolume}
                onChange={(e) => onSfxVolumeChange(Number(e.target.value))}
                aria-label="Ambient SFX and rain volume"
                className="w-20 accent-[#6366f1]"
              />
              <span className="w-7 font-mono text-[10px] tabular-nums">
                {Math.round(sfxVolume * 100)}%
              </span>
            </label>
          )}
          <div className="flex items-center gap-1.5">
          {onAutoDirectFx && (
            <button
              type="button"
              onClick={onAutoDirectFx}
              title="1-click IFNation-style camera cuts, twist bursts, energy aura arcs, SFX, pacing & Cyber Noir grade (100% free)"
              className="studio-btn flex h-7 items-center gap-1 rounded-md border border-indigo-400/40 bg-indigo-500/15 px-2.5 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-500/25"
            >
              <Sparkles className="h-3 w-3" />
              IFNation FX
            </button>
          )}
          <button
            type="button"
            onClick={onAddScene}
            className="studio-btn flex h-7 items-center gap-1 rounded-md border border-[#2c3240] bg-[#1a1e27] px-2.5 text-[11px] font-medium text-[#e2e6ed] hover:border-indigo-400"
          >
            <Plus className="h-3 w-3" />
            Add Scene
          </button>
          {activeSceneId && (
            <>
              {onMoveScene && (
                <>
                  <button
                    type="button"
                    disabled={scenes.findIndex((s) => s.id === activeSceneId) <= 0}
                    onClick={() => onMoveScene(activeSceneId, -1)}
                    title="Move scene earlier"
                    className="studio-btn flex h-7 w-7 items-center justify-center rounded-md border border-[#2c3240] bg-[#1a1e27] text-[#b0b7c4] hover:border-indigo-400 hover:text-white disabled:opacity-35"
                  >
                    <ArrowLeft className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={scenes.findIndex((s) => s.id === activeSceneId) >= scenes.length - 1}
                    onClick={() => onMoveScene(activeSceneId, 1)}
                    title="Move scene later"
                    className="studio-btn flex h-7 w-7 items-center justify-center rounded-md border border-[#2c3240] bg-[#1a1e27] text-[#b0b7c4] hover:border-indigo-400 hover:text-white disabled:opacity-35"
                  >
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </>
              )}
              {onRegenerateScene && (
                <button
                  type="button"
                  onClick={() => onRegenerateScene(activeSceneId)}
                  title="1-click re-roll composition, pose & framing for this scene"
                  className="studio-btn flex h-7 items-center gap-1 rounded-md border border-[#2c3240] bg-[#1a1e27] px-2 text-[11px] font-medium text-[#cbd5e1] hover:border-indigo-400 hover:text-white"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span className="hidden md:inline">Regen Scene</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onDuplicateScene(activeSceneId)}
                title="Duplicate selected scene"
                className="studio-btn flex h-7 w-7 items-center justify-center rounded-md border border-[#2c3240] bg-[#1a1e27] text-[#b0b7c4] hover:text-white"
              >
                <Copy className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={scenes.length <= 1}
                onClick={() => onDeleteScene(activeSceneId)}
                title="Delete selected scene"
                className="studio-btn flex h-7 w-7 items-center justify-center rounded-md border border-[#2c3240] bg-[#1a1e27] text-[#b0b7c4] hover:border-red-500/40 hover:text-red-300 disabled:opacity-35"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </>
          )}
          </div>
        </div>
      </div>

      {/* Tracks Grid */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Track Labels Column */}
        <div className="flex w-[118px] shrink-0 flex-col border-r border-[#1e222b] bg-[#111319] text-[11px] font-medium text-[#9098a9]">
          <div className="h-6 border-b border-[#1c2029]" />
          <div className="flex h-12 items-center gap-2 border-b border-[#1a1e27] px-3">
            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span className="truncate">Background</span>
          </div>
          <div className="flex h-12 items-center gap-2 border-b border-[#1a1e27] px-3">
            <User className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
            <span className="truncate">Character</span>
          </div>
          <div className="flex h-10 items-center gap-2 border-b border-[#1a1e27] px-3">
            <Subtitles className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="truncate">Subtitles</span>
          </div>
          <div className="flex h-11 items-center gap-2 px-3">
            <Volume2 className="h-3.5 w-3.5 shrink-0 text-violet-400" />
            <span className="truncate">Voiceover</span>
          </div>
        </div>

        {/* Scrollable Tracks Area */}
        <div className="relative flex-1 overflow-x-auto overflow-y-hidden">
          <div className="relative flex h-full flex-col" style={{ width: `${totalWidthPx + 32}px` }}>
            {/* Playhead Indicator Line */}
            <div
              className="pointer-events-none absolute bottom-0 top-0 z-20 w-[2px] bg-[#6366f1]"
              style={{ left: `${playheadLeftPx + 8}px` }}
            >
              <div className="absolute -left-[5px] top-0 h-3 w-3 rounded-b-sm bg-[#6366f1]" />
            </div>

            {/* Time Ruler (Click or Drag to Scrub) */}
            <div
              onPointerDown={handleRulerPointerDown}
              onPointerMove={handleRulerPointerMove}
              onPointerUp={handleRulerPointerUp}
              onPointerCancel={handleRulerPointerUp}
              className="flex h-6 cursor-ew-resize touch-none items-center gap-1 border-b border-[#1c2029] bg-[#0b0d11] px-2 font-mono text-[10px] text-[#6d7688] tabular-nums"
            >
              {layout.map(({ scene, start, widthPx }, idx) => (
                <div
                  key={`ruler-${scene.id}`}
                  className="shrink-0 truncate border-l border-[#252a36] pl-1.5"
                  style={{ width: `${widthPx}px` }}
                >
                  {formatDurationLabel(start)} · Ch {idx + 1}
                </div>
              ))}
            </div>

            {/* Track 1: Backgrounds */}
            <div className="flex h-12 items-center gap-1 border-b border-[#1a1e27] px-2">
              {layout.map(({ scene, start, widthPx }) => {
                const selected = scene.id === activeSceneId;
                const cam =
                  CAMERA_MOTION_PRESETS.find((c) => c.id === scene.cameraMotion)?.shortLabel ??
                  'Static';
                return (
                  <div
                    key={`bg-${scene.id}`}
                    onClick={() => onSelectScene(scene.id, start)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => handleDrop(e, scene.id)}
                    style={{ width: `${widthPx}px` }}
                    className={`relative h-9 shrink-0 cursor-pointer overflow-hidden rounded-md border transition-colors ${
                      selected
                        ? 'border-indigo-400 ring-1 ring-indigo-500/40'
                        : 'border-[#2b3140] hover:border-[#4b556a]'
                    }`}
                  >
                    <StudioImage
                      src={scene.backgroundUrl}
                      alt={scene.chapterTitle}
                      referrerPolicy="no-referrer"
                      className="h-full w-full bg-zinc-900 object-cover opacity-80"
                    />
                    <div className="absolute inset-0 flex items-center justify-between bg-gradient-to-r from-black/75 via-black/35 to-black/65 px-2 text-[10px]">
                      <span className="flex min-w-0 items-center gap-1 truncate font-semibold text-white">
                        {scene.videoUrl && <Video className="h-3 w-3 shrink-0 text-indigo-300" />}
                        <span className="truncate">{scene.chapterTitle}</span>
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickSwapCamera(scene.id);
                        }}
                        title="Click to cycle camera motion"
                        className="ml-1 shrink-0 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[9px] text-indigo-300 hover:bg-[#6366f1] hover:text-white"
                      >
                        {cam}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Track 2: Character Sprites */}
            <div className="flex h-12 items-center gap-1 border-b border-[#1a1e27] px-2">
              {layout.map(({ scene, start, widthPx }) => {
                const selected = scene.id === activeSceneId;
                const exprLabel =
                  EXPRESSION_PRESETS.find((e) => e.id === scene.expression)?.shortLabel ??
                  scene.expression;
                return (
                  <div
                    key={`char-${scene.id}`}
                    onClick={() => onSelectScene(scene.id, start)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => handleDrop(e, scene.id)}
                    style={{ width: `${widthPx}px` }}
                    className={`flex h-9 shrink-0 cursor-pointer items-center gap-2 overflow-hidden rounded-md border px-1.5 transition-colors ${
                      selected
                        ? 'border-indigo-400 bg-indigo-500/20'
                        : 'border-[#252a36] bg-[#181c25] hover:border-[#3a4254]'
                    }`}
                  >
                    <StudioImage
                      src={scene.spriteUrl}
                      alt={exprLabel}
                      referrerPolicy="no-referrer"
                      wrapperClassName="!h-7 !w-7 shrink-0 rounded bg-black/30"
                      className="h-full w-full object-contain"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[10px] font-semibold text-indigo-200">
                        {exprLabel}
                      </p>
                      <p className="truncate font-mono text-[9px] text-[#94a3b8]">
                        {scene.lipSync ? 'Lip-flap on' : 'Static'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Track 3: Subtitles */}
            <div className="flex h-10 items-center gap-1 border-b border-[#1a1e27] px-2">
              {layout.map(({ scene, start, widthPx }) => {
                const selected = scene.id === activeSceneId;
                return (
                  <div
                    key={`sub-${scene.id}`}
                    onClick={() => onSelectScene(scene.id, start)}
                    style={{ width: `${widthPx}px` }}
                    className={`flex h-7 shrink-0 cursor-pointer items-center overflow-hidden rounded border px-2 text-[10px] transition-colors ${
                      selected
                        ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100'
                        : 'border-[#1f332c] bg-[#121f1a] text-emerald-300/80 hover:border-emerald-500/40'
                    }`}
                  >
                    <span className="truncate">{scene.narration}</span>
                  </div>
                );
              })}
            </div>

            {/* Track 4: Voiceover Waveform */}
            <div className="flex h-11 items-center gap-1 px-2">
              {layout.map(({ scene, start, widthPx }) => {
                const selected = scene.id === activeSceneId;
                const bars = Math.max(10, Math.floor((widthPx - 16) / 6));
                return (
                  <div
                    key={`vo-${scene.id}`}
                    onClick={() => onSelectScene(scene.id, start)}
                    style={{ width: `${widthPx}px` }}
                    className={`flex h-8 shrink-0 cursor-pointer items-center gap-[3px] overflow-hidden rounded border px-2 transition-colors ${
                      selected
                        ? 'border-violet-400/70 bg-violet-500/20'
                        : scene.audioUrl
                        ? 'border-[#33294d] bg-[#1b1629]'
                        : 'border-[#252834] bg-[#151820]'
                    }`}
                  >
                    {Array.from({ length: bars }).map((_, i) => {
                      const h = 28 + Math.abs(Math.sin((i + scene.chapterNumber * 3) * 0.9)) * 62;
                      const animateWave = isPlaying && selected;
                      return (
                        <span
                          key={i}
                          className={`w-[2px] shrink-0 rounded-full transition-colors ${
                            scene.audioUrl
                              ? 'bg-violet-400/90'
                              : selected
                              ? 'bg-indigo-500/75'
                              : 'bg-[#4f586e]'
                          } ${animateWave ? 'studio-wave-active' : ''}`}
                          style={{
                            height: `${Math.round(h)}%`,
                            animationDelay: animateWave ? `${(i % 7) * 85}ms` : undefined,
                          }}
                        />
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
