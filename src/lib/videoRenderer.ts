import {
  AvatarConfig,
  MouthShapeId,
  StoryProject,
  SubtitleStyleId,
  TimelineScene,
} from '../types/studio';
import { drawAvatarVectorLayer } from './avatarRenderer';
import { drawLayeredBackground } from './backgroundRenderer';

export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 720;

export function getSupportedVideoMimeTypes(): Array<{
  mime: string;
  ext: 'mp4' | 'webm';
  label: string;
}> {
  const candidates: Array<{ mime: string; ext: 'mp4' | 'webm'; label: string }> = [
    { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264)' },
    { mime: 'video/mp4', ext: 'mp4', label: 'MP4 (Browser native)' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9 HD)' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8 compatible)' },
    { mime: 'video/webm', ext: 'webm', label: 'WebM (Standard)' },
  ];
  if (typeof MediaRecorder === 'undefined') return candidates.slice(4);
  const supported = candidates.filter((c) => MediaRecorder.isTypeSupported(c.mime));
  return supported.length > 0 ? supported : candidates.slice(4);
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function getActiveCaptionChunk(
  narration: string,
  progress: number
): { text: string; chunkProgress: number } {
  const words = narration.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 12) {
    return { text: narration.trim(), chunkProgress: progress };
  }
  const chunkSize = 10;
  const totalChunks = Math.ceil(words.length / chunkSize);
  const scaled = Math.max(0, Math.min(totalChunks - 0.0001, progress * totalChunks));
  const chunkIndex = Math.floor(scaled);
  return {
    text: words.slice(chunkIndex * chunkSize, (chunkIndex + 1) * chunkSize).join(' '),
    chunkProgress: scaled - chunkIndex,
  };
}

/**
 * Picks one of the 5 expressive mouth shapes driven either by live audio volume (0..1)
 * or natural speaking cadence during playback.
 */
export function computeAutoMouthShape(
  scene: TimelineScene,
  elapsedSec: number,
  isPlaying: boolean,
  audioAmplitude?: number
): MouthShapeId {
  if (!scene.lipSync || !isPlaying) {
    if (scene.expression === 'shocked') return 'shocked-o';
    if (scene.expression === 'angry') return 'grit-teeth';
    if (scene.expression === 'talking') return 'half-open';
    return 'closed';
  }

  if (audioAmplitude !== undefined) {
    if (audioAmplitude < 0.05) {
      return scene.expression === 'angry' ? 'grit-teeth' : 'closed';
    }
    if (audioAmplitude < 0.14) {
      return 'half-open';
    }
    if (scene.expression === 'shocked') return 'shocked-o';
    if (scene.expression === 'angry' && audioAmplitude > 0.28) return 'grit-teeth';
    return 'wide-talk';
  }

  // Cadence-driven syllable rhythm for browser speechSynthesis / silent preview
  const wave =
    Math.sin(elapsedSec * 13.5) * 0.55 +
    Math.sin(elapsedSec * 21.3 + 0.8) * 0.3 +
    Math.cos(elapsedSec * 7.2) * 0.15;

  if (scene.expression === 'shocked') {
    return wave > 0.08 ? 'shocked-o' : wave > -0.25 ? 'half-open' : 'closed';
  }
  if (scene.expression === 'angry') {
    return wave > 0.35 ? 'wide-talk' : wave > -0.15 ? 'grit-teeth' : 'half-open';
  }
  if (wave > 0.26) return 'wide-talk';
  if (wave > -0.12) return 'half-open';
  return 'closed';
}

function shouldBlinkNow(elapsedSec: number): boolean {
  // Natural irregular blink roughly every 3.4 seconds for ~140ms
  const cycle = elapsedSec % 3.4;
  return cycle > 3.24 && cycle < 3.38;
}

export function drawStageFrame(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  bgImg: HTMLImageElement | null,
  spriteClosedImg: HTMLImageElement | null,
  spriteOpenImg: HTMLImageElement | null,
  progress: number, // 0..1 within scene
  elapsedSec: number,
  options: {
    showSubtitles: boolean;
    subtitleStyle: SubtitleStyleId;
    showSafeGuides?: boolean;
    isPlaying: boolean;
    mouthOpenOverride?: boolean;
    mouthShapeOverride?: MouthShapeId;
    audioAmplitude?: number;
    avatarConfig?: AvatarConfig;
  }
): void {
  const W = STAGE_WIDTH;
  const H = STAGE_HEIGHT;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#0c0d10';
  ctx.fillRect(0, 0, W, H);

  // Camera Motion Math (Smooth Slow Push-In, Dramatic Pan, Impact Shake)
  let camScale = 1.0;
  let camX = 0;
  let camY = 0;

  if (scene.cameraMotion === 'zoom-in') {
    camScale = 1.0 + progress * 0.14;
  } else if (scene.cameraMotion === 'pan-left') {
    camScale = 1.09;
    camX = 42 - progress * 84;
  } else if (scene.cameraMotion === 'pan-right') {
    camScale = 1.09;
    camX = -42 + progress * 84;
  } else if (scene.cameraMotion === 'shake' && options.isPlaying) {
    camScale = 1.05;
    camX = Math.sin(elapsedSec * 46) * 7.5;
    camY = Math.cos(elapsedSec * 55) * 5;
  }

  // Layer 1: Live Parallax 2D Vector Background (or custom uploaded AI image if provided)
  const useLiveVectorBg =
    scene.useVectorArt !== false &&
    (!bgImg || !scene.backgroundUrl || scene.backgroundUrl.startsWith('data:image/png'));

  if (useLiveVectorBg || !bgImg || !bgImg.complete || bgImg.naturalWidth === 0) {
    drawLayeredBackground(
      ctx,
      scene.backgroundPreset || 'night-rooftop',
      W,
      H,
      elapsedSec,
      camScale,
      camX,
      camY
    );
  } else {
    ctx.save();
    ctx.translate(W / 2 + camX, H / 2 + camY);
    ctx.scale(camScale, camScale);
    const ratio = Math.max(W / bgImg.width, H / bgImg.height);
    const drawW = bgImg.width * ratio;
    const drawH = bgImg.height * ratio;
    ctx.drawImage(bgImg, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  // Layer 2: Character Acting (5-shape lip-sync, breathing, blinking, scarf sway, God-Mode aura)
  const mouthShape: MouthShapeId = options.mouthShapeOverride
    ? options.mouthShapeOverride
    : options.mouthOpenOverride !== undefined
    ? options.mouthOpenOverride
      ? scene.expression === 'shocked'
        ? 'shocked-o'
        : 'wide-talk'
      : 'closed'
    : computeAutoMouthShape(scene, elapsedSec, options.isPlaying, options.audioAmplitude);

  const talkingBob =
    scene.lipSync && options.isPlaying && mouthShape !== 'closed'
      ? Math.abs(Math.sin(elapsedSec * 8.5)) * -7
      : 0;
  const centerX = W / 2 + (scene.characterX / 100) * W + camX * 0.3;
  const bottomY = H + talkingBob + camY * 0.3;
  const drawH = 615 * scene.characterScale;

  if (options.avatarConfig && scene.useVectorArt !== false) {
    drawAvatarVectorLayer(
      ctx,
      {
        ...options.avatarConfig,
        expression: scene.expression,
        flipHorizontal: scene.flipHorizontal,
      },
      centerX,
      bottomY,
      drawH,
      {
        mouthShape,
        blink: shouldBlinkNow(elapsedSec),
        breathPhase: elapsedSec * 2.15,
        timeSec: elapsedSec,
        powerAura: Boolean(scene.powerAura || scene.expression === 'god-mode'),
      }
    );
  } else {
    const isOpen = mouthShape !== 'closed';
    const activeSprite =
      isOpen && spriteOpenImg && spriteOpenImg.complete && spriteOpenImg.naturalWidth > 0
        ? spriteOpenImg
        : spriteClosedImg;

    if (activeSprite && activeSprite.complete && activeSprite.naturalWidth > 0) {
      const drawW = (activeSprite.width / activeSprite.height) * drawH;
      ctx.save();
      ctx.translate(centerX, bottomY);
      if (scene.flipHorizontal) {
        ctx.scale(-1, 1);
      }
      ctx.drawImage(activeSprite, -drawW / 2, -drawH, drawW, drawH);
      ctx.restore();
    }
  }

  // Layer 3: Animated Bold YouTube-Style Subtitles
  if (options.showSubtitles && scene.narration.trim()) {
    const { text: caption, chunkProgress } = getActiveCaptionChunk(scene.narration, progress);
    // Subtle pop-in scale at the start of each phrase chunk
    const popScale =
      options.isPlaying && chunkProgress < 0.08
        ? 0.93 + (chunkProgress / 0.08) * 0.07
        : 1.0;

    ctx.save();
    ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lines = wrapLines(ctx, caption, W - 210, 2);
    const lineHeight = 44;
    const totalH = lines.length * lineHeight;
    const startY = H - 58 - totalH / 2;

    ctx.translate(W / 2, startY + totalH / 2 - lineHeight / 2);
    ctx.scale(popScale, popScale);
    ctx.translate(-W / 2, -(startY + totalH / 2 - lineHeight / 2));

    if (options.subtitleStyle === 'minimal') {
      ctx.fillStyle = 'rgba(10, 12, 16, 0.78)';
      ctx.fillRect(0, startY - 30, W, totalH + 38);
      ctx.fillStyle = '#ffffff';
      lines.forEach((line, i) => {
        ctx.fillText(line, W / 2, startY + i * lineHeight + 6);
      });
    } else if (options.subtitleStyle === 'comic') {
      const boxW = Math.min(
        W - 140,
        Math.max(...lines.map((l) => ctx.measureText(l).width)) + 56
      );
      const boxX = (W - boxW) / 2;
      const boxY = startY - 28;
      ctx.fillStyle = '#fffdf7';
      ctx.strokeStyle = '#121318';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, totalH + 30, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#121318';
      lines.forEach((line, i) => {
        ctx.fillText(line, W / 2, startY + i * lineHeight + 7);
      });
    } else {
      // YouTube Bold: thick dark ink outline + bright white/amber punch
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#090a0f';
      ctx.lineWidth = 11;
      lines.forEach((line, i) => {
        const y = startY + i * lineHeight;
        ctx.strokeText(line, W / 2, y);
        ctx.fillStyle = i === 0 ? '#ffffff' : '#fde047';
        ctx.fillText(line, W / 2, y);
      });
    }
    ctx.restore();
  }

  // Optional Safe-Frame Guides (never drawn during video export)
  if (options.showSafeGuides) {
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(W * 0.05, H * 0.05, W * 0.9, H * 0.9);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.strokeRect(W * 0.1, H * 0.1, W * 0.8, H * 0.8);
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(W / 2 - 14, H / 2);
    ctx.lineTo(W / 2 + 14, H / 2);
    ctx.moveTo(W / 2, H / 2 - 14);
    ctx.lineTo(W / 2, H / 2 + 14);
    ctx.stroke();
    ctx.restore();
  }
}

export function loadImageElement(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export interface RenderVideoOptions {
  project: StoryProject;
  mimeType: string;
  includeSubtitles: boolean;
  includeAmbientPad: boolean;
  avatarConfig?: AvatarConfig;
  onProgress: (info: {
    percent: number;
    sceneLabel: string;
    elapsedSec: number;
    totalSec: number;
  }) => void;
  signal?: AbortSignal;
}

export async function renderTimelineToVideoBlob(
  opts: RenderVideoOptions
): Promise<{ blob: Blob; mimeType: string; hasVoiceTracks: boolean }> {
  const {
    project,
    mimeType,
    includeSubtitles,
    includeAmbientPad,
    avatarConfig,
    onProgress,
    signal,
  } = opts;
  const scenes = project.scenes;
  if (scenes.length === 0) {
    throw new Error('Add at least one scene to the timeline before exporting.');
  }

  // Preload all scene images (used for custom AI uploads or non-vector scenes)
  const preloaded = await Promise.all(
    scenes.map(async (scene) => ({
      scene,
      bg: await loadImageElement(scene.backgroundUrl),
      closed: await loadImageElement(scene.spriteUrl),
      open: await loadImageElement(scene.spriteOpenUrl || scene.spriteUrl),
    }))
  );

  const canvas = document.createElement('canvas');
  canvas.width = STAGE_WIDTH;
  canvas.height = STAGE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize 2D export canvas.');

  const totalDuration = scenes.reduce((acc, s) => acc + Math.max(1, s.durationSec), 0);
  const canvasStream = canvas.captureStream(30);

  // AudioContext for muxing voiceover MP3 blobs + real-time amplitude lip-sync analysis
  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let timeDomainData: Uint8Array<ArrayBuffer> | null = null;
  let hasVoiceTracks = false;

  try {
    audioCtx = new AudioContext();
    const dest = audioCtx.createMediaStreamDestination();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    timeDomainData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    let offsetSec = 0;
    for (const s of scenes) {
      if (s.audioUrl) {
        try {
          const resp = await fetch(s.audioUrl);
          const arr = await resp.arrayBuffer();
          const buf = await audioCtx.decodeAudioData(arr);
          const srcNode = audioCtx.createBufferSource();
          srcNode.buffer = buf;
          srcNode.connect(dest);
          srcNode.connect(analyser);
          srcNode.start(audioCtx.currentTime + offsetSec + 0.05);
          hasVoiceTracks = true;
        } catch {
          // Skip undecodable audio track safely
        }
      }
      offsetSec += Math.max(1, s.durationSec);
    }

    if (includeAmbientPad) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 110;
      gain.gain.value = 0.014;
      osc.connect(gain);
      gain.connect(dest);
      osc.start(audioCtx.currentTime);
      osc.stop(audioCtx.currentTime + totalDuration + 0.5);
    }

    const audioTrack = dest.stream.getAudioTracks()[0];
    if (audioTrack) canvasStream.addTrack(audioTrack);
  } catch {
    // Fallback cleanly to video-only stream if AudioContext blocked
  }

  const recorderMime = MediaRecorder.isTypeSupported(mimeType) ? mimeType : 'video/webm';
  const recorder = new MediaRecorder(canvasStream, {
    mimeType: recorderMime,
    videoBitsPerSecond: 5_000_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      if (audioCtx) {
        audioCtx.close().catch(() => {});
      }
      resolve(new Blob(chunks, { type: recorderMime }));
    };
    recorder.onerror = () => {
      if (audioCtx) audioCtx.close().catch(() => {});
      reject(new Error('Browser video recording failed.'));
    };
  });

  recorder.start(150);

  // Real-time synced frame rendering loop (30fps)
  const startWall = performance.now();
  await new Promise<void>((resolve, reject) => {
    const tick = () => {
      if (signal?.aborted) {
        recorder.stop();
        reject(new Error('Export cancelled.'));
        return;
      }

      const elapsed = (performance.now() - startWall) / 1000;
      if (elapsed >= totalDuration) {
        onProgress({
          percent: 100,
          sceneLabel: 'Finalizing video...',
          elapsedSec: totalDuration,
          totalSec: totalDuration,
        });
        recorder.stop();
        resolve();
        return;
      }

      // Compute RMS amplitude from live voice track for real lip-sync
      let amplitude: number | undefined;
      if (hasVoiceTracks && analyser && timeDomainData) {
        analyser.getByteTimeDomainData(timeDomainData);
        let sum = 0;
        for (let i = 0; i < timeDomainData.length; i++) {
          const v = (timeDomainData[i] - 128) / 128;
          sum += v * v;
        }
        amplitude = Math.sqrt(sum / timeDomainData.length);
      }

      // Locate active scene
      let cursor = 0;
      let activeItem = preloaded[0];
      let sceneProgress = 0;
      for (const item of preloaded) {
        const dur = Math.max(1, item.scene.durationSec);
        if (elapsed <= cursor + dur) {
          activeItem = item;
          sceneProgress = (elapsed - cursor) / dur;
          break;
        }
        cursor += dur;
      }

      drawStageFrame(
        ctx,
        activeItem.scene,
        activeItem.bg,
        activeItem.closed,
        activeItem.open,
        sceneProgress,
        elapsed,
        {
          showSubtitles: includeSubtitles,
          subtitleStyle: project.subtitleStyle,
          showSafeGuides: false,
          isPlaying: true,
          audioAmplitude: amplitude,
          avatarConfig,
        }
      );

      onProgress({
        percent: Math.min(99, Math.round((elapsed / totalDuration) * 100)),
        sceneLabel: `Scene ${activeItem.scene.chapterNumber}: ${activeItem.scene.chapterTitle}`,
        elapsedSec: elapsed,
        totalSec: totalDuration,
      });

      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const blob = await done;
  return { blob, mimeType: recorderMime, hasVoiceTracks };
}
