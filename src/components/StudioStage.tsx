import { useEffect, useRef, useState } from 'react';
import {
  Grid3x3,
  KeyRound,
  Layers,
  Mic,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Subtitles,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AvatarConfig,
  ColorGradeId,
  MusicTrackMoodId,
  NarratorPresetId,
  SubtitleStyleId,
  TimelineScene,
  VectorCastMember,
} from '../types/studio';
import { NARRATOR_PRESETS } from '../lib/constants';
import {
  COLOR_GRADE_PRESETS,
  drawStageFrame,
  getOrLoadInlineSvgImage,
  loadImageElement,
  loadVideoElement,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  VisualMediaSource,
} from '../lib/videoRenderer';
import { svgMarkupToDataUrl } from '../lib/vectorPuppetEngine';
import { LiveSfxController } from '../lib/sfxEngine';
import { blobToDataUrl } from '../lib/indexedDb';
import {
  cancelNaturalNarration,
  getRankedBrowserVoices,
  processAudioWithWebAudioCleanup,
  speakNaturalNarration,
} from '../lib/voiceEngine';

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
  colorGrade?: ColorGradeId;
  vectorCast?: VectorCastMember[];
  onColorGradeChange?: (grade: ColorGradeId) => void;
  onTogglePaperGrainInkContrast?: (next: boolean) => void;
  onAttachNarrationMp3?: (dataUrl: string, fileName: string, durationSec?: number) => void;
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
  cinematicBars = false,
  autoChapterCards = true,
  autoSpeedLines = true,
  autoOutroCard = true,
  paperGrainInkContrast = true,
  colorGrade = 'anime-ink',
  vectorCast,
  onColorGradeChange,
  onTogglePaperGrainInkContrast,
  onAttachNarrationMp3,
  onOpenApiKeys,
}: StudioStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mp3UploadRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recStartRef = useRef<number>(0);
  const recTimerRef = useRef<number | null>(null);
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<'fit' | '75' | '100' | '125'>('fit');
  const [showGuides, setShowGuides] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [muted, setMuted] = useState(false);
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const voiceBtnRef = useRef<HTMLButtonElement | null>(null);
  const [voicePopoverPos, setVoicePopoverPos] = useState<{ top: number; left: number } | null>(null);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>('');
  const [voiceSpeed, setVoiceSpeed] = useState<number>(1.0);
  const [voicePitch, setVoicePitch] = useState<number>(0.96);

  const toggleVoiceMenu = () => {
    if (voiceMenuOpen) {
      setVoiceMenuOpen(false);
      return;
    }
    const rect = voiceBtnRef.current?.getBoundingClientRect();
    if (rect) {
      const panelW = 288;
      const panelH = 310;
      const left = Math.max(12, Math.min(window.innerWidth - panelW - 12, rect.right - panelW));
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const top =
        spaceBelow >= panelH
          ? rect.bottom + 8
          : Math.max(12, Math.min(window.innerHeight - panelH - 12, rect.bottom + 8));
      setVoicePopoverPos({ top, left });
    }
    setVoiceMenuOpen(true);
  };

  useEffect(() => {
    if (!voiceMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVoiceMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [voiceMenuOpen]);

  const toggleMicRecord = async () => {
    setMicError(null);
    if (isRecordingMic) {
      mediaRecorderRef.current?.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicError('Mic recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recStartRef.current = performance.now();
      setRecSeconds(0);
      setIsRecordingMic(true);
      recTimerRef.current = window.setInterval(() => {
        setRecSeconds(Math.floor((performance.now() - recStartRef.current) / 1000));
      }, 250);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        if (recTimerRef.current !== null) {
          window.clearInterval(recTimerRef.current);
          recTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        setIsRecordingMic(false);
        const durSec = Math.max(2, Math.round(((performance.now() - recStartRef.current) / 1000) * 10) / 10);
        const rawBlob = new Blob(recChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const rawFile = new File([rawBlob], `voice-take-${Date.now()}.webm`, { type: rawBlob.type });
        if (onAttachNarrationMp3) {
          try {
            const cleanedUrl = await processAudioWithWebAudioCleanup(rawFile);
            const resp = await fetch(cleanedUrl);
            const wavBlob = await resp.blob();
            const dataUrl = await blobToDataUrl(wavBlob);
            URL.revokeObjectURL(cleanedUrl);
            if (dataUrl) onAttachNarrationMp3(dataUrl, 'Recorded Voiceover (Cleaned)', durSec);
          } catch {
            const dataUrl = await blobToDataUrl(rawBlob);
            if (dataUrl) onAttachNarrationMp3(dataUrl, 'Recorded Voiceover', durSec);
          }
        }
      };
      recorder.start(200);
    } catch {
      setIsRecordingMic(false);
      setMicError('Microphone access was denied.');
    }
  };

  useEffect(() => {
    const refreshVoices = () => {
      const ranked = getRankedBrowserVoices();
      setAvailableVoices(ranked);
      setSelectedVoiceName((prev) => prev || ranked[0]?.name || '');
    };
    refreshVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
      return () => window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices);
    }
    return undefined;
  }, []);

  useEffect(() => {
    if (!voiceMenuOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setVoiceMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [voiceMenuOpen]);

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
  const lastRafTimeRef = useRef<number>(currentTimeSec);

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

  // Preload active, previous, and next scene images/videos for zero-flash switching
  const [imgVersion, setImgVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    const activeIdx = Math.max(0, scenes.findIndex((s) => s.id === activeSceneId));
    const toPreload = [scenes[activeIdx], scenes[activeIdx - 1], scenes[activeIdx + 1]].filter(
      (s): s is TimelineScene => Boolean(s)
    );
    if (toPreload.length === 0) return;
    const tasks: Array<Promise<unknown>> = [];
    for (const s of toPreload) {
      tasks.push(getCachedImg(s.backgroundUrl));
      tasks.push(getCachedImg(s.spriteUrl));
      tasks.push(getCachedImg(s.spriteOpenUrl || s.spriteUrl));
      if (s.vectorPropSvg) {
        tasks.push(getCachedImg(svgMarkupToDataUrl(s.vectorPropSvg)));
      }
      tasks.push(getCachedVideo(s.videoUrl));
    }
    void Promise.all(tasks).then(() => {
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

    const propSrc = hit.scene.vectorPropSvg
      ? imgCacheRef.current.get(svgMarkupToDataUrl(hit.scene.vectorPropSvg)) ??
        getOrLoadInlineSvgImage(hit.scene.vectorPropSvg)
      : null;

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
      colorGrade,
      vectorCast,
      propImg: propSrc,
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
    colorGrade,
    vectorCast,
  ]);

  // Speak narration for current scene while playing
  const playSceneAudio = (scene: TimelineScene) => {
    if (muted) return;
    cancelNaturalNarration();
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
      speakNaturalNarration(scene.narration.trim(), {
        voiceName: selectedVoiceName || undefined,
        rate: voiceSpeed * (narrator.rate / 1.0),
        pitch: voicePitch * (narrator.pitch / 1.0),
      });
    }
  };

  const stopAudio = () => {
    cancelNaturalNarration();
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

  // Keep RAF anchor aligned if playhead is stepped externally (keyboard arrows / scrubber / jump) while playing
  useEffect(() => {
    if (!isPlaying) {
      lastRafTimeRef.current = currentTimeSec;
      return;
    }
    if (Math.abs(currentTimeSec - lastRafTimeRef.current) > 0.2) {
      playStartOffsetRef.current = currentTimeSec;
      playStartWallRef.current = performance.now();
      lastRafTimeRef.current = currentTimeSec;
    }
  }, [currentTimeSec, isPlaying]);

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
    lastRafTimeRef.current = playStartOffsetRef.current;

    let rafId = 0;
    const loop = () => {
      const elapsed = (performance.now() - playStartWallRef.current) / 1000;
      const nextTime = playStartOffsetRef.current + elapsed;

      if (nextTime >= totalDuration) {
        lastRafTimeRef.current = 0;
        onTimeChange(0);
        onPlayToggle(false);
        stopAudio();
        return;
      }

      lastRafTimeRef.current = nextTime;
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
    <div className="flex h-full min-h-0 flex-col bg-[#0d0e11]">
      {/* Canvas Stage Area */}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4 sm:p-6">
        <div
          className={`relative aspect-video overflow-hidden rounded-lg bg-[#0d0e11] ring-1 ring-[#2a2b31] shadow-2xl transition-all duration-150 ${zoomWidthClass}`}
        >
          <canvas
            ref={canvasRef}
            width={STAGE_WIDTH}
            height={STAGE_HEIGHT}
            className="block h-full w-full object-cover"
            aria-label="16:9 Animation Stage Preview"
          />
        </div>
      </div>

      {/* Device Voiceover Notice & 1-Click Narration MP3 Fallback Strip */}
      {!hasBakedAudio && (onAttachNarrationMp3 || onOpenApiKeys) && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#222328] bg-[#121317] px-4 py-1.5 text-[11px] text-[#a1a1aa]">
          <span>
            Live device speech preview active on Timeline · Add studio voice for exported video:
          </span>
          <div className="flex items-center gap-2">
            {onAttachNarrationMp3 && (
              <>
                <button
                  type="button"
                  onClick={() => mp3UploadRef.current?.click()}
                  className="studio-btn flex items-center gap-1 rounded border border-[#2e2f36] bg-[#1b1c21] px-2.5 py-1 text-[11px] font-medium text-[#f4f4f5] whitespace-nowrap hover:border-[#4b4d56]"
                >
                  <Upload className="h-3 w-3 text-[#d4d4d8]" strokeWidth={1.5} />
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
                      try {
                        const cleanedUrl = await processAudioWithWebAudioCleanup(f);
                        const resp = await fetch(cleanedUrl);
                        const blob = await resp.blob();
                        const dataUrl = await blobToDataUrl(blob);
                        URL.revokeObjectURL(cleanedUrl);
                        if (dataUrl) onAttachNarrationMp3(dataUrl, f.name);
                      } catch {
                        const dataUrl = await blobToDataUrl(f);
                        if (dataUrl) onAttachNarrationMp3(dataUrl, f.name);
                      }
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
                className="studio-btn flex items-center gap-1 rounded border border-[#2e2f36] bg-[#1b1c21] px-2.5 py-1 text-[11px] font-semibold text-[#e4e4e7] whitespace-nowrap hover:border-[#4b4d56]"
              >
                <KeyRound className="h-3 w-3" strokeWidth={1.5} />
                Optional TTS Key
              </button>
            )}
          </div>
        </div>
      )}

      {/* Transport Controls Strip */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#222328] bg-[#141519] px-4 py-2.5">
        {/* Left: Timecode */}
        <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
          <span className="font-semibold text-[#f4f4f5]">{fmtTime(currentTimeSec)}</span>
          <span className="text-[#52525b]">/</span>
          <span className="text-[#9ca3af]">{fmtTime(totalDuration)}</span>
        </div>

        {/* Center: Playback Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => jumpScene(-1)}
            aria-label="Previous scene"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#a1a1aa] hover:bg-[#1e1f25] hover:text-white"
          >
            <SkipBack className="h-4 w-4" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => onPlayToggle(!isPlaying)}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="studio-btn flex h-9 w-9 items-center justify-center rounded-full bg-[#f4f4f5] text-[#0d0e11] hover:bg-white"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" strokeWidth={1.5} />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" strokeWidth={1.5} />
            )}
          </button>

          <button
            type="button"
            onClick={handleStop}
            aria-label="Stop"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#a1a1aa] hover:bg-[#1e1f25] hover:text-white"
          >
            <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => jumpScene(1)}
            aria-label="Next scene"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#a1a1aa] hover:bg-[#1e1f25] hover:text-white"
          >
            <SkipForward className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Right: Stage Utility Toggles */}
        <div className="relative flex flex-wrap items-center gap-1.5">
          {onColorGradeChange && (
            <select
              value={colorGrade}
              onChange={(e) => onColorGradeChange(e.target.value as ColorGradeId)}
              aria-label="Color grade look"
              title="Free Color Grade LUT (baked into exports)"
              className="h-8 rounded-md border border-[#2a2b31] bg-[#1b1c21] px-2 text-[11px] font-medium text-[#e4e4e7] hover:border-[#4b4d56]"
            >
              {COLOR_GRADE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          )}

          <button
            ref={voiceBtnRef}
            type="button"
            onClick={toggleVoiceMenu}
            title="Browser voiceover settings, preview & free mic recorder"
            className={`flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
              isRecordingMic
                ? 'border-rose-500/60 bg-rose-500/15 text-rose-300'
                : voiceMenuOpen
                ? 'border-white/25 bg-white/10 text-white'
                : 'border-transparent text-[#9ca3af] hover:bg-[#1b1c21] hover:text-white'
            }`}
          >
            <Mic strokeWidth={1.5} className={`h-3.5 w-3.5 ${isRecordingMic ? 'animate-pulse' : ''}`} />
            {isRecordingMic ? `Rec ${recSeconds}s` : 'Voice'}
          </button>

          {voiceMenuOpen && (
            <>
              <div
                aria-hidden="true"
                onClick={() => setVoiceMenuOpen(false)}
                className="fixed inset-0 z-40"
              />
              <div
                role="dialog"
                aria-label="Natural Voice Picker"
                style={
                  voicePopoverPos
                    ? { top: `${voicePopoverPos.top}px`, left: `${voicePopoverPos.left}px` }
                    : { bottom: '16px', right: '16px' }
                }
                className="studio-modal-enter fixed z-50 max-h-[320px] w-72 max-w-[calc(100vw-2rem)] space-y-3 overflow-y-auto rounded-xl border border-white/[0.14] bg-[#0B0B0D] p-3.5 shadow-2xl"
              >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#f4f4f5]">Natural Voice Picker</span>
                <button
                  type="button"
                  onClick={() =>
                    speakNaturalNarration(
                      'This is how your InkFrame Studio narration sounds during playback.',
                      {
                        voiceName: selectedVoiceName || undefined,
                        rate: voiceSpeed,
                        pitch: voicePitch,
                      }
                    )
                  }
                  className="studio-btn rounded-md bg-[#f4f4f5] px-2.5 py-1 text-[10px] font-bold text-[#0d0e11] hover:bg-white"
                >
                  Preview Voice
                </button>
              </div>
              <select
                value={selectedVoiceName}
                onChange={(e) => setSelectedVoiceName(e.target.value)}
                aria-label="Select browser narration voice"
                className="h-8 w-full rounded-md border border-[#2a2b31] bg-[#0d0e11] px-2 text-[11px] text-[#f4f4f5]"
              >
                {availableVoices.length === 0 ? (
                  <option value="">System default voice</option>
                ) : (
                  availableVoices.slice(0, 24).map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))
                )}
              </select>
              <label className="block space-y-1 text-[10px] text-[#9ca3af]">
                <span className="flex justify-between tabular-nums">
                  <span>Speed</span>
                  <span className="font-mono text-[#f4f4f5]">{voiceSpeed.toFixed(2)}×</span>
                </span>
                <input
                  type="range"
                  min={0.85}
                  max={1.15}
                  step={0.01}
                  value={voiceSpeed}
                  onChange={(e) => setVoiceSpeed(Number(e.target.value))}
                  className="w-full accent-[#f4f4f5]"
                />
              </label>
              <label className="block space-y-1 text-[10px] text-[#9ca3af]">
                <span className="flex justify-between tabular-nums">
                  <span>Warmth / Pitch</span>
                  <span className="font-mono text-[#f4f4f5]">{voicePitch.toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  min={0.8}
                  max={1.2}
                  step={0.01}
                  value={voicePitch}
                  onChange={(e) => setVoicePitch(Number(e.target.value))}
                  className="w-full accent-[#f4f4f5]"
                />
              </label>

              {onAttachNarrationMp3 && (
                <div className="space-y-1.5 border-t border-[#26272c] pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold text-[#e4e4e7]">
                      Studio Mic Recorder (Free)
                    </span>
                    <span className="font-mono text-[10px] text-[#9ca3af] tabular-nums">
                      {isRecordingMic ? `${recSeconds}s` : 'Auto-cleaned'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleMicRecord()}
                    className={`studio-btn flex w-full items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${
                      isRecordingMic
                        ? 'bg-rose-500 text-white hover:bg-rose-600'
                        : 'border border-[#2e2f36] bg-[#1b1c21] text-[#f4f4f5] hover:border-[#4b4d56]'
                    }`}
                  >
                    <Mic strokeWidth={1.5} className={`h-3.5 w-3.5 ${isRecordingMic ? 'animate-pulse' : 'text-[#d4d4d8]'}`} />
                    {isRecordingMic ? 'Stop & Attach to Scene' : 'Record Voiceover for Scene'}
                  </button>
                  {micError && (
                    <p className="text-[10px] text-rose-300">{micError}</p>
                  )}
                </div>
              )}
              </div>
            </>
          )}

          <button
            type="button"
            onClick={() => setMuted((v) => !v)}
            aria-label={muted ? 'Unmute preview' : 'Mute preview'}
            className={`flex h-8 w-8 items-center justify-center rounded-md border text-xs ${
              muted
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                : 'border-transparent text-[#9ca3af] hover:bg-[#1b1c21] hover:text-white'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4" strokeWidth={1.5} /> : <Volume2 className="h-4 w-4" strokeWidth={1.5} />}
          </button>

          <button
            type="button"
            onClick={() => setShowSubtitles((v) => !v)}
            title="Toggle subtitle preview"
            className={`flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
              showSubtitles
                ? 'border-white/25 bg-white/10 text-white'
                : 'border-transparent text-[#9ca3af] hover:bg-[#1b1c21] hover:text-white'
            }`}
          >
            <Subtitles className="h-3.5 w-3.5" strokeWidth={1.5} />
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
                  ? 'border-white/25 bg-white/10 text-white'
                  : 'border-transparent text-[#9ca3af] hover:bg-[#1b1c21] hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" strokeWidth={1.5} />
              Ink Paper
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowGuides((v) => !v)}
            title="Toggle safe-frame guides"
            className={`flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
              showGuides
                ? 'border-white/25 bg-white/10 text-white'
                : 'border-transparent text-[#9ca3af] hover:bg-[#1b1c21] hover:text-white'
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5" strokeWidth={1.5} />
            Guides
          </button>

          <select
            value={zoom}
            onChange={(e) => setZoom(e.target.value as typeof zoom)}
            aria-label="Stage zoom level"
            className="h-8 rounded-md border border-[#2a2b31] bg-[#1b1c21] px-2 font-mono text-[11px] text-[#e4e4e7]"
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
