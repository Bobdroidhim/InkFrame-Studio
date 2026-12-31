import { useMemo, useState } from 'react';
import {
  Download,
  FlipHorizontal2,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  BACKGROUND_PRESETS,
  CAMERA_MOTION_PRESETS,
  EXPRESSION_PRESETS,
  SUBTITLE_STYLES,
} from '../lib/constants';
import {
  CameraMotionId,
  ExpressionId,
  SceneMoodId,
  SceneTransitionId,
  StudioAsset,
  SubtitleStyleId,
  TimelineScene,
  VideoProvider,
} from '../types/studio';

interface RightInspectorDrawerProps {
  activeScene: TimelineScene | null;
  subtitleStyle: SubtitleStyleId;
  onSubtitleStyleChange: (style: SubtitleStyleId) => void;
  onUpdateScene: (sceneId: string, patch: Partial<TimelineScene>) => void;
  onSwapExpression: (sceneId: string, expression: ExpressionId) => void;
  onRegenerateSceneArt?: (sceneId: string) => void;
  assets: StudioAsset[];
  activeVideoProvider?: VideoProvider;
  animatingSceneId?: string | null;
  onAnimateSceneClip?: (sceneId: string) => void;
  videoErrorMsg?: string | null;
  onApplyAsset: (asset: StudioAsset) => void;
  onDownloadAsset: (asset: StudioAsset) => void;
  onDeleteAsset: (id: string) => void;
  onCloseMobile?: () => void;
}

export function RightInspectorDrawer({
  activeScene,
  subtitleStyle,
  onSubtitleStyleChange,
  onUpdateScene,
  onSwapExpression,
  onRegenerateSceneArt,
  assets,
  activeVideoProvider = 'none',
  animatingSceneId = null,
  onAnimateSceneClip,
  videoErrorMsg = null,
  onApplyAsset,
  onDownloadAsset,
  onDeleteAsset,
  onCloseMobile,
}: RightInspectorDrawerProps) {
  const [tab, setTab] = useState<'properties' | 'assets'>('properties');
  const [assetFilter, setAssetFilter] = useState<'all' | 'sprite' | 'background'>('all');

  const filteredAssets = useMemo(() => {
    if (assetFilter === 'all') return assets;
    return assets.filter((a) => a.type === assetFilter);
  }, [assets, assetFilter]);

  return (
    <aside className="flex h-full w-full flex-col border-l border-[#222630] bg-[#101217]">
      {/* Segmented Top Switch */}
      <div className="flex items-center justify-between gap-2 border-b border-[#222630] px-3.5 py-2.5">
        <div className="flex flex-1 items-center gap-1 rounded-lg bg-[#0b0d11] p-1">
          <button
            type="button"
            onClick={() => setTab('properties')}
            className={`flex-1 rounded-md py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'properties'
                ? 'bg-[#222734] text-[#f1f3f5]'
                : 'text-[#8891a2] hover:text-[#dce1ea]'
            }`}
          >
            Properties
          </button>
          <button
            type="button"
            onClick={() => setTab('assets')}
            className={`flex-1 rounded-md py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'assets'
                ? 'bg-[#222734] text-[#f1f3f5]'
                : 'text-[#8891a2] hover:text-[#dce1ea]'
            }`}
          >
            Assets ({assets.length})
          </button>
        </div>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close inspector"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[#2c313d] bg-[#171a21] text-[#9098a9] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Properties Panel */}
      {tab === 'properties' ? (
        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {!activeScene ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
              <SlidersHorizontal className="h-6 w-6 text-[#525a6b]" />
              <p className="text-xs font-medium text-[#b5bcc9]">No scene selected</p>
              <p className="text-[11px] text-[#737c8f]">
                Click any scene on the timeline to tweak expressions, motion, and framing.
              </p>
            </div>
          ) : (
            <>
              {/* Scene Title & Duration */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-[#f59e0b]">
                    Scene {String(activeScene.chapterNumber).padStart(2, '0')}
                  </span>
                  <span className="font-mono text-[11px] text-[#8891a2] tabular-nums">
                    {activeScene.durationSec.toFixed(1)}s
                  </span>
                </div>
                <input
                  type="text"
                  value={activeScene.chapterTitle}
                  onChange={(e) =>
                    onUpdateScene(activeScene.id, { chapterTitle: e.target.value })
                  }
                  className="h-9 w-full rounded-lg border border-[#262b36] bg-[#0b0d11] px-2.5 text-xs font-semibold text-[#f1f3f5]"
                />
                <label className="flex flex-col gap-1">
                  <span className="flex justify-between text-[11px] text-[#9098a9] tabular-nums">
                    <span>Duration</span>
                    <span>{activeScene.durationSec.toFixed(1)} sec</span>
                  </span>
                  <input
                    type="range"
                    min={2}
                    max={90}
                    step={0.5}
                    value={activeScene.durationSec}
                    onChange={(e) =>
                      onUpdateScene(activeScene.id, { durationSec: Number(e.target.value) })
                    }
                    className="w-full accent-[#f59e0b]"
                  />
                </label>
              </div>

              {/* Expression Quick Swap */}
              <div className="space-y-2 border-t border-[#1e222b] pt-4">
                <span className="text-xs font-semibold text-[#d4dae4]">Character Expression</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {EXPRESSION_PRESETS.map((expr) => {
                    const active = activeScene.expression === expr.id;
                    return (
                      <button
                        key={expr.id}
                        type="button"
                        onClick={() => onSwapExpression(activeScene.id, expr.id)}
                        className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fcd34d]'
                            : 'border-[#252a36] bg-[#0d0f14] text-[#b0b7c4] hover:border-[#3e4556]'
                        }`}
                      >
                        {expr.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Camera Motion Preset */}
              <div className="space-y-2 border-t border-[#1e222b] pt-4">
                <span className="text-xs font-semibold text-[#d4dae4]">Camera Motion Preset</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {CAMERA_MOTION_PRESETS.map((cam) => {
                    const active = activeScene.cameraMotion === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() =>
                          onUpdateScene(activeScene.id, {
                            cameraMotion: cam.id as CameraMotionId,
                          })
                        }
                        className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fcd34d]'
                            : 'border-[#252a36] bg-[#0d0f14] text-[#b0b7c4] hover:border-[#3e4556]'
                        }`}
                      >
                        {cam.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scene Transition & Mood */}
              <div className="space-y-3 border-t border-[#1e222b] pt-4">
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-[#d4dae4]">Cut Transition</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'crossfade', label: 'Crossfade' },
                        { id: 'panel-wipe', label: 'Panel Wipe' },
                        { id: 'zoom-through', label: 'Zoom Through' },
                        { id: 'flash-white', label: 'Flash White' },
                        { id: 'flash-red', label: 'Flash Red' },
                        { id: 'cut', label: 'Hard Cut' },
                      ] as Array<{ id: SceneTransitionId; label: string }>
                    ).map((tr) => {
                      const active = (activeScene.transitionType ?? 'crossfade') === tr.id;
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() =>
                            onUpdateScene(activeScene.id, { transitionType: tr.id })
                          }
                          className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fcd34d]'
                              : 'border-[#252a36] bg-[#0d0f14] text-[#b0b7c4] hover:border-[#3e4556]'
                          }`}
                        >
                          {tr.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-[#d4dae4]">Scene Atmosphere</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'dramatic', label: 'Dramatic' },
                        { id: 'calm', label: 'Calm' },
                        { id: 'rain', label: 'Rain' },
                        { id: 'storm', label: 'Storm' },
                        { id: 'embers', label: 'Embers' },
                        { id: 'power', label: 'Power' },
                      ] as Array<{ id: SceneMoodId; label: string }>
                    ).map((m) => {
                      const active = (activeScene.mood ?? 'dramatic') === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onUpdateScene(activeScene.id, { mood: m.id })}
                          className={`rounded-md border px-2 py-1 text-center text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fcd34d]'
                              : 'border-[#252a36] bg-[#0d0f14] text-[#b0b7c4] hover:border-[#3e4556]'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Background & Visual Prompt */}
              <div className="space-y-2.5 border-t border-[#1e222b] pt-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#d4dae4]">Scene Visuals</span>
                  <div className="flex items-center gap-1.5">
                    {onRegenerateSceneArt && (
                      <button
                        type="button"
                        onClick={() => onRegenerateSceneArt(activeScene.id)}
                        className="studio-btn flex items-center gap-1 rounded-md border border-[#2c313d] bg-[#161922] px-2 py-1 text-[11px] font-medium text-[#fcd34d] hover:border-[#f59e0b]"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Re-roll
                      </button>
                    )}
                    {onAnimateSceneClip && (
                      <button
                        type="button"
                        disabled={animatingSceneId === activeScene.id}
                        onClick={() => onAnimateSceneClip(activeScene.id)}
                        className="studio-btn flex items-center gap-1 rounded-md border border-[#f59e0b]/45 bg-[#f59e0b]/15 px-2 py-1 text-[11px] font-semibold text-[#fcd34d] hover:bg-[#f59e0b]/25 disabled:opacity-50"
                      >
                        {animatingSceneId === activeScene.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Video className="h-3 w-3" />
                        )}
                        {animatingSceneId === activeScene.id
                          ? 'Rendering...'
                          : activeVideoProvider !== 'none'
                          ? `Animate (${activeVideoProvider.toUpperCase()})`
                          : 'Animate AI'}
                      </button>
                    )}
                  </div>
                </div>

                {activeScene.videoUrl && (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-500/35 bg-emerald-950/30 px-2.5 py-1.5 text-[11px] text-emerald-200">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Video className="h-3.5 w-3.5 text-emerald-400" />
                      AI Video Clip Active
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateScene(activeScene.id, { videoUrl: undefined })}
                      className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-900/50"
                    >
                      Remove Video
                    </button>
                  </div>
                )}

                {videoErrorMsg && (
                  <div className="rounded-md border border-red-500/35 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-200">
                    {videoErrorMsg}
                  </div>
                )}

                <select
                  value={activeScene.backgroundPreset}
                  title={
                    BACKGROUND_PRESETS.find((b) => b.id === activeScene.backgroundPreset)?.name ??
                    activeScene.backgroundPreset
                  }
                  onChange={(e) => {
                    const preset = BACKGROUND_PRESETS.find((b) => b.id === e.target.value);
                    onUpdateScene(activeScene.id, {
                      backgroundPreset: e.target.value,
                      backgroundUrl: preset?.starterImage ?? activeScene.backgroundUrl,
                    });
                  }}
                  className="h-9 w-full rounded-lg border border-[#262b36] bg-[#0b0d11] px-2.5 text-xs text-[#f1f3f5]"
                >
                  {BACKGROUND_PRESETS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={activeScene.visualPrompt || ''}
                  placeholder="Optional custom shot composition..."
                  onChange={(e) =>
                    onUpdateScene(activeScene.id, { visualPrompt: e.target.value })
                  }
                  className="h-8 w-full rounded-lg border border-[#262b36] bg-[#0b0d11] px-2.5 text-[11px] text-[#cfd5e0] placeholder-[#555d6e]"
                />
              </div>

              {/* Character Transform */}
              <div className="space-y-3 border-t border-[#1e222b] pt-4">
                <span className="text-xs font-semibold text-[#d4dae4]">Character Framing</span>

                <label className="flex flex-col gap-1">
                  <span className="flex justify-between text-[11px] text-[#9098a9] tabular-nums">
                    <span>Scale</span>
                    <span>{Math.round(activeScene.characterScale * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0.5}
                    max={1.3}
                    step={0.02}
                    value={activeScene.characterScale}
                    onChange={(e) =>
                      onUpdateScene(activeScene.id, {
                        characterScale: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#f59e0b]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="flex justify-between text-[11px] text-[#9098a9] tabular-nums">
                    <span>Horizontal Position</span>
                    <span>{activeScene.characterX}%</span>
                  </span>
                  <input
                    type="range"
                    min={-35}
                    max={35}
                    step={1}
                    value={activeScene.characterX}
                    onChange={(e) =>
                      onUpdateScene(activeScene.id, {
                        characterX: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#f59e0b]"
                  />
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateScene(activeScene.id, {
                        flipHorizontal: !activeScene.flipHorizontal,
                      })
                    }
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border py-1.5 text-[11px] font-medium ${
                      activeScene.flipHorizontal
                        ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fcd34d]'
                        : 'border-[#252a36] bg-[#0d0f14] text-[#b0b7c4]'
                    }`}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" />
                    Flip
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateScene(activeScene.id, { lipSync: !activeScene.lipSync })
                    }
                    className={`flex flex-1 items-center justify-center rounded-md border py-1.5 text-[11px] font-medium ${
                      activeScene.lipSync
                        ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fcd34d]'
                        : 'border-[#252a36] bg-[#0d0f14] text-[#b0b7c4]'
                    }`}
                  >
                    {activeScene.lipSync ? 'Lip-Flap On' : 'Lip-Flap Off'}
                  </button>
                </div>
              </div>

              {/* Subtitle Style & Text */}
              <div className="space-y-2.5 border-t border-[#1e222b] pt-4">
                <span className="text-xs font-semibold text-[#d4dae4]">Subtitle Style</span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0b0d11] p-1">
                  {SUBTITLE_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => onSubtitleStyleChange(st.id)}
                      className={`rounded py-1 text-[10px] font-medium ${
                        subtitleStyle === st.id
                          ? 'bg-[#252a36] text-[#fcd34d]'
                          : 'text-[#8891a2] hover:text-white'
                      }`}
                    >
                      {st.label.split(' ')[0]}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={3}
                  value={activeScene.narration}
                  onChange={(e) =>
                    onUpdateScene(activeScene.id, { narration: e.target.value })
                  }
                  className="w-full resize-none rounded-lg border border-[#262b36] bg-[#0b0d11] p-2.5 text-xs leading-relaxed text-[#e2e6ed]"
                />
              </div>
            </>
          )}
        </div>
      ) : (
        /* Saved Assets Panel */
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-[#1d212a] px-4 py-2.5">
            <div className="flex items-center gap-1 rounded-md bg-[#0b0d11] p-0.5">
              {(['all', 'sprite', 'background'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setAssetFilter(f)}
                  className={`flex-1 rounded py-1 text-[11px] font-medium ${
                    assetFilter === f ? 'bg-[#222734] text-[#fcd34d]' : 'text-[#8891a2]'
                  }`}
                >
                  {f === 'all' ? 'All' : f === 'sprite' ? 'Sprites' : 'BGs'}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[10px] text-[#737c8f]">
              Click Apply or drag any asset straight onto the timeline.
            </p>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
            {filteredAssets.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#282d3a] bg-[#0d1016] px-4 py-10 text-center">
                <p className="text-xs font-medium text-[#c5cbd6]">
                  {assetFilter === 'sprite'
                    ? 'No character sprites saved yet — generate or save one in Character Studio'
                    : assetFilter === 'background'
                    ? 'No 4K backgrounds saved yet — render or save one in 4K Library'
                    : 'No saved assets yet — create characters or backgrounds to inspect them here.'}
                </p>
              </div>
            ) : (
              filteredAssets.map((asset) => {
                const bgClass =
                  asset.type === 'sprite' && asset.backgroundMode === 'chroma'
                    ? 'bg-[#00FF00]'
                    : asset.type === 'sprite'
                    ? 'checkerboard-bg-sm bg-zinc-900'
                    : 'bg-zinc-900';
                return (
                  <div
                    key={asset.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/inkframe-asset', JSON.stringify(asset));
                    }}
                    className="cursor-grab overflow-hidden rounded-lg border border-[#242833] bg-[#14171f] active:cursor-grabbing"
                  >
                    <div
                      className={`relative w-full overflow-hidden ${
                        asset.type === 'background' ? 'aspect-video' : 'aspect-[4/3]'
                      } ${bgClass}`}
                    >
                      <img
                        src={asset.url}
                        alt={asset.name}
                        referrerPolicy="no-referrer"
                        className={`h-full w-full ${
                          asset.type === 'sprite' ? 'object-contain' : 'object-cover'
                        }`}
                      />
                    </div>
                    <div className="space-y-2 p-2">
                      <p
                        title={asset.name}
                        className="truncate text-[11px] font-semibold text-[#f1f3f5]"
                      >
                        {asset.name}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onApplyAsset(asset)}
                          className="flex-1 rounded border border-[#2c313d] bg-[#1b1f29] py-1 text-[10px] font-medium text-[#e2e6ed] hover:border-[#f59e0b]"
                        >
                          Apply
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownloadAsset(asset)}
                          className="flex flex-1 items-center justify-center gap-1 rounded bg-[#f59e0b] py-1 text-[10px] font-semibold text-[#0c0d10] hover:bg-[#fbbf24]"
                        >
                          <Download className="h-3 w-3" />
                          PNG
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAsset(asset.id)}
                          aria-label={`Delete ${asset.name}`}
                          className="flex h-6 w-6 items-center justify-center rounded border border-[#2c313d] bg-[#1b1f29] text-[#8891a2] hover:text-red-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
