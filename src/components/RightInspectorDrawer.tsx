import { DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Film,
  FlipHorizontal2,
  ImagePlus,
  Loader2,
  RefreshCw,
  Scissors,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import {
  BACKGROUND_PRESETS,
  CAMERA_MOTION_PRESETS,
  CHARACTER_MOTION_PRESETS,
  EXPRESSION_PRESETS,
  SUBTITLE_STYLES,
} from '../lib/constants';
import {
  CameraMotionId,
  CharacterMotionId,
  ExpressionId,
  SceneMoodId,
  SceneTransitionId,
  StudioAsset,
  SubtitleStyleId,
  TimelineScene,
  VectorRoomAsset,
  VideoProvider,
} from '../types/studio';
import { StudioImage } from './StudioImage';
import { ACCEPTED_MEDIA_ACCEPT, importLocalMediaFile } from '../lib/mediaImport';
import { chromaKeyRemoveBackground } from '../lib/voiceEngine';
import { ToastVariant } from './ToastHost';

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
  onSaveAsset?: (asset: StudioAsset) => void;
  onReplaceSceneMedia?: (
    sceneId: string,
    target: 'background' | 'sprite',
    asset: StudioAsset
  ) => void;
  onDownloadAsset: (asset: StudioAsset) => void;
  onDeleteAsset: (id: string) => void;
  onCloseMobile?: () => void;
  onToast?: (message: string, variant?: ToastVariant) => void;
  focusPropertiesNonce?: number;
  vectorRooms?: VectorRoomAsset[];
  visualRenderMode?: 'anime-cutout' | 'vector-puppet';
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
  onSaveAsset,
  onReplaceSceneMedia,
  onDownloadAsset,
  onDeleteAsset,
  onCloseMobile,
  onToast,
  focusPropertiesNonce,
  vectorRooms = [],
  visualRenderMode,
}: RightInspectorDrawerProps) {
  const [tab, setTab] = useState<'properties' | 'assets'>('properties');
  useEffect(() => {
    if (focusPropertiesNonce && focusPropertiesNonce > 0) {
      setTab('properties');
    }
  }, [focusPropertiesNonce]);
  const [assetFilter, setAssetFilter] = useState<'all' | 'sprite' | 'background'>('all');
  const [dragActive, setDragActive] = useState(false);
  const [importingMedia, setImportingMedia] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [chromaTolerance, setChromaTolerance] = useState(45);
  const [keyingAssetId, setKeyingAssetId] = useState<string | null>(null);
  const assetImportInputRef = useRef<HTMLInputElement | null>(null);
  const replaceBgInputRef = useRef<HTMLInputElement | null>(null);
  const replaceSpriteInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadFiles = async (
    files: FileList | null,
    target: 'library' | 'background' | 'sprite'
  ) => {
    const file = files?.[0];
    if (!file) return;
    setImportingMedia(true);
    setImportError(null);
    const res = await importLocalMediaFile(file);
    setImportingMedia(false);
    if (!res.ok) {
      setImportError(res.error);
      onToast?.(res.error, 'error');
      return;
    }

    const assetType: 'sprite' | 'background' =
      target === 'sprite' ? 'sprite' : 'background';
    const posterUrl = res.thumbnailUrl;
    const videoUrl = res.mediaKind === 'video' ? res.url : undefined;

    const newAsset: StudioAsset = {
      id: `${assetType}-upload-${Date.now()}`,
      type: assetType,
      name: res.cleanName,
      url: posterUrl,
      videoUrl,
      mediaKind: res.mediaKind,
      source: 'upload',
      resolution: '1080p',
      createdAt: Date.now(),
    };

    if (target === 'library') {
      onSaveAsset?.(newAsset);
      onToast?.(
        res.mediaKind === 'video'
          ? `Imported video "${res.cleanName}" to Assets`
          : `Imported image "${res.cleanName}" to Assets`,
        'success'
      );
    } else if (activeScene) {
      if (onReplaceSceneMedia) {
        onReplaceSceneMedia(activeScene.id, target, newAsset);
      } else {
        onSaveAsset?.(newAsset);
        if (target === 'background') {
          onUpdateScene(activeScene.id, {
            backgroundUrl: posterUrl,
            videoUrl,
          });
        } else {
          onUpdateScene(activeScene.id, {
            spriteUrl: posterUrl,
            spriteOpenUrl: posterUrl,
          });
        }
      }
      onToast?.(
        `Replaced Scene ${String(activeScene.chapterNumber).padStart(2, '0')} ${
          target === 'background' ? 'background' : 'sprite'
        }`,
        'success'
      );
    }
  };

  const handleAssetDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files?.length) {
      void handleUploadFiles(e.dataTransfer.files, 'library');
    }
  };

  const filteredAssets = useMemo(() => {
    if (assetFilter === 'all') return assets;
    return assets.filter((a) => a.type === assetFilter);
  }, [assets, assetFilter]);

  return (
    <aside className="flex h-full w-full flex-col border-l border-[#222630] bg-[#101217]">
      {/* Segmented Top Switch */}
      <div className="flex items-center justify-between gap-2 border-b border-[#222630] px-3.5 py-2.5">
        <div role="tablist" aria-label="Inspector panel" className="flex flex-1 items-center gap-1 rounded-lg bg-[#0b0d11] p-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'properties'}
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
            role="tab"
            aria-selected={tab === 'assets'}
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
                  <span className="font-mono text-[11px] font-semibold text-[#d4d4d8]">
                    Scene {String(activeScene.chapterNumber).padStart(2, '0')}
                  </span>
                  <span className="font-mono text-[11px] text-[#a1a1aa] tabular-nums">
                    {activeScene.durationSec.toFixed(1)}s
                  </span>
                </div>
                <input
                  type="text"
                  value={activeScene.chapterTitle}
                  onChange={(e) =>
                    onUpdateScene(activeScene.id, { chapterTitle: e.target.value })
                  }
                  className="h-9 w-full rounded-lg border border-[#26272c] bg-[#0d0e11] px-2.5 text-xs font-semibold text-[#f4f4f5]"
                />
                <label className="flex flex-col gap-1">
                  <span className="flex justify-between text-[11px] text-[#a1a1aa] tabular-nums">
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
                    className="w-full accent-[#f4f4f5]"
                  />
                </label>

                <label className="flex flex-col gap-1 pt-1">
                  <span className="text-[11px] font-medium text-[#9098a9]">Beat Narration</span>
                  <textarea
                    rows={3}
                    value={activeScene.narration}
                    onChange={(e) =>
                      onUpdateScene(activeScene.id, { narration: e.target.value })
                    }
                    placeholder="Write what the narrator says during this beat..."
                    className="w-full resize-y rounded-lg border border-[#262b36] bg-[#0b0d11] p-2.5 text-xs leading-relaxed text-[#e2e6ed]"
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
                        aria-pressed={active}
                        onClick={() => onSwapExpression(activeScene.id, expr.id)}
                        className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-white/50 bg-white/10 text-white'
                            : 'border-[#26272c] bg-[#0d0e11] text-[#a1a1aa] hover:border-[#3f4048]'
                        }`}
                      >
                        {expr.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Camera Motion Preset */}
              <div className="space-y-2 border-t border-[#1e2026] pt-4">
                <span className="text-xs font-semibold text-[#d4d4d8]">Camera Motion Preset</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {CAMERA_MOTION_PRESETS.map((cam) => {
                    const active = activeScene.cameraMotion === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateScene(activeScene.id, {
                            cameraMotion: cam.id as CameraMotionId,
                          })
                        }
                        className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-white/50 bg-white/10 text-white'
                            : 'border-[#26272c] bg-[#0d0e11] text-[#a1a1aa] hover:border-[#3f4048]'
                        }`}
                      >
                        {cam.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scene Transition & Mood */}
              <div className="space-y-3 border-t border-[#1e2026] pt-4">
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-[#d4d4d8]">Cut Transition</span>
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
                          aria-pressed={active}
                          onClick={() =>
                            onUpdateScene(activeScene.id, { transitionType: tr.id })
                          }
                          className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-white/50 bg-white/10 text-white'
                              : 'border-[#26272c] bg-[#0d0e11] text-[#a1a1aa] hover:border-[#3f4048]'
                          }`}
                        >
                          {tr.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-[#d4d4d8]">Scene Atmosphere</span>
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
                          aria-pressed={active}
                          onClick={() => onUpdateScene(activeScene.id, { mood: m.id })}
                          className={`rounded-md border px-2 py-1 text-center text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-white/50 bg-white/10 text-white'
                              : 'border-[#26272c] bg-[#0d0e11] text-[#a1a1aa] hover:border-[#3f4048]'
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
              <div className="space-y-2.5 border-t border-[#1e2026] pt-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#d4d4d8]">Scene Visuals</span>
                  <div className="flex items-center gap-1.5">
                    {onRegenerateSceneArt && (
                      <button
                        type="button"
                        onClick={() => onRegenerateSceneArt(activeScene.id)}
                        className="studio-btn flex items-center gap-1 rounded-md border border-[#26272c] bg-[#141519] px-2 py-1 text-[11px] font-medium text-[#e4e4e7] hover:border-[#3f4048]"
                      >
                        <RefreshCw className="h-3 w-3" strokeWidth={1.5} />
                        Re-roll
                      </button>
                    )}
                    {onAnimateSceneClip && (
                      <button
                        type="button"
                        disabled={animatingSceneId === activeScene.id}
                        onClick={() => onAnimateSceneClip(activeScene.id)}
                        className="studio-btn flex items-center gap-1 rounded-md border border-[#2e2f36] bg-[#1b1c21] px-2 py-1 text-[11px] font-semibold text-[#f4f4f5] hover:border-[#4b4d58] disabled:opacity-50"
                      >
                        {animatingSceneId === activeScene.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
                        ) : (
                          <Video className="h-3 w-3" strokeWidth={1.5} />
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

                {(() => {
                  const isVector =
                    activeScene.renderMode === 'vector-puppet' || visualRenderMode === 'vector-puppet';
                  if (isVector && vectorRooms.length > 0) {
                    const currentRoomId =
                      activeScene.locationId && vectorRooms.some((r) => r.id === activeScene.locationId)
                        ? activeScene.locationId
                        : vectorRooms[0].id;
                    const currentRoom =
                      vectorRooms.find((r) => r.id === currentRoomId) ?? vectorRooms[0];
                    return (
                      <select
                        value={currentRoomId}
                        aria-label="Scene room"
                        title={`Room: ${currentRoom?.name || currentRoomId}`}
                        onChange={(e) => {
                          const nextRoom = vectorRooms.find((r) => r.id === e.target.value);
                          if (!nextRoom) return;
                          onUpdateScene(activeScene.id, {
                            locationId: nextRoom.id,
                            vectorRoomSvg: nextRoom.svgMarkup,
                            backgroundUrl: nextRoom.dataUrl,
                            spriteUrl: nextRoom.dataUrl,
                            spriteOpenUrl: nextRoom.dataUrl,
                            useVectorArt: true,
                          });
                        }}
                        className="h-9 w-full rounded-lg border border-white/[0.12] bg-[#0B0B0D] px-2.5 text-xs text-[#F5F5F7]"
                      >
                        {vectorRooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            Room: {r.name}
                          </option>
                        ))}
                      </select>
                    );
                  }
                  return (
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
                      className="h-9 w-full rounded-lg border border-white/[0.12] bg-[#0B0B0D] px-2.5 text-xs text-[#F5F5F7]"
                    >
                      {BACKGROUND_PRESETS.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  );
                })()}

                {/* Per-Scene Direct Photo/Video & Sprite Replacement */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={importingMedia}
                    onClick={() => replaceBgInputRef.current?.click()}
                    className="flex items-center justify-center gap-1 rounded-md border border-[#26272c] bg-[#141519] px-2 py-1.5 text-[11px] font-medium text-[#e4e4e7] hover:border-[#3f4048] disabled:opacity-50"
                  >
                    <ImagePlus className="h-3 w-3 text-[#a1a1aa]" strokeWidth={1.5} />
                    <span className="truncate">Replace Background</span>
                  </button>
                  <button
                    type="button"
                    disabled={importingMedia}
                    onClick={() => replaceSpriteInputRef.current?.click()}
                    className="flex items-center justify-center gap-1 rounded-md border border-[#26272c] bg-[#141519] px-2 py-1.5 text-[11px] font-medium text-[#e4e4e7] hover:border-[#3f4048] disabled:opacity-50"
                  >
                    <UserPlus className="h-3 w-3 text-[#a1a1aa]" strokeWidth={1.5} />
                    <span className="truncate">Replace Sprite</span>
                  </button>
                  <input
                    ref={replaceBgInputRef}
                    type="file"
                    accept={ACCEPTED_MEDIA_ACCEPT}
                    onChange={(e) => {
                      void handleUploadFiles(e.target.files, 'background');
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <input
                    ref={replaceSpriteInputRef}
                    type="file"
                    accept={ACCEPTED_MEDIA_ACCEPT}
                    onChange={(e) => {
                      void handleUploadFiles(e.target.files, 'sprite');
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </div>

                {importError && (
                  <p role="alert" className="rounded-md border border-rose-500/40 bg-rose-950/35 px-2.5 py-1.5 text-[11px] text-rose-200">
                    {importError}
                  </p>
                )}

                <input
                  type="text"
                  value={activeScene.visualPrompt || ''}
                  placeholder="Optional custom shot composition..."
                  onChange={(e) =>
                    onUpdateScene(activeScene.id, { visualPrompt: e.target.value })
                  }
                  className="h-8 w-full rounded-lg border border-[#26272c] bg-[#0d0e11] px-2.5 text-[11px] text-[#e4e4e7] placeholder-[#52525b]"
                />
              </div>

              {/* Character Transform */}
              <div className="space-y-3 border-t border-[#1e2026] pt-4">
                <span className="text-xs font-semibold text-[#d4d4d8]">Character Framing</span>

                <label className="flex flex-col gap-1">
                  <span className="flex justify-between text-[11px] text-[#a1a1aa] tabular-nums">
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
                    className="w-full accent-[#f4f4f5]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="flex justify-between text-[11px] text-[#a1a1aa] tabular-nums">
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
                    className="w-full accent-[#f4f4f5]"
                  />
                </label>

                <label className="flex flex-col gap-1.5 pt-1">
                  <span className="text-[11px] font-medium text-[#a1a1aa]">Character Motion Preset</span>
                  <select
                    value={activeScene.characterMotion || 'stand-idle'}
                    onChange={(e) =>
                      onUpdateScene(activeScene.id, {
                        characterMotion: e.target.value as CharacterMotionId,
                      })
                    }
                    className="h-8 rounded-lg border border-[#26272c] bg-[#0d0e11] px-2.5 text-xs text-[#f4f4f5]"
                  >
                    {CHARACTER_MOTION_PRESETS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-[#a1a1aa]">Camera Framing</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'wide', label: 'Wide' },
                        { id: 'medium', label: 'Medium' },
                        { id: 'close-up', label: 'Close-Up' },
                        { id: 'two-shot', label: 'Two-Shot' },
                        { id: 'over-the-shoulder', label: 'OTS' },
                        { id: 'low-angle', label: 'Low Angle' },
                        { id: 'prop-insert', label: 'Prop' },
                      ] as const
                    ).map((fr) => {
                      const active = (activeScene.cameraFraming ?? 'medium') === fr.id;
                      return (
                        <button
                          key={fr.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onUpdateScene(activeScene.id, {
                              cameraFraming: fr.id,
                              cameraNote: `Vector Puppet (${fr.id})`,
                            })
                          }
                          className={`rounded-md border py-1 text-[10px] font-medium transition ${
                            active
                              ? 'border-white/50 bg-white/10 text-white'
                              : 'border-[#26272c] bg-[#0d0e11] text-[#a1a1aa] hover:border-[#3f4048]'
                          }`}
                        >
                          {fr.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-[#a1a1aa]">Callout Stamp (Optional)</span>
                  <input
                    type="text"
                    value={activeScene.propOrCallout || ''}
                    placeholder="e.g. WAIT WHAT?!"
                    onChange={(e) =>
                      onUpdateScene(activeScene.id, { propOrCallout: e.target.value })
                    }
                    className="h-8 w-full rounded-lg border border-[#26272c] bg-[#0d0e11] px-2.5 text-[11px] text-[#f4f4f5] placeholder-[#52525b]"
                  />
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={activeScene.flipHorizontal}
                    onClick={() =>
                      onUpdateScene(activeScene.id, {
                        flipHorizontal: !activeScene.flipHorizontal,
                      })
                    }
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border py-1.5 text-[11px] font-medium ${
                      activeScene.flipHorizontal
                        ? 'border-white/50 bg-white/10 text-white'
                        : 'border-[#26272c] bg-[#0d0e11] text-[#a1a1aa]'
                    }`}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Flip
                  </button>
                  <button
                    type="button"
                    aria-pressed={activeScene.lipSync}
                    onClick={() =>
                      onUpdateScene(activeScene.id, { lipSync: !activeScene.lipSync })
                    }
                    className={`flex flex-1 items-center justify-center rounded-md border py-1.5 text-[11px] font-medium ${
                      activeScene.lipSync
                        ? 'border-white/50 bg-white/10 text-white'
                        : 'border-[#26272c] bg-[#0d0e11] text-[#a1a1aa]'
                    }`}
                  >
                    {activeScene.lipSync ? 'Lip-Flap On' : 'Lip-Flap Off'}
                  </button>
                </div>
              </div>

              {/* Subtitle Style & Text */}
              <div className="space-y-2.5 border-t border-[#1e2026] pt-4">
                <span className="text-xs font-semibold text-[#d4d4d8]">Subtitle Style</span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0d0e11] p-1">
                  {SUBTITLE_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      aria-pressed={subtitleStyle === st.id}
                      onClick={() => onSubtitleStyleChange(st.id)}
                      className={`rounded py-1 text-[10px] font-medium ${
                        subtitleStyle === st.id
                          ? 'bg-[#26272c] text-white'
                          : 'text-[#a1a1aa] hover:text-white'
                      }`}
                    >
                      {st.label.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        /* Saved Assets Panel */
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="space-y-2 border-b border-[#26272c] px-3.5 py-2.5">
            <div className="flex items-center gap-1 rounded-md bg-[#0d0e11] p-0.5">
              {(['all', 'sprite', 'background'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={assetFilter === f}
                  onClick={() => setAssetFilter(f)}
                  className={`flex-1 rounded py-1 text-[11px] font-medium ${
                    assetFilter === f ? 'bg-[#26272c] text-white' : 'text-[#a1a1aa]'
                  }`}
                >
                  {f === 'all' ? 'All' : f === 'sprite' ? 'Sprites' : 'BGs'}
                </button>
              ))}
            </div>

            {/* + Import Media Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleAssetDrop}
              className={`rounded-lg border px-2.5 py-2 transition-colors ${
                dragActive
                  ? 'border-white/50 bg-white/10'
                  : 'border-dashed border-[#2e2f36] bg-[#141519]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#f4f4f5]">Import Media</p>
                  <p className="text-[10px] text-[#a1a1aa]">
                    PNG, JPG, WebP, MP4, WebM
                  </p>
                </div>
                <button
                  type="button"
                  disabled={importingMedia}
                  onClick={() => assetImportInputRef.current?.click()}
                  className="flex shrink-0 items-center gap-1 rounded border border-[#2e2f36] bg-[#1b1c21] px-2.5 py-1 text-[11px] font-semibold text-[#e4e4e7] hover:border-[#4b4d58] disabled:opacity-60"
                >
                  {importingMedia ? (
                    <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <Upload className="h-3 w-3" strokeWidth={1.5} />
                  )}
                  Browse
                </button>
                <input
                  ref={assetImportInputRef}
                  type="file"
                  accept={ACCEPTED_MEDIA_ACCEPT}
                  onChange={(e) => {
                    void handleUploadFiles(e.target.files, 'library');
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>
              {importError && (
                <p role="alert" className="mt-1.5 text-[10px] text-rose-300">
                  {importError}
                </p>
              )}
            </div>

            {assetFilter !== 'background' && (
              <div className="space-y-1 rounded-lg border border-[#26272c] bg-[#141519] px-2.5 py-2">
                <div className="flex items-center justify-between text-[10px] text-[#a1a1aa]">
                  <span className="flex items-center gap-1 font-medium text-[#e4e4e7]">
                    <Scissors className="h-3 w-3 text-[#a1a1aa]" strokeWidth={1.5} />
                    Green-Screen (#00FF00) Tolerance
                  </span>
                  <span className="font-mono tabular-nums text-[#e4e4e7]">{chromaTolerance}</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  step={5}
                  value={chromaTolerance}
                  onChange={(e) => setChromaTolerance(Number(e.target.value))}
                  aria-label="Green-screen chroma-key tolerance"
                  className="w-full accent-[#f4f4f5]"
                />
              </div>
            )}

            <p className="text-[10px] text-[#71717a]">
              Click Apply or drag any asset straight onto the timeline.
            </p>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
            {filteredAssets.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#26272c] bg-[#0d0e11] px-4 py-10 text-center">
                <p className="text-xs font-medium text-[#d4d4d8]">
                  {assetFilter === 'sprite'
                    ? 'No character sprites saved yet — generate or save one in Character Studio'
                    : assetFilter === 'background'
                    ? 'No backgrounds saved yet — save one in Library'
                    : 'No saved assets yet — create characters or import media to inspect them here.'}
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
                const isVideo = asset.mediaKind === 'video' || Boolean(asset.videoUrl);
                return (
                  <div
                    key={asset.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/inkframe-asset', JSON.stringify(asset));
                    }}
                    className="cursor-grab overflow-hidden rounded-lg border border-[#26272c] bg-[#141519] active:cursor-grabbing"
                  >
                    <div
                      className={`relative w-full overflow-hidden ${
                        asset.type === 'background' ? 'aspect-video' : 'aspect-[4/3]'
                      } ${bgClass}`}
                    >
                      <StudioImage
                        src={asset.url}
                        alt={asset.name}
                        className="h-full w-full"
                        imgClassName={asset.type === 'sprite' ? 'object-contain' : 'object-cover'}
                      />
                      {isVideo && (
                        <span className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#e4e4e7]">
                          <Film className="h-2.5 w-2.5" strokeWidth={1.5} />
                          CLIP
                        </span>
                      )}
                    </div>
                    <div className="space-y-2 p-2">
                      <p
                        title={asset.name}
                        className="truncate text-[11px] font-semibold text-[#f4f4f5]"
                      >
                        {asset.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onApplyAsset(asset)}
                          className="studio-btn flex-1 rounded border border-[#26272c] bg-[#1b1c21] py-1 text-[10px] font-medium text-[#e4e4e7] hover:border-[#3f4048]"
                        >
                          Apply
                        </button>
                        {asset.type === 'sprite' && !isVideo && onSaveAsset && (
                          <button
                            type="button"
                            disabled={keyingAssetId === asset.id}
                            title="Remove #00FF00 green or solid background"
                            onClick={async () => {
                              setKeyingAssetId(asset.id);
                              try {
                                const cutoutUrl = await chromaKeyRemoveBackground(
                                  asset.url,
                                  chromaTolerance
                                );
                                onSaveAsset({
                                  ...asset,
                                  id: `${asset.id}-cut-${Date.now().toString(36).slice(-3)}`,
                                  name: `${asset.name} (Cutout)`,
                                  url: cutoutUrl,
                                  backgroundMode: 'transparent',
                                  createdAt: Date.now(),
                                });
                                onToast?.('Green-screen cutout saved to Assets', 'success');
                              } catch {
                                onToast?.('Could not key out this image', 'error');
                              } finally {
                                setKeyingAssetId(null);
                              }
                            }}
                            className="studio-btn flex items-center justify-center gap-1 rounded border border-[#2e2f36] bg-[#1b1c21] px-2 py-1 text-[10px] font-medium text-[#e4e4e7] hover:border-[#4b4d58] disabled:opacity-50"
                          >
                            {keyingAssetId === asset.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
                            ) : (
                              <Scissors className="h-3 w-3" strokeWidth={1.5} />
                            )}
                            Cutout
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDownloadAsset(asset)}
                          className="studio-btn flex flex-1 items-center justify-center gap-1 rounded bg-[#f4f4f5] py-1 text-[10px] font-semibold text-[#0d0e11] hover:bg-white"
                        >
                          <Download className="h-3 w-3" strokeWidth={1.5} />
                          {isVideo ? 'Save' : 'PNG'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAsset(asset.id)}
                          aria-label={`Delete ${asset.name}`}
                          className="studio-btn flex h-6 w-6 items-center justify-center rounded border border-[#26272c] bg-[#1b1c21] text-[#a1a1aa] hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" strokeWidth={1.5} />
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
