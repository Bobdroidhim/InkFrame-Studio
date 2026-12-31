import { useEffect, useRef, useState } from 'react';
import {
  Grid3x3,
  KeyRound,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Subtitles,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AvatarConfig,
  MusicTrackMoodId,
  NarratorPresetId,
  SubtitleStyleId,
  TimelineScene,
} from '../types/studio';
import { NARRATOR_PRESETS } from '../lib/constants';
import {
  drawStageFrame,
  loadImageElement,
  loadVideoElement,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  VisualMediaSource,
} from '../lib/videoRenderer';
import { LiveSfxController } from '../lib/sfxEngine';
import { blobToDataUrl } from '../lib/indexedDb';

interface StudioStageProps {
  scenes: TimelineScene[];
  activeSceneId: string | null;
  onSelectScene: (sceneId: string) => void;
  currentTimeSec: number;
  onTimeChange: (sec: number) => void;
  isPlaying: boolean;
  onPlayToggle: (next: boolean) => void;
  subtitleStyle: SubtitleStyleId;
  narratorPreset: NarratorPresetId;
  avatarConfig?: AvatarConfig;
  sfxVolume?: number;
  autoBgmEnabled?: boolean;
  bgmVolume?: number;
  bgmMood?: MusicTrackMoodId;
  cinematicBars?: boolean;
  autoChapterCards?: boolean;
  autoSpeedLines?: boolean;
  autoOutroCard?: boolean;
  paperGrainInkContrast?: boolean;
  onTogglePaperGrainInkContrast?: (next: boolean) => void;
  onAttachNarrationMp3?: (dataUrl: string, fileName: string) => void;
  onOpenApiKeys?: () => void;
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function StudioStage({
  scenes,
  activeSceneId,
  onSelectScene,
  currentTimeSec,
  onTimeChange,
  isPlaying,
  onPlayToggle,
  subtitleStyle,
  narratorPreset,
  avatarConfig,
  sfxVolume = 0.55,
  autoBgmEnabled = true,
  bgmVolume = 0.34,
  bgmMood = 'dark-piano',
  cinematicBars = true,
  autoChapterCards = true,
  autoSpeedLines = true,
  autoOutroCard = true,
  paperGrainInkContrast = true,
  onTogglePaperGrainInkContrast,
  onAttachNarrationMp3,
  onOpenApiKeys,
}: StudioStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mp3UploadRef = useRef<HTMLInputElement | null>(null);
  const [zoom, setZoom] = useState<'fit' | '75' | '100' | '125'>('fit');
  const [showGuides, setShowGuides] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [muted, setMuted] = useState(false);

  // Cached decoded images & video clips for zero-flicker 60fps rendering
  const imgCacheRef = useRef<Map<string, HTMLImageElement | null>>(new Map());
  const videoCacheRef = useRef<Map<string, HTMLVideoElement | null>>(new Map());
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const amplitudeBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const lastSpokenSceneRef = useRef<string | null>(null);
  const sfxRef = useRef<LiveSfxController | null>(null);
  const playStartWallRef = useRef<number>(0);
  const playStartOffsetRef = useRef<number>(0);

  const hasBakedAudio = scenes.some((s) => Boolean(s.audioUrl));
  const totalDuration = scenes.reduce((sum, s) => sum + Math.max(1, s.durationSec), 0);

  // Determine active scene & local progress from currentTimeSec
  const resolveSceneAtTime = (t: number) => {
    if (scenes.length === 0) return null;
    if (!isPlaying && activeSceneId) {
      let cursor = 0;
      for (let i = 0; i < scenes.length; i++) {
        const dur = Math.max(1, scenes[i].durationSec);
        if (scenes[i].id === activeSceneId && t >= cursor - 0.05 && t <= cursor + dur + 0.05) {
          return {
            scene: scenes[i],
            index: i,
            sceneStart: cursor,
            progress: Math.min(0.9999, Math.max(0, (t - cursor) / dur)),
          };
        }
        cursor += dur;
      }
    }
    let cursor = 0;
    for (let i = 0; i < scenes.length; i++) {
      const dur = Math.max(1, scenes[i].durationSec);
      if (t < cursor + dur || i === scenes.length - 1) {
        return {
          scene: scenes[i],
          index: i,
          sceneStart: cursor,
          progress: Math.min(0.9999, Math.max(0, (t - cursor) / dur)),
        };
      }
      cursor += dur;
    }
    return null;
  };

  const getCachedImg = async (url?: string): Promise<HTMLImageElement | null> => {
    if (!url) return null;
    if (imgCacheRef.current.has(url)) return imgCacheRef.current.get(url) ?? null;
    const loaded = await loadImageElement(url);
    imgCacheRef.current.set(url, loaded);
    return loaded;
  };

  const getCachedVideo = async (url?: string): Promise<HTMLVideoElement | null> => {
    if (!url) return null;
    if (videoCacheRef.current.has(url)) return videoCacheRef.current.get(url) ?? null;
    const loaded = await loadVideoElement(url);
    videoCacheRef.current.set(url, loaded);
    return loaded;
  };

  // Preload active scene images/videos whenever active scene changes
  const [imgVersion, setImgVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    const active = scenes.find((s) => s.id === activeSceneId) ?? scenes[0];
    if (!active) return;
    void Promise.all([
      getCachedImg(active.backgroundUrl),
      getCachedImg(active.spriteUrl),
      getCachedImg(active.spriteOpenUrl || active.spriteUrl),
      getCachedVideo(active.videoUrl),
    ]).then(() => {
      if (alive) setImgVersion((v) => v + 1);
    });
    return () => {
      alive = false;
    };
  }, [activeSceneId, scenes]);

  // Sync HTMLVideoElement playback during timeline play/pause
  useEffect(() => {
    const active = scenes.find((s) => s.id === activeSceneId);
    videoCacheRef.current.forEach((vid, url) => {
      if (!vid) return;
      if (isPlaying && active?.videoUrl === url) {
        if (vid.paused) void vid.play().catch(() => {});
      } else if (!vid.paused) {
        vid.pause();
      }
    });
  }, [isPlaying, activeSceneId, scenes, imgVersion]);

  // Draw current frame to 1280x720 HTML5 canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const hit = resolveSceneAtTime(currentTimeSec);
    if (!hit) {
      ctx.fillStyle = '#0c0d10';
      ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      return;
    }

    const vid = hit.scene.videoUrl ? videoCacheRef.current.get(hit.scene.videoUrl) ?? null : null;
    const bg: VisualMediaSource | null =
      vid && vid.readyState >= 2 ? vid : imgCacheRef.current.get(hit.scene.backgroundUrl) ?? null;
    const spriteSrc: VisualMediaSource | null =
      hit.scene.spriteUrl && hit.scene.spriteUrl !== hit.scene.backgroundUrl
        ? imgCacheRef.current.get(hit.scene.spriteUrl) ?? null
        : null;
    const prevScene = hit.index > 0 ? scenes[hit.index - 1] : null;
    const prevVid = prevScene?.videoUrl ? videoCacheRef.current.get(prevScene.videoUrl) ?? null : null;
    const prevBg: VisualMediaSource | null = prevScene
      ? prevVid && prevVid.readyState >= 2
        ? prevVid
        : imgCacheRef.current.get(prevScene.backgroundUrl) ?? null
      : null;
    const sceneElapsedSec = Math.max(0, currentTimeSec - hit.sceneStart);

    let audioAmplitude = 0;
    if (isPlaying && analyserRef.current && amplitudeBufRef.current) {
      analyserRef.current.getByteTimeDomainData(amplitudeBufRef.current);
      let sum = 0;
      const buf = amplitudeBufRef.current;
      for (let k = 0; k < buf.length; k++) {
        const d = (buf[k] - 128) / 128;
        sum += d * d;
      }
      audioAmplitude = Math.min(1, Math.sqrt(sum / buf.length) * 3.4);
    }

    drawStageFrame(ctx, hit.scene, bg, spriteSrc, null, hit.progress, currentTimeSec, {
      showSubtitles,
      subtitleStyle,
      showSafeGuides: showGuides,
      isPlaying,
      prevBgImg: prevBg,
      prevScene,
      sceneElapsedSec,
      avatarConfig,
      audioAmplitude,
      cinematicBars,
      autoChapterCards,
      autoSpeedLines,
      autoOutroCard,
      paperGrainInkContrast,
      isFirstScene: hit.index === 0,
      isLastScene: hit.index === scenes.length - 1,
    });
  }, [
    currentTimeSec,
    activeSceneId,
    showSubtitles,
    subtitleStyle,
    showGuides,
    isPlaying,
    scenes,
    imgVersion,
    avatarConfig,
    cinematicBars,
    autoChapterCards,
    autoSpeedLines,
    autoOutroCard,
    paperGrainInkContrast,
  ]);

  // Speak narration for current scene while playing
  const playSceneAudio = (scene: TimelineScene) => {
    if (muted) return;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }

    if (scene.audioUrl) {
      const audio = new Audio(scene.audioUrl);
      audio.crossOrigin = 'anonymous';
      audioElRef.current = audio;
      try {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioContext();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const src = ctx.createMediaElementSource(audio);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        analyser.connect(ctx.destination);
        analyserRef.current = analyser;
        amplitudeBufRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      } catch {
        analyserRef.current = null;
      }
      void audio.play().catch(() => {});
      return;
    }
    analyserRef.current = null;

    if ('speechSynthesis' in window && scene.narration.trim()) {
      const narrator =
        NARRATOR_PRESETS.find((n) => n.id === narratorPreset) ?? NARRATOR_PRESETS[0];
      const utter = new SpeechSynthesisUtterance(scene.narration.trim());
      utter.pitch = narrator.pitch;
      utter.rate = narrator.rate;
      const voices = window.speechSynthesis.getVoices();
      const eng = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
      if (eng) utter.voice = eng;
      window.speechSynthesis.speak(utter);
    }
  };

  const stopAudio = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    sfxRef.current?.stop();
    lastSpokenSceneRef.current = null;
  };

  // Update live SFX volume smoothly while playing
  useEffect(() => {
    if (sfxRef.current) {
      sfxRef.current.setVolume(muted ? 0 : sfxVolume);
    }
  }, [sfxVolume, muted]);

  // Playback 60fps RAF clock
  useEffect(() => {
    if (!isPlaying) {
      stopAudio();
      return;
    }
    if (!sfxRef.current) {
      sfxRef.current = new LiveSfxController();
    }
    const startHit = resolveSceneAtTime(currentTimeSec);
    sfxRef.current.start(
      muted ? 0 : sfxVolume,
      startHit?.scene.mood ?? 'dramatic',
      !muted && autoBgmEnabled,
      bgmVolume,
      bgmMood
    );

    playStartWallRef.current = performance.now();
    playStartOffsetRef.current = currentTimeSec >= totalDuration - 0.1 ? 0 : currentTimeSec;

    let rafId = 0;
    const loop = () => {
      const elapsed = (performance.now() - playStartWallRef.current) / 1000;
      const nextTime = playStartOffsetRef.current + elapsed;

      if (nextTime >= totalDuration) {
        onTimeChange(0);
        onPlayToggle(false);
        stopAudio();
        return;
      }

      onTimeChange(nextTime);
      const hit = resolveSceneAtTime(nextTime);
      if (hit && hit.scene.id !== lastSpokenSceneRef.current) {
        lastSpokenSceneRef.current = hit.scene.id;
        if (hit.scene.id !== activeSceneId) onSelectScene(hit.scene.id);
        sfxRef.current?.playCutCues(hit.scene);
        playSceneAudio(hit.scene);
      }

      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, totalDuration, muted, narratorPreset, bgmMood]);

  // Clean up audio on unmount
  useEffect(() => () => stopAudio(), []);

  const jumpScene = (delta: -1 | 1) => {
    const idx = Math.max(
      0,
      scenes.findIndex((s) => s.id === activeSceneId)
    );
    const targetIdx = Math.min(scenes.length - 1, Math.max(0, idx + delta));
    const target = scenes[targetIdx];
    if (!target) return;
    let start = 0;
    for (let i = 0; i < targetIdx; i++) start += Math.max(1, scenes[i].durationSec);
    stopAudio();
    onSelectScene(target.id);
    onTimeChange(start);
  };

  const handleStop = () => {
    onPlayToggle(false);
    stopAudio();
    onTimeChange(0);
    if (scenes[0]) onSelectScene(scenes[0].id);
  };

  const zoomWidthClass =
    zoom === 'fit'
      ? 'w-full max-w-[920px]'
      : zoom === '75'
      ? 'w-[75%] max-w-[960px]'
      : zoom === '100'
      ? 'w-[100%] max-w-[1280px]'
      : 'w-[125%] max-w-none';

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0a0b0e]">
      {/* Canvas Stage Area */}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4 sm:p-6">
        <div
          className={`relative aspect-video overflow-hidden rounded-lg border border-[#2a2f3c] bg-[#0c0d10] shadow-2xl transition-all duration-150 ${zoomWidthClass}`}
        >
          <canvas
            ref={canvasRef}
            width={STAGE_WIDTH}
            height={STAGE_HEIGHT}
            className="h-full w-full object-contain"
            aria-label="16:9 Animation Stage Preview"
          />
        </div>
      </div>

      {/* Device Voiceover Notice & 1-Click Narration MP3 Fallback Strip */}
      {!hasBakedAudio && (onAttachNarrationMp3 || onOpenApiKeys) && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#1e222b] bg-[#0e1118] px-4 py-1.5 text-[11px] text-[#a5aebf]">
          <span>
            Live device speech preview active on Timeline · Add studio voice for exported video:
          </span>
          <div className="flex items-center gap-2">
            {onAttachNarrationMp3 && (
              <>
                <button
                  type="button"
                  onClick={() => mp3UploadRef.current?.click()}
                  className="flex items-center gap-1 rounded border border-[#2f3545] bg-[#161922] px-2.5 py-1 text-[11px] font-medium text-[#f1f3f5] whitespace-nowrap hover:border-[#f59e0b]"
                >
                  <Upload className="h-3 w-3 text-[#f59e0b]" />
                  Upload Narration MP3
                </button>
                <input
                  ref={mp3UploadRef}
                  type="file"
                  accept="audio/mpeg,audio/mp3,audio/wav,audio/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f && onAttachNarrationMp3) {
                      const dataUrl = await blobToDataUrl(f);
                      if (dataUrl) onAttachNarrationMp3(dataUrl, f.name);
                    }
                    e.target.value = '';
                  }}
                />
              </>
            )}
            {onOpenApiKeys && (
              <button
                type="button"
                onClick={onOpenApiKeys}
                className="flex items-center gap-1 rounded border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-2.5 py-1 text-[11px] font-semibold text-[#fcd34d] whitespace-nowrap hover:bg-[#f59e0b]/20"
              >
                <KeyRound className="h-3 w-3" />
                Add OpenAI Key
              </button>
            )}
          </div>
        </div>
      )}

      {/* Transport Controls Strip */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#1e222b] bg-[#101217] px-4 py-2.5">
        {/* Left: Timecode */}
        <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
          <span className="font-semibold text-[#f1f3f5]">{fmtTime(currentTimeSec)}</span>
          <span className="text-[#4a5263]">/</span>
          <span className="text-[#8891a2]">{fmtTime(totalDuration)}</span>
        </div>

        {/* Center: Playback Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => jumpScene(-1)}
            aria-label="Previous scene"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#b0b7c4] hover:bg-[#1c202a] hover:text-white"
          >
            <SkipBack className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onPlayToggle(!isPlaying)}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f59e0b] text-[#0c0d10] transition-colors hover:bg-[#fbbf24]"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={handleStop}
            aria-label="Stop"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#b0b7c4] hover:bg-[#1c202a] hover:text-white"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>

          <button
            type="button"
            onClick={() => jumpScene(1)}
            aria-label="Next scene"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#b0b7c4] hover:bg-[#1c202a] hover:text-white"
          >
            <SkipForward className="h-4 w-4" />
          </button>
        </div>

        {/* Right: Stage Utility Toggles */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMuted((v) => !v)}
            aria-label={muted ? 'Unmute preview' : 'Mute preview'}
            className={`flex h-8 w-8 items-center justify-center rounded-md border text-xs ${
              muted
                ? 'border-red-500/40 bg-red-500/10 text-red-300'
                : 'border-transparent text-[#a5aebf] hover:bg-[#1c202a] hover:text-white'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setShowSubtitles((v) => !v)}
            title="Toggle subtitle preview"
            className={`flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
              showSubtitles
                ? 'border-[#f59e0b]/50 bg-[#f59e0b]/15 text-[#fcd34d]'
                : 'border-transparent text-[#8891a2] hover:bg-[#1c202a] hover:text-white'
            }`}
          >
            <Subtitles className="h-3.5 w-3.5" />
            CC
          </button>

          {onTogglePaperGrainInkContrast && (
            <button
              type="button"
              aria-pressed={paperGrainInkContrast}
              onClick={() => onTogglePaperGrainInkContrast(!paperGrainInkContrast)}
              title="Toggle Subtle Paper Grain + Crisp Ink Contrast"
              className={`flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-medium whitespace-nowrap ${
                paperGrainInkContrast
                  ? 'border-[#f59e0b]/50 bg-[#f59e0b]/15 text-[#fcd34d]'
                  : 'border-transparent text-[#8891a2] hover:bg-[#1c202a] hover:text-white'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ink Paper
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowGuides((v) => !v)}
            title="Toggle safe-frame guides"
            className={`flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
              showGuides
                ? 'border-[#f59e0b]/50 bg-[#f59e0b]/15 text-[#fcd34d]'
                : 'border-transparent text-[#8891a2] hover:bg-[#1c202a] hover:text-white'
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5" />
            Guides
          </button>

          <select
            value={zoom}
            onChange={(e) => setZoom(e.target.value as typeof zoom)}
            aria-label="Stage zoom level"
            className="h-8 rounded-md border border-[#282d38] bg-[#161920] px-2 font-mono text-[11px] text-[#d4dae4]"
          >
            <option value="fit">Fit</option>
            <option value="75">75%</option>
            <option value="100">100%</option>
            <option value="125">125%</option>
          </select>
        </div>
      </div>
    </div>
  );
}
