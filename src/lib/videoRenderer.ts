import {
  AvatarConfig,
  ColorGradeId,
  SceneMoodId,
  StoryProject,
  SubtitleStyleId,
  TimelineScene,
  VectorCastMember,
} from '../types/studio';
import { preloadImageWithCors } from './animeImageEngine';
import { scheduleSfxForTimeline } from './sfxEngine';
import { computeCharacterMotionState } from './constants';
import {
  createDefaultVectorCast,
  drawGeometricVectorPuppet,
  drawVectorPropOverlay,
  svgMarkupToDataUrl,
} from './vectorPuppetEngine';

const inlineSvgImgCache = new Map<string, HTMLImageElement>();
export function getOrLoadInlineSvgImage(svgMarkup?: string): HTMLImageElement | null {
  if (!svgMarkup) return null;
  const cached = inlineSvgImgCache.get(svgMarkup);
  if (cached) return cached.complete && cached.naturalWidth > 0 ? cached : null;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = svgMarkupToDataUrl(svgMarkup);
  inlineSvgImgCache.set(svgMarkup, img);
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export const COLOR_GRADE_PRESETS: Array<{ id: ColorGradeId; label: string; filter: string }> = [
  { id: 'anime-ink', label: 'Anime Ink', filter: 'contrast(1.07) saturate(0.94)' },
  { id: 'cyber-noir', label: 'Cyber Noir', filter: 'contrast(1.22) saturate(1.18) hue-rotate(8deg) brightness(0.94)' },
  { id: 'crimson-thriller', label: 'Crimson Thriller', filter: 'contrast(1.18) saturate(1.12) sepia(0.18) hue-rotate(-14deg)' },
  { id: 'golden-hour', label: 'Golden Hour', filter: 'contrast(1.06) saturate(1.16) sepia(0.22) brightness(1.04)' },
  { id: 'vintage-manga', label: 'Vintage Manga', filter: 'contrast(1.28) saturate(0.45) sepia(0.14)' },
  { id: 'midnight-rain', label: 'Midnight Rain', filter: 'contrast(1.14) saturate(0.82) brightness(0.9) hue-rotate(16deg)' },
];

export function getColorGradeFilter(grade?: ColorGradeId): string {
  return COLOR_GRADE_PRESETS.find((g) => g.id === grade)?.filter ?? COLOR_GRADE_PRESETS[0].filter;
}

export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 720;

export function getSupportedVideoMimeTypes(): Array<{
  mime: string;
  ext: 'mp4' | 'webm';
  label: string;
}> {
  const candidates: Array<{ mime: string; ext: 'mp4' | 'webm'; label: string }> = [
    { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 HD)' },
    { mime: 'video/mp4', ext: 'mp4', label: 'MP4 (Browser native)' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9 60fps)' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8 compatible)' },
    { mime: 'video/webm', ext: 'webm', label: 'WebM (Standard)' },
  ];
  if (typeof MediaRecorder === 'undefined') return candidates.slice(4);
  const supported = candidates.filter((c) => MediaRecorder.isTypeSupported(c.mime));
  return supported.length > 0 ? supported : candidates.slice(4);
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * Math.max(0, Math.min(1, t))) - 1) / 2;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// Pre-computed lightweight film-grain tile (drawn cheaply at 60fps)
let grainPatternCanvas: HTMLCanvasElement | null = null;
function getGrainCanvas(): HTMLCanvasElement {
  if (grainPatternCanvas) return grainPatternCanvas;
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const gctx = c.getContext('2d');
  if (gctx) {
    const imgData = gctx.createImageData(c.width, c.height);
    for (let i = 0; i < imgData.data.length; i += 4) {
      const v = Math.random() > 0.5 ? 255 : 0;
      imgData.data[i] = v;
      imgData.data[i + 1] = v;
      imgData.data[i + 2] = v;
      imgData.data[i + 3] = 16;
    }
    gctx.putImageData(imgData, 0, 0);
  }
  grainPatternCanvas = c;
  return c;
}

export type VisualMediaSource = HTMLImageElement | HTMLVideoElement;

function isMediaReady(src: VisualMediaSource | null | undefined): src is VisualMediaSource {
  if (!src) return false;
  if (src instanceof HTMLVideoElement) {
    return src.readyState >= 2 && src.videoWidth > 0 && src.videoHeight > 0;
  }
  return src.complete && src.naturalWidth > 0;
}

function getMediaDims(src: VisualMediaSource): { w: number; h: number } {
  if (src instanceof HTMLVideoElement) {
    return { w: src.videoWidth || 1280, h: src.videoHeight || 720 };
  }
  return { w: src.width || 1280, h: src.height || 720 };
}

function getCameraTransform(
  scene: TimelineScene,
  progress: number,
  sceneElapsedSec: number,
  isPlaying: boolean,
  scaleFactor = 1
): { scale: number; tx: number; ty: number } {
  const eased = easeInOutSine(progress);
  let scale = 1.0;
  let tx = 0;
  let ty = 0;

  switch (scene.cameraMotion) {
    case 'zoom-in':
      scale = 1.0 + eased * 0.16;
      break;
    case 'pull-out':
      scale = 1.15 - eased * 0.15;
      break;
    case 'crash-zoom': {
      if (isPlaying && sceneElapsedSec < 0.28) {
        const snap = 1 - Math.pow(1 - sceneElapsedSec / 0.28, 3);
        scale = 1.38 - snap * 0.31;
      } else {
        scale = 1.07 + eased * 0.08;
      }
      break;
    }
    case 'pan-left':
      scale = 1.13;
      tx = 58 - eased * 116;
      break;
    case 'pan-right':
      scale = 1.13;
      tx = -58 + eased * 116;
      break;
    case 'shake':
      scale = 1.09 + eased * 0.06;
      if (isPlaying) {
        if (sceneElapsedSec < 0.42) {
          const decay = 1 - sceneElapsedSec / 0.42;
          tx = Math.sin(sceneElapsedSec * 92) * 19 * decay;
          ty = Math.cos(sceneElapsedSec * 107) * 14 * decay;
        } else {
          tx = Math.sin(sceneElapsedSec * 7.5) * 3.2;
          ty = Math.cos(sceneElapsedSec * 6.2) * 2.2;
        }
      }
      break;
    case 'static':
    default:
      scale = 1.03 + eased * 0.04;
      tx = Math.sin(sceneElapsedSec * 0.85) * 6;
      ty = Math.cos(sceneElapsedSec * 0.65) * 4;
      break;
  }

  const framingMult =
    scene.cameraFraming === 'close-up'
      ? 1.22
      : scene.cameraFraming === 'prop-insert'
      ? 1.26
      : scene.cameraFraming === 'over-the-shoulder'
      ? 1.15
      : scene.cameraFraming === 'low-angle'
      ? 1.12
      : scene.cameraFraming === 'two-shot'
      ? 0.99
      : scene.cameraFraming === 'wide'
      ? 0.94
      : 1.0;

  if (scene.cameraFraming === 'low-angle') {
    ty += 22 * scaleFactor;
  } else if (scene.cameraFraming === 'close-up') {
    ty += 12 * scaleFactor;
  } else if (scene.cameraFraming === 'over-the-shoulder') {
    tx -= 24 * scaleFactor;
  } else if (scene.cameraFraming === 'prop-insert') {
    tx -= 26 * scaleFactor;
    ty += 8 * scaleFactor;
  }

  return { scale: scale * framingMult, tx: tx * scaleFactor, ty: ty * scaleFactor };
}

function drawParallaxDepthMotes(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  camTx: number,
  camTy: number,
  mood: SceneMoodId
): void {
  const S = W / 1280;
  const rand = seededRand(5151);
  ctx.save();
  // Distinct far/foreground parallax multiplier so pans & zooms feel genuinely 3D
  const pxOffset = camTx * 0.88;
  const pyOffset = camTy * 0.88;
  const count = mood === 'calm' || mood === 'neutral' ? 30 : 26;
  for (let i = 0; i < count; i++) {
    const isForeground = i % 3 === 0;
    const planeMult = isForeground ? 1.15 : 0.48;
    const bx = rand() * (W + 220 * S) - 110 * S;
    const by = rand() * (H + 140 * S) - 70 * S;
    const r = ((isForeground ? 5 : 2.5) + rand() * (isForeground ? 13 : 8)) * S;
    const speedX = (rand() - 0.5) * (isForeground ? 34 : 16) * S;
    const speedY = (-8 - rand() * (isForeground ? 22 : 12)) * S;
    const wrapW = W + 220 * S;
    const wrapH = H + 140 * S;
    const x = ((bx + timeSec * speedX + pxOffset * planeMult) % wrapW + wrapW) % wrapW - 110 * S;
    const y = ((by + timeSec * speedY + pyOffset * planeMult) % wrapH + wrapH) % wrapH - 70 * S;
    const pulse = 0.72 + 0.28 * Math.sin(timeSec * 2.2 + i * 1.7);
    const alpha = (isForeground ? 0.14 : 0.08 + rand() * 0.12) * pulse;
    const color =
      mood === 'power' || mood === 'embers'
        ? `rgba(253, 224, 71, ${alpha})`
        : mood === 'rain' || mood === 'storm'
        ? `rgba(186, 230, 253, ${alpha})`
        : mood === 'calm'
        ? `rgba(254, 243, 199, ${alpha * 1.05})`
        : `rgba(226, 232, 240, ${alpha * 0.9})`;
    const grad = ctx.createRadialGradient(x, y, 0.5 * S, x, y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: VisualMediaSource,
  W: number,
  H: number,
  scale: number,
  tx: number,
  ty: number,
  flipHorizontal = false,
  alpha = 1
): void {
  const { w: mediaW, h: mediaH } = getMediaDims(img);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(W / 2 + tx, H / 2 + ty);
  const safeScale = Math.max(1.0, scale);
  ctx.scale(flipHorizontal ? -safeScale : safeScale, safeScale);
  // Guarantee background always covers the full frame even during pull-out, pans, and impact shakes
  const baseRatio = Math.max(W / mediaW, H / mediaH) * 1.18;
  const minRatioX = (W + Math.abs(tx) * 2 + 24) / (mediaW * safeScale);
  const minRatioY = (H + Math.abs(ty) * 2 + 24) / (mediaH * safeScale);
  const ratio = Math.max(baseRatio, minRatioX, minRatioY);
  const drawW = mediaW * ratio;
  const drawH = mediaH * ratio;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function drawAtmosphericBackdrop(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  mood: SceneMoodId
): void {
  // Cinematic dark gradient safety canvas if an external image is still loading
  const grad = ctx.createRadialGradient(W * 0.5, H * 0.42, 40, W * 0.5, H * 0.5, W * 0.78);
  if (mood === 'power' || mood === 'embers') {
    grad.addColorStop(0, '#3a2210');
    grad.addColorStop(0.55, '#191116');
    grad.addColorStop(1, '#08070c');
  } else if (mood === 'storm' || mood === 'rain') {
    grad.addColorStop(0, '#1e2c42');
    grad.addColorStop(0.6, '#101521');
    grad.addColorStop(1, '#07090e');
  } else {
    grad.addColorStop(0, '#24223b');
    grad.addColorStop(0.6, '#11121c');
    grad.addColorStop(1, '#07080d');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
}

function drawRainOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  isStorm: boolean
): void {
  const S = W / 1280;
  const rand = seededRand(4207);
  const count = isStorm ? 150 : 95;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const bx = rand() * (W + 320 * S) - 160 * S;
    const by = rand() * H;
    const speed = ((isStorm ? 1020 : 760) + rand() * 440) * S;
    const len = (34 + rand() * 52) * S;
    const y = ((by + timeSec * speed) % (H + 140 * S)) - 70 * S;
    const wrapX = W + 320 * S;
    const x = ((bx - timeSec * (isStorm ? 260 : 170) * S + wrapX) % wrapX) - 160 * S;
    const alpha = (isStorm ? 0.45 : 0.3) * (0.4 + rand() * 0.6);

    ctx.strokeStyle = i % 5 === 0 ? 'rgba(224, 242, 254, 0.9)' : 'rgba(186, 214, 250, 0.72)';
    ctx.globalAlpha = alpha;
    ctx.lineWidth = (1.2 + rand() * 1.4) * S;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.28, y + len);
    ctx.stroke();
  }

  if (isStorm) {
    const cycle = (timeSec * 0.38) % 1;
    if (cycle > 0.92 && cycle < 0.96) {
      const f = Math.sin(((cycle - 0.92) / 0.04) * Math.PI) * 0.32;
      ctx.globalAlpha = f;
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(0, 0, W, H);
    }
  }
  ctx.restore();
}

function drawEmbersOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  isPower: boolean
): void {
  const S = W / 1280;
  const rand = seededRand(8813);
  const count = isPower ? 68 : 44;
  ctx.save();
  for (let i = 0; i < count; i++) {
    const bx = rand() * W;
    const by = rand() * H;
    const speed = (38 + rand() * 95) * S;
    const r = (1.8 + rand() * (isPower ? 4.2 : 3.2)) * S;
    const drift = rand() * Math.PI * 2;
    const x = (bx + Math.sin(timeSec * 1.8 + drift) * 42 * S + W) % W;
    const y = ((by - timeSec * speed) % H + H) % H;
    const flicker = 0.45 + 0.55 * Math.sin(timeSec * 5.2 + drift);
    ctx.globalAlpha = flicker * 0.88;

    const glow = ctx.createRadialGradient(x, y, 0.5 * S, x, y, r * 3.4);
    if (isPower) {
      glow.addColorStop(0, '#fef9c3');
      glow.addColorStop(0.4, 'rgba(250, 204, 21, 0.72)');
      glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
    } else {
      glow.addColorStop(0, '#ffedd5');
      glow.addColorStop(0.4, 'rgba(249, 115, 22, 0.7)');
      glow.addColorStop(1, 'rgba(234, 88, 12, 0)');
    }
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  if (isPower) {
    const pulse = 0.14 + Math.sin(timeSec * 4.5) * 0.06;
    const rim = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.25, W * 0.5, H * 0.5, W * 0.68);
    rim.addColorStop(0, 'rgba(250, 204, 21, 0)');
    rim.addColorStop(1, `rgba(245, 158, 11, ${pulse})`);
    ctx.globalAlpha = 1;
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function drawVignetteAndGrain(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  paperInkFinish = true
): void {
  // Subtle dark edge vignette (kept cleaner on cel ink mode so flat colors pop)
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.48, W * 0.24, W * 0.5, H * 0.5, W * 0.74);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(0.7, paperInkFinish ? 'rgba(4, 6, 12, 0.18)' : 'rgba(4, 6, 12, 0.28)');
  vig.addColorStop(1, paperInkFinish ? 'rgba(2, 3, 8, 0.54)' : 'rgba(2, 3, 8, 0.72)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  if (paperInkFinish) {
    // Subtle paper grain texture uniting backgrounds, uploads & hero cutouts
    ctx.save();
    const grain = getGrainCanvas();
    const gx = Math.floor((timeSec * 24) % 32) - 16;
    const gy = Math.floor((timeSec * 19) % 32) - 16;
    const pattern = ctx.createPattern(grain, 'repeat');
    if (pattern) {
      ctx.globalAlpha = 0.58;
      ctx.translate(gx, gy);
      ctx.fillStyle = pattern;
      ctx.fillRect(-40, -40, W + 80, H + 80);
    }
    ctx.restore();
  }
}

function getActiveCaptionWords(
  narration: string,
  progress: number
): { words: string[]; activeWordIndex: number; chunkProgress: number } {
  const allWords = narration.trim().split(/\s+/).filter(Boolean);
  if (allWords.length === 0) {
    return { words: [], activeWordIndex: -1, chunkProgress: 0 };
  }
  const chunkSize = 8;
  const totalChunks = Math.ceil(allWords.length / chunkSize);
  const clamped = Math.max(0, Math.min(0.9999, progress));
  const scaled = clamped * totalChunks;
  const chunkIndex = Math.floor(scaled);
  const chunkProgress = scaled - chunkIndex;
  const slice = allWords.slice(chunkIndex * chunkSize, (chunkIndex + 1) * chunkSize);
  const activeWordIndex = Math.min(slice.length - 1, Math.floor(chunkProgress * slice.length));
  return { words: slice, activeWordIndex, chunkProgress };
}

const POWER_KEYWORDS = new Set([
  'god', 'godlike', 'power', 'lightning', 'thunder', 'blood', 'never', 'dead',
  'secret', 'sky', 'fire', 'fear', 'stop', 'awake', 'awakens', 'truth', 'die',
  'world', 'silence', 'shadow', 'shadows', 'eyes', 'broken', 'shatters', 'scream',
  'storm', 'kill', 'alone', 'forever', 'mercy', 'law', 'ordinary', 'human', 'humans',
]);

function drawMoodColorGrade(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  mood: SceneMoodId
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  if (mood === 'rain' || mood === 'storm') {
    ctx.fillStyle = 'rgba(28, 78, 128, 0.28)';
  } else if (mood === 'power') {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
  } else if (mood === 'embers') {
    ctx.fillStyle = 'rgba(220, 68, 30, 0.24)';
  } else if (mood === 'calm') {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
  } else {
    ctx.fillStyle = 'rgba(30, 27, 75, 0.18)';
  }
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function drawAnimeSpeedLines(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  isGodMode: boolean,
  isCrimson: boolean
): void {
  const S = W / 1280;
  ctx.save();
  const cx = W / 2;
  const cy = H / 2;
  const frameStep = Math.floor(timeSec * 16);
  const rand = seededRand(9001 + frameStep * 31);
  const count = isGodMode ? 54 : 38;

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.08;
    const innerR = ((isGodMode ? 245 : 295) + rand() * 145) * S;
    const outerR = Math.max(W, H) * 0.85;
    const spread = 0.008 + rand() * 0.022;

    const alpha = (isGodMode ? 0.42 : 0.28) * (0.4 + rand() * 0.6);
    ctx.fillStyle = isGodMode
      ? `rgba(254, 240, 138, ${alpha})`
      : isCrimson
      ? `rgba(248, 113, 113, ${alpha})`
      : `rgba(255, 255, 255, ${alpha})`;

    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
    ctx.lineTo(
      cx + Math.cos(angle - spread) * outerR,
      cy + Math.sin(angle - spread) * outerR
    );
    ctx.lineTo(
      cx + Math.cos(angle + spread) * outerR,
      cy + Math.sin(angle + spread) * outerR
    );
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawLetterboxBars(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  barHeight: number
): void {
  if (barHeight <= 0.5) return;
  ctx.save();
  ctx.fillStyle = '#030407';
  ctx.fillRect(0, 0, W, barHeight);
  ctx.fillRect(0, H - barHeight, W, barHeight);
  ctx.restore();
}

function drawChapterTitleCard(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  sceneElapsedSec: number,
  W: number,
  H: number,
  isOpeningHook: boolean
): void {
  const S = W / 1280;
  const dur = isOpeningHook ? 2.8 : 1.9;
  if (sceneElapsedSec > dur) return;
  const fadeIn = Math.min(1, sceneElapsedSec / 0.32);
  const fadeOut = sceneElapsedSec > dur - 0.5 ? Math.max(0, (dur - sceneElapsedSec) / 0.5) : 1;
  const alpha = fadeIn * fadeOut;
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  const yBase = isOpeningHook ? H * 0.36 : 96 * S;
  const slideOffset = (1 - easeInOutSine(fadeIn)) * 22 * S;

  if (isOpeningHook) {
    const grad = ctx.createRadialGradient(W / 2, yBase + 16 * S, 20 * S, W / 2, yBase + 16 * S, 500 * S);
    grad.addColorStop(0, 'rgba(0,0,0,0.68)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Bold IFNation-style tilted "WHAT IF..." cold-open badge
    ctx.save();
    ctx.translate(W / 2, yBase - 46 * S + slideOffset);
    ctx.rotate(-0.04);
    const badgeW = 148 * S;
    const badgeH = 34 * S;
    ctx.fillStyle = '#090b10';
    ctx.fillRect(-badgeW / 2 + 4 * S, -badgeH / 2 + 4 * S, badgeW, badgeH);
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 3 * S;
    ctx.fillRect(-badgeW / 2, -badgeH / 2, badgeW, badgeH);
    ctx.strokeRect(-badgeW / 2, -badgeH / 2, badgeW, badgeH);
    ctx.font = `900 ${Math.round(16 * S)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = '#090b10';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WHAT IF...', 0, 1 * S);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(50 * S)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.lineWidth = 11 * S;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.92)';
    const title = scene.chapterTitle.toUpperCase();
    ctx.strokeText(title, W / 2, yBase + 16 * S + slideOffset, W * 0.86);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(title, W / 2, yBase + 16 * S + slideOffset, W * 0.86);

    const lineW = 160 * S * easeInOutSine(fadeIn);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(W / 2 - lineW / 2, yBase + 54 * S + slideOffset, lineW, 4 * S);
  } else {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const x = 58 * S - slideOffset;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.beginPath();
    ctx.roundRect(x - 12 * S, yBase - 26 * S, 360 * S, 52 * S, 8 * S);
    ctx.fill();
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(x - 12 * S, yBase - 26 * S, 5 * S, 52 * S);

    ctx.font = `800 ${Math.round(12 * S)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = '#FACC15';
    ctx.fillText(`CHAPTER ${String(scene.chapterNumber).padStart(2, '0')}`, x + 6 * S, yBase - 9 * S);
    ctx.font = `800 ${Math.round(20 * S)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(scene.chapterTitle, x + 6 * S, yBase + 12 * S, 324 * S);
  }
  ctx.restore();
}

function drawMangaSplitPanelCutIn(
  ctx: CanvasRenderingContext2D,
  spriteImg: VisualMediaSource,
  sceneElapsedSec: number,
  W: number,
  H: number,
  isCrimson: boolean
): void {
  if (sceneElapsedSec < 0.06 || sceneElapsedSec > 0.56) return;
  const S = W / 1280;
  const localT = (sceneElapsedSec - 0.06) / 0.5;
  const slideIn = localT < 0.22 ? easeInOutSine(localT / 0.22) : 1;
  const slideOut = localT > 0.74 ? Math.max(0, 1 - (localT - 0.74) / 0.26) : 1;
  const alpha = slideIn * slideOut;
  if (alpha <= 0.02) return;

  const bandY = H * 0.24;
  const bandH = 112 * S;
  const skew = 48 * S;
  const dims = getMediaDims(spriteImg);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate((1 - slideIn) * -140 * S + (1 - slideOut) * 140 * S, 0);

  ctx.beginPath();
  ctx.moveTo(-20 * S, bandY + skew * 0.35);
  ctx.lineTo(W + 20 * S, bandY - skew * 0.35);
  ctx.lineTo(W + 20 * S, bandY + bandH - skew * 0.35);
  ctx.lineTo(-20 * S, bandY + bandH + skew * 0.35);
  ctx.closePath();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = isCrimson ? '#450a0a' : '#1e1b4b';
  ctx.fillRect(-20 * S, bandY - skew, W + 40 * S, bandH + skew * 2);

  // Zoomed dramatic close-up face/eye crop of the hero inside the manga slash strip
  const cropW = dims.w * 0.55;
  const cropH = dims.h * 0.22;
  const cropX = dims.w * 0.225;
  const cropY = dims.h * 0.08;
  ctx.filter = 'contrast(1.35) saturate(1.15)';
  ctx.drawImage(
    spriteImg,
    cropX,
    cropY,
    cropW,
    cropH,
    W * 0.14,
    bandY - 12 * S,
    W * 0.72,
    bandH + 24 * S
  );
  ctx.restore();

  // Sharp comic panel border lines
  ctx.strokeStyle = '#050608';
  ctx.lineWidth = 10 * S;
  ctx.stroke();
  ctx.strokeStyle = isCrimson ? '#F43F5E' : '#FACC15';
  ctx.lineWidth = 3 * S;
  ctx.stroke();
  ctx.restore();
}

function drawOutroEndCard(
  ctx: CanvasRenderingContext2D,
  sceneProgress: number,
  sceneDurationSec: number,
  W: number,
  H: number
): void {
  const S = W / 1280;
  const remaining = (1 - sceneProgress) * sceneDurationSec;
  if (remaining > 2.6) return;
  const alpha = Math.min(1, (2.6 - remaining) / 0.85);
  ctx.save();
  ctx.globalAlpha = alpha * 0.86;
  ctx.fillStyle = '#040509';
  ctx.fillRect(0, 0, W, H);

  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(16 * S)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#FACC15';
  ctx.fillText('NEXT "WHAT IF" EPISODE SOON', W / 2, H / 2 - 52 * S);

  ctx.font = `900 ${Math.round(46 * S)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('TO BE CONTINUED...', W / 2, H / 2 - 4 * S);

  const lineW = 180 * S * alpha;
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(W / 2 - lineW / 2, H / 2 + 32 * S, lineW, 4 * S);

  // Crisp outlined "LIKE & SUBSCRIBE" CTA badge
  const ctaW = 246 * S;
  const ctaH = 42 * S;
  ctx.fillStyle = '#F43F5E';
  ctx.strokeStyle = '#090b10';
  ctx.lineWidth = 3 * S;
  ctx.beginPath();
  ctx.roundRect(W / 2 - ctaW / 2, H / 2 + 54 * S, ctaW, ctaH, 10 * S);
  ctx.fill();
  ctx.stroke();

  ctx.font = `900 ${Math.round(15 * S)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('LIKE  •  SUBSCRIBE  •  PART 2', W / 2, H / 2 + 75 * S);
  ctx.restore();
}

function drawAtmosphericLightShafts(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  elapsedSec: number,
  camTx: number,
  mood: SceneMoodId
): void {
  const S = W / 1280;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const shift = camTx * 0.28 + Math.sin(elapsedSec * 0.45) * 18 * S;
  const tint =
    mood === 'power' || mood === 'embers'
      ? 'rgba(253, 224, 71, 0.08)'
      : mood === 'rain' || mood === 'storm'
      ? 'rgba(125, 211, 252, 0.075)'
      : mood === 'calm'
      ? 'rgba(254, 243, 199, 0.08)'
      : 'rgba(165, 180, 252, 0.065)';

  for (let i = 0; i < 3; i++) {
    const baseX = W * (0.14 + i * 0.34) + shift * (0.8 + i * 0.15);
    const beamW = (130 + i * 38) * S;
    const grad = ctx.createLinearGradient(baseX, 0, baseX - 180 * S, H);
    grad.addColorStop(0, tint);
    grad.addColorStop(0.6, 'rgba(255,255,255,0.015)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(baseX, 0);
    ctx.lineTo(baseX + beamW, 0);
    ctx.lineTo(baseX + beamW - 220 * S, H);
    ctx.lineTo(baseX - 220 * S, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawHeroEnergyArcs(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  bottomY: number,
  drawH: number,
  elapsedSec: number,
  S: number,
  isCrimson: boolean
): void {
  const frameStep = Math.floor(elapsedSec * 14);
  const rand = seededRand(7331 + frameStep * 17);
  ctx.save();
  const baseColor = isCrimson ? 'rgba(248, 113, 113, 0.85)' : 'rgba(253, 224, 71, 0.9)';
  const glowColor = isCrimson ? 'rgba(220, 38, 38, 0.55)' : 'rgba(245, 158, 11, 0.55)';
  ctx.strokeStyle = baseColor;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 14 * S;
  ctx.lineCap = 'round';

  for (let b = 0; b < 4; b++) {
    const side = b % 2 === 0 ? -1 : 1;
    const startX = centerX + side * (55 + rand() * 75) * S;
    const startY = bottomY - drawH * (0.15 + rand() * 0.65);
    ctx.lineWidth = (1.6 + rand() * 1.8) * S;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    let cx = startX;
    let cy = startY;
    for (let seg = 0; seg < 4; seg++) {
      cx += (rand() - 0.5) * 44 * S + side * 10 * S;
      cy -= (18 + rand() * 26) * S;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawMangaCalloutBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  sceneElapsedSec: number,
  W: number,
  H: number,
  isPlaying: boolean,
  heroX = 0
): void {
  const clean = text.trim();
  if (!clean) return;
  const S = W / 1280;
  // Crisp spring overshoot pop-in for viral "What If" impact feel
  let pop = 1;
  if (isPlaying && sceneElapsedSec < 0.28) {
    const t = sceneElapsedSec / 0.28;
    const c1 = 1.70158;
    const c3 = c1 + 1;
    pop = 0.68 + 0.32 * (1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2));
  }
  const upper = clean.toUpperCase();
  const isBurst = /[!?]|ALERT|WAIT|BETRAY|NO ESCAPE|AWAKEN|IMPACT|STOP|RUN|SECRET/.test(upper);

  ctx.save();
  // Shift badge away from the hero's face side
  const cx = heroX > 0 ? W * 0.21 : W * 0.79;
  const cy = H * 0.24;
  ctx.translate(cx, cy);
  ctx.rotate(heroX > 0 ? 0.055 : -0.065);
  ctx.scale(pop, pop);

  ctx.font = `900 ${Math.round(24 * S)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const textW = ctx.measureText(upper).width;
  const boxW = Math.min(370 * S, textW + (isBurst ? 66 : 44) * S);
  const boxH = (isBurst ? 66 : 54) * S;

  if (isBurst) {
    const spikes = 16;
    const rxOuter = boxW * 0.6;
    const ryOuter = boxH * 0.88;
    const rxInner = boxW * 0.45;
    const ryInner = boxH * 0.64;

    const traceBurst = (ox: number, oy: number) => {
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const angle = (i / (spikes * 2)) * Math.PI * 2;
        const outer = i % 2 === 0;
        const jitter = outer ? (i % 4 === 0 ? 1.07 : 0.94) : 1.0;
        const rx = (outer ? rxOuter : rxInner) * jitter;
        const ry = (outer ? ryOuter : ryInner) * jitter;
        const px = Math.cos(angle) * rx + ox;
        const py = Math.sin(angle) * ry + oy;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };

    // Bold comic ink offset shadow
    ctx.fillStyle = '#090b10';
    traceBurst(6 * S, 6 * S);
    ctx.fill();

    // Main vibrant manga burst fill
    ctx.fillStyle = /ALERT|BETRAY|NO ESCAPE|STOP/.test(upper) ? '#F43F5E' : '#FACC15';
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 4.5 * S;
    ctx.lineJoin = 'round';
    traceBurst(0, 0);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = /ALERT|BETRAY|NO ESCAPE|STOP/.test(upper) ? '#FFFFFF' : '#090b10';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(upper, 0, 1 * S, boxW - 24 * S);
  } else {
    // Hard comic drop-shadow
    ctx.fillStyle = '#090b10';
    ctx.beginPath();
    ctx.roundRect(-boxW / 2 + 5 * S, -boxH / 2 + 5 * S, boxW, boxH, 10 * S);
    ctx.fill();

    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 4.5 * S;
    ctx.beginPath();
    ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 10 * S);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#090b10';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(upper, 0, 1 * S, boxW - 24 * S);
  }
  ctx.restore();
}

function drawHighlightedSubtitlePill(
  ctx: CanvasRenderingContext2D,
  narration: string,
  progress: number,
  W: number,
  H: number,
  style: SubtitleStyleId,
  isPlaying: boolean
): void {
  const S = W / 1280;
  const { words, activeWordIndex, chunkProgress } = getActiveCaptionWords(narration, progress);
  if (words.length === 0) return;

  ctx.save();
  const fontSize = Math.round((style === 'minimal' ? 28 : 34) * S);
  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const maxWidth = W - 220 * S;
  const lines: Array<Array<{ word: string; globalIdx: number; w: number; isKeyword: boolean }>> = [];
  let currentLine: Array<{ word: string; globalIdx: number; w: number; isKeyword: boolean }> = [];
  let currentW = 0;
  const spaceW = ctx.measureText(' ').width;

  words.forEach((word, idx) => {
    const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
    const isKeyword = POWER_KEYWORDS.has(clean);
    const w = ctx.measureText(word).width;
    if (currentW + (currentLine.length > 0 ? spaceW : 0) + w > maxWidth && currentLine.length > 0) {
      lines.push(currentLine);
      currentLine = [{ word, globalIdx: idx, w, isKeyword }];
      currentW = w;
    } else {
      currentLine.push({ word, globalIdx: idx, w, isKeyword });
      currentW += (currentLine.length > 1 ? spaceW : 0) + w;
    }
  });
  if (currentLine.length > 0) lines.push(currentLine);

  const lineHeight = fontSize + 14 * S;
  const totalTextH = lines.length * lineHeight;
  const maxLineW = Math.max(
    ...lines.map(
      (line) =>
        line.reduce((acc, item) => acc + item.w, 0) + Math.max(0, line.length - 1) * spaceW
    )
  );

  const pop = isPlaying && chunkProgress < 0.08 ? 0.94 + (chunkProgress / 0.08) * 0.06 : 1;
  const centerY = H - 72 * S;
  ctx.translate(W / 2, centerY);
  ctx.scale(pop, pop);
  ctx.translate(-W / 2, -centerY);

  const padX = 28 * S;
  const padY = 16 * S;
  const pillW = Math.min(W - 100 * S, maxLineW + padX * 2);
  const pillH = totalTextH + padY * 2 - 6 * S;
  const pillX = (W - pillW) / 2;
  const pillY = centerY - pillH / 2;

  if (style === 'comic') {
    ctx.fillStyle = 'rgba(255, 253, 245, 0.95)';
    ctx.strokeStyle = '#0f1016';
    ctx.lineWidth = 4 * S;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 16 * S);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 18 * S);
    ctx.fill();
  }

  const startY = centerY - totalTextH / 2 + lineHeight / 2;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7 * S;

  lines.forEach((line, lineIdx) => {
    const lineW =
      line.reduce((acc, item) => acc + item.w, 0) + Math.max(0, line.length - 1) * spaceW;
    let x = W / 2 - lineW / 2;
    const y = startY + lineIdx * lineHeight;

    line.forEach((item) => {
      const isActive = isPlaying && item.globalIdx === activeWordIndex;
      const highlightColor =
        isActive && item.isKeyword
          ? '#FDE047'
          : isActive
          ? '#FACC15'
          : item.isKeyword
          ? '#FCD34D'
          : '#FFFFFF';

      ctx.save();
      if (isActive) {
        const cx = x + item.w / 2;
        const wordScale = item.isKeyword ? 1.14 : 1.07;
        ctx.translate(cx, y);
        if (item.isKeyword) {
          ctx.rotate(item.globalIdx % 2 === 0 ? -0.035 : 0.035);
          ctx.shadowColor = 'rgba(250, 204, 21, 0.75)';
          ctx.shadowBlur = 14 * S;
        }
        ctx.scale(wordScale, wordScale);
        ctx.translate(-cx, -y);
      }

      if (style === 'comic') {
        ctx.fillStyle = isActive ? '#d97706' : item.isKeyword ? '#b91c1c' : '#111218';
        ctx.fillText(item.word, x, y);
      } else {
        ctx.strokeStyle = '#050608';
        ctx.strokeText(item.word, x, y);
        ctx.fillStyle = highlightColor;
        ctx.fillText(item.word, x, y);
      }
      ctx.restore();
      x += item.w + spaceW;
    });
  });

  ctx.restore();
}

export function drawStageFrame(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  bgImg: VisualMediaSource | null,
  spriteClosedImg: VisualMediaSource | null,
  _spriteOpenImg: HTMLImageElement | null,
  progress: number, // 0..1 within scene
  elapsedSec: number,
  options: {
    showSubtitles: boolean;
    subtitleStyle: SubtitleStyleId;
    showSafeGuides?: boolean;
    isPlaying: boolean;
    prevBgImg?: VisualMediaSource | null;
    prevScene?: TimelineScene | null;
    sceneElapsedSec?: number;
    avatarConfig?: AvatarConfig;
    mouthOpenOverride?: boolean;
    audioAmplitude?: number;
    cinematicBars?: boolean;
    autoChapterCards?: boolean;
    autoSpeedLines?: boolean;
    autoOutroCard?: boolean;
    paperGrainInkContrast?: boolean;
    colorGrade?: ColorGradeId;
    vectorCast?: VectorCastMember[];
    propImg?: HTMLImageElement | null;
    isFirstScene?: boolean;
    isLastScene?: boolean;
    stageWidth?: number;
    stageHeight?: number;
  }
): void {
  const W = options.stageWidth ?? STAGE_WIDTH;
  const H = options.stageHeight ?? STAGE_HEIGHT;
  const S = W / 1280;
  const sceneElapsed = options.sceneElapsedSec ?? progress * Math.max(1, scene.durationSec);
  const mood: SceneMoodId =
    scene.mood ??
    (scene.expression === 'god-mode'
      ? 'power'
      : scene.backgroundPreset === 'stormy-sky'
      ? 'storm'
      : 'dramatic');
  const isDramaticCut =
    scene.transitionType === 'flash-white' ||
    scene.transitionType === 'flash-red' ||
    scene.cameraMotion === 'shake' ||
    scene.cameraMotion === 'crash-zoom';
  const isGodMode =
    mood === 'power' || scene.expression === 'god-mode' || Boolean(scene.powerAura);

  const isVectorPuppetScene =
    scene.renderMode === 'vector-puppet' ||
    (Array.isArray(scene.vectorPlacements) && scene.vectorPlacements.length > 0);
  const resolvedBgImg: VisualMediaSource | null =
    isMediaReady(bgImg)
      ? bgImg
      : isVectorPuppetScene && scene.vectorRoomSvg
      ? getOrLoadInlineSvgImage(scene.vectorRoomSvg)
      : bgImg;

  ctx.clearRect(0, 0, W, H);
  drawAtmosphericBackdrop(ctx, W, H, mood);

  const cam = getCameraTransform(scene, progress, sceneElapsed, options.isPlaying, S);
  const transitionDur = scene.transitionType === 'panel-wipe' || scene.transitionType === 'zoom-through' ? 0.38 : 0.35;
  const prevMedia = options.prevBgImg;
  const hasPrev =
    options.isPlaying &&
    sceneElapsed < transitionDur &&
    isMediaReady(prevMedia);
  const tRatio = Math.min(1, Math.max(0, sceneElapsed / transitionDur));
  const tEased = easeInOutSine(tRatio);

  const usePaperInk = options.paperGrainInkContrast !== false;
  const inImpactFrame =
    options.isPlaying && options.autoSpeedLines !== false && sceneElapsed < 0.11 && isDramaticCut;
  const activeGradeFilter = getColorGradeFilter(options.colorGrade);

  // Subtle audio-reactive zoom kick on loud vocal peaks (CapCut Pro beat pulse feel)
  const vocalKick =
    options.isPlaying && typeof options.audioAmplitude === 'number' && options.audioAmplitude > 0.18
      ? (options.audioAmplitude - 0.18) * 0.028
      : 0;
  const pulsedCamScale = cam.scale + vocalKick;

  if (inImpactFrame) {
    ctx.save();
    ctx.filter =
      scene.transitionType === 'flash-red' || scene.expression === 'angry'
        ? 'grayscale(1) contrast(2.3) brightness(0.95)'
        : 'grayscale(1) invert(0.9) contrast(2.2)';
  } else if (usePaperInk || options.colorGrade) {
    ctx.save();
    ctx.filter = activeGradeFilter;
  }

  const bgTx = cam.tx * 0.42;
  const bgTy = cam.ty * 0.42;

  // Far atmospheric haze band moving slower (0.16x) for layered parallax depth
  ctx.save();
  const farHazeX = W * 0.5 + cam.tx * 0.16;
  const farHazeY = H * 0.28 + cam.ty * 0.16;
  const farHaze = ctx.createRadialGradient(farHazeX, farHazeY, 20 * S, farHazeX, farHazeY, W * 0.65);
  farHaze.addColorStop(
    0,
    mood === 'power' || mood === 'embers'
      ? 'rgba(250, 204, 21, 0.14)'
      : mood === 'rain' || mood === 'storm'
      ? 'rgba(56, 189, 248, 0.12)'
      : 'rgba(129, 140, 248, 0.11)'
  );
  farHaze.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = farHaze;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  if (hasPrev && prevMedia && scene.transitionType === 'panel-wipe') {
    drawCoverImage(ctx, prevMedia, W, H, 1.08, -tEased * 48 * S, 0, false, 1);
    if (isMediaReady(resolvedBgImg)) {
      const cutX = W * (1 - tEased) + 120 * S * (1 - tEased);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cutX, 0);
      ctx.lineTo(W + 200 * S, 0);
      ctx.lineTo(W + 200 * S, H);
      ctx.lineTo(cutX - 160 * S, H);
      ctx.closePath();
      ctx.clip();
      drawCoverImage(ctx, resolvedBgImg, W, H, pulsedCamScale, bgTx + (1 - tEased) * 60 * S, bgTy, scene.flipHorizontal, 1);
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = '#07080d';
      ctx.lineWidth = 14 * S;
      ctx.beginPath();
      ctx.moveTo(cutX, -10 * S);
      ctx.lineTo(cutX - 160 * S, H + 10 * S);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3 * S;
      ctx.stroke();
      ctx.restore();
    }
  } else if (hasPrev && prevMedia && scene.transitionType === 'zoom-through') {
    if (isMediaReady(resolvedBgImg)) {
      drawCoverImage(ctx, resolvedBgImg, W, H, pulsedCamScale, bgTx, bgTy, scene.flipHorizontal, 1);
    }
    drawCoverImage(ctx, prevMedia, W, H, 1.08 + tEased * 0.48, 0, 0, false, 1 - tEased);
  } else {
    if (hasPrev && prevMedia && (!scene.transitionType || scene.transitionType === 'crossfade')) {
      const fadeOut = 1 - tRatio;
      drawCoverImage(ctx, prevMedia, W, H, 1.08, 0, 0, false, fadeOut);
    }
    if (isMediaReady(resolvedBgImg)) {
      const alpha =
        hasPrev && (!scene.transitionType || scene.transitionType === 'crossfade')
          ? tRatio
          : 1;
      drawCoverImage(ctx, resolvedBgImg, W, H, pulsedCamScale, bgTx, bgTy, scene.flipHorizontal, alpha);
    }
  }

  if (inImpactFrame) {
    ctx.restore();
    if (scene.transitionType === 'flash-red' || scene.expression === 'angry') {
      ctx.save();
      ctx.fillStyle = 'rgba(220, 38, 38, 0.35)';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  } else if (usePaperInk || options.colorGrade) {
    ctx.restore();
  }

  drawMoodColorGrade(ctx, W, H, mood);
  drawAtmosphericLightShafts(ctx, W, H, elapsedSec, cam.tx, mood);
  drawParallaxDepthMotes(ctx, W, H, elapsedSec, cam.tx, cam.ty, mood);

  // Track live hero X so callout stamps always shift away from the character's face
  let activeHeroX = scene.characterX || 0;

  if (isVectorPuppetScene) {
    const castList =
      options.vectorCast && options.vectorCast.length > 0
        ? options.vectorCast
        : createDefaultVectorCast('Kai', options.avatarConfig);
    const placements =
      scene.vectorPlacements && scene.vectorPlacements.length > 0
        ? scene.vectorPlacements
        : [
            {
              castId: castList[0].id,
              pose: 'standing' as const,
              xPercent: scene.characterX || 0,
              scale: scene.characterScale || 1,
              flip: Boolean(scene.flipHorizontal),
              talking: true,
              expression: scene.expression,
            },
          ];

    activeHeroX = placements[0]?.xPercent ?? activeHeroX;
    const propImg = options.propImg ?? getOrLoadInlineSvgImage(scene.vectorPropSvg);
    const isRearProp = scene.vectorPropId === 'exam-table' || scene.vectorPropId === 'brick-castle';
    const propAnchorXPercent = placements.length > 1 ? 26 : placements[0]?.xPercent && placements[0].xPercent > 10 ? -24 : 26;
    const activeSpeaker = placements.find((p) => p.talking) ?? placements[0];
    const framing = scene.cameraFraming || 'medium';

    // Apply cinematic camera framing per beat (7-angle coverage + DoF dimming on close-up / prop-insert)
    const framedPlacements = placements.map((p, idx) => {
      const baseScale = p.scale ?? 1;
      if (framing === 'close-up') {
        if (idx === 0) {
          return {
            ...p,
            xPercent: placements.length > 1 ? -4 : p.xPercent,
            yOffsetPercent: (p.yOffsetPercent ?? 0) + 18,
            scale: Math.min(1.55, baseScale * 1.42),
          };
        }
        return {
          ...p,
          xPercent: p.xPercent >= 0 ? 34 : -34,
          yOffsetPercent: (p.yOffsetPercent ?? 0) + 14,
          scale: baseScale * 1.24,
        };
      }
      if (framing === 'two-shot') {
        return {
          ...p,
          xPercent: idx === 0 ? -17 : 17,
          yOffsetPercent: (p.yOffsetPercent ?? 0) + 2,
          scale: Math.min(1.18, baseScale * 1.04),
          flip: idx > 0,
        };
      }
      if (framing === 'prop-insert') {
        return {
          ...p,
          xPercent: idx === 0 ? -22 : 34,
          yOffsetPercent: (p.yOffsetPercent ?? 0) + 6,
          scale: Math.max(0.8, baseScale * 0.92),
          lookAt: 'prop' as const,
        };
      }
      if (framing === 'over-the-shoulder') {
        if (idx === 0) {
          return {
            ...p,
            xPercent: 10,
            yOffsetPercent: (p.yOffsetPercent ?? 0) + 7,
            scale: Math.min(1.38, baseScale * 1.18),
            flip: true,
            lookAt: 'left' as const,
          };
        }
        return {
          ...p,
          xPercent: -31,
          yOffsetPercent: (p.yOffsetPercent ?? 0) + 28,
          scale: Math.min(1.85, baseScale * 1.62),
          flip: false,
          lookAt: 'right' as const,
        };
      }
      if (framing === 'wide') {
        return {
          ...p,
          yOffsetPercent: (p.yOffsetPercent ?? 0) - 2,
          scale: Math.max(0.74, baseScale * 0.84),
        };
      }
      return p;
    });

    if (framing === 'close-up' || framing === 'prop-insert') {
      ctx.save();
      ctx.fillStyle = framing === 'prop-insert' ? 'rgba(9, 12, 18, 0.24)' : 'rgba(8, 10, 16, 0.22)';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    if (isRearProp && scene.vectorPropId) {
      drawVectorPropOverlay(
        ctx,
        scene.vectorPropId,
        W,
        H,
        sceneElapsed,
        options.isPlaying,
        framedPlacements[0]?.xPercent ?? 0,
        propImg
      );
    }

    // Draw speaking subject behind foreground OTS shoulder if over-the-shoulder with 2+ characters
    const drawOrder =
      framing === 'over-the-shoulder' && framedPlacements.length >= 2
        ? framedPlacements.map((pl, idx) => ({ pl, idx }))
        : framedPlacements.map((pl, idx) => ({ pl, idx }));

    for (const { pl, idx } of drawOrder) {
      const member = castList.find((c) => c.id === pl.castId) ?? castList[idx % castList.length];
      const isOtsForeground = framing === 'over-the-shoulder' && framedPlacements.length >= 2 && idx > 0;
      const isTalkingNow = pl.talking !== undefined ? Boolean(pl.talking) : idx === 0 && Boolean(scene.lipSync);
      if (isOtsForeground) {
        ctx.save();
        ctx.globalAlpha = 0.88;
      }
      drawGeometricVectorPuppet(ctx, pl, member, W, H, sceneElapsed, options.isPlaying, {
        audioAmplitude: isTalkingNow ? options.audioAmplitude : 0,
        lipSync: isTalkingNow,
        speakerXPercent: activeSpeaker?.xPercent,
        propAnchorXPercent,
      });
      if (isOtsForeground) {
        ctx.restore();
      }
    }

    // Single-character over-the-shoulder beat: add subtle dark foreground shoulder silhouette on opposite lower corner
    if (framing === 'over-the-shoulder' && framedPlacements.length === 1) {
      ctx.save();
      ctx.fillStyle = 'rgba(13, 16, 24, 0.86)';
      ctx.strokeStyle = '#07080c';
      ctx.lineWidth = 6 * S;
      ctx.beginPath();
      ctx.arc(W * 0.12, H * 1.06, 235 * S, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W * 0.14, H * 0.72, 92 * S, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (!isRearProp && scene.vectorPropId && scene.vectorPropId !== 'none') {
      drawVectorPropOverlay(
        ctx,
        scene.vectorPropId,
        W,
        H,
        sceneElapsed,
        options.isPlaying,
        framedPlacements[0]?.xPercent ?? 0,
        propImg
      );
    }
  } else if (isMediaReady(spriteClosedImg) && scene.spriteUrl && scene.spriteUrl !== scene.backgroundUrl) {
    // Foreground character sprite overlay when distinct from the background image (e.g. Pose Pack or Character Studio sprite)
    const dims = getMediaDims(spriteClosedImg);
    const motionState = computeCharacterMotionState(
      scene.characterMotion,
      sceneElapsed,
      scene.durationSec,
      scene.characterX || 0,
      scene.characterScale || 1,
      scene.flipHorizontal || false
    );
    activeHeroX = motionState.x;
    const framingCharScale =
      scene.cameraFraming === 'close-up'
        ? 1.12
        : scene.cameraFraming === 'wide'
        ? 0.8
        : 0.98;
    // Cap scale so the hero's hair stays inside the safe top margin during close-ups
    const scale = Math.max(0.45, Math.min(1.18, motionState.scale * framingCharScale));
    const maxH = H * 0.86 * scale;
    const drawH = Math.min(H * 0.92, maxH);
    const drawW = (dims.w / Math.max(1, dims.h)) * drawH;
    const centerX = W / 2 + (motionState.x / 100) * W;

    // Procedural breathing + talking bounce + walk cycle bounce
    const breathWave = Math.sin(sceneElapsed * 2.1);
    const breathScaleY = options.isPlaying ? 1 + breathWave * 0.014 : 1;
    const amp =
      typeof options.audioAmplitude === 'number' && options.audioAmplitude > 0.01
        ? options.audioAmplitude
        : scene.lipSync && options.isPlaying
        ? 0.35 + 0.35 * Math.abs(Math.sin(sceneElapsed * 12.5))
        : 0;
    const bounceY = (options.isPlaying ? -Math.abs(Math.sin(sceneElapsed * 14.5)) * (2.5 + amp * 8.5) * S : 0) + motionState.bounceY * S;
    const blinkCycle = sceneElapsed % 3.8;
    const blinkSquint =
      options.isPlaying && scene.expression !== 'shocked' && blinkCycle > 3.64 ? 0.985 : 1;
    // Push lower anchor slightly down if close-up so top of hair retains >= 6% headroom
    const safeTopY = H * 0.06;
    const desiredBottomY = H - 4 * S + bounceY;
    const bottomY = Math.max(safeTopY + drawH, desiredBottomY);

    ctx.save();
    if (usePaperInk && !inImpactFrame) {
      ctx.filter = 'contrast(1.08) saturate(0.95)';
    }
    if (isGodMode) {
      ctx.shadowColor = 'rgba(250, 204, 21, 0.72)';
      ctx.shadowBlur = 32 * S;
    } else {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 18 * S;
    }
    ctx.translate(centerX, bottomY - drawH / 2);
    ctx.rotate(motionState.tiltRad);
    ctx.scale(motionState.isFlipped ? -1 : 1, breathScaleY * blinkSquint);
    ctx.drawImage(spriteClosedImg, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    if (
      options.isPlaying &&
      (isGodMode || scene.expression === 'angry' || scene.expression === 'shocked')
    ) {
      drawHeroEnergyArcs(
        ctx,
        centerX,
        bottomY,
        drawH,
        elapsedSec,
        S,
        scene.expression === 'angry' || scene.transitionType === 'flash-red'
      );
    }
  }

  if (
    options.isPlaying &&
    options.autoSpeedLines !== false &&
    isDramaticCut &&
    isMediaReady(spriteClosedImg) &&
    scene.spriteUrl &&
    scene.spriteUrl !== scene.backgroundUrl &&
    !isVectorPuppetScene
  ) {
    drawMangaSplitPanelCutIn(
      ctx,
      spriteClosedImg,
      sceneElapsed,
      W,
      H,
      scene.transitionType === 'flash-red' || scene.expression === 'angry'
    );
  }

  if (scene.propOrCallout?.trim()) {
    drawMangaCalloutBadge(ctx, scene.propOrCallout, sceneElapsed, W, H, options.isPlaying, activeHeroX);
  }

  if (
    options.autoSpeedLines !== false &&
    (isGodMode ||
      scene.expression === 'shocked' ||
      scene.expression === 'angry' ||
      scene.cameraMotion === 'shake' ||
      scene.cameraMotion === 'crash-zoom' ||
      scene.characterMotion === 'dash-run')
  ) {
    drawAnimeSpeedLines(
      ctx,
      W,
      H,
      elapsedSec,
      isGodMode,
      scene.expression === 'angry' || scene.transitionType === 'flash-red'
    );
  }

  if (mood === 'rain' || mood === 'storm') {
    drawRainOverlay(ctx, W, H, elapsedSec, mood === 'storm');
  }
  if (mood === 'embers' || isGodMode) {
    drawEmbersOverlay(ctx, W, H, elapsedSec, isGodMode);
  }

  if (options.isPlaying && sceneElapsed < 0.16 && isDramaticCut) {
    const splitAlpha = (1 - sceneElapsed / 0.16) * 0.22;
    ctx.save();
    ctx.strokeStyle = `rgba(56, 189, 248, ${splitAlpha})`;
    ctx.lineWidth = 14 * S;
    ctx.strokeRect(4 * S, 4 * S, W - 8 * S, H - 8 * S);
    ctx.strokeStyle = `rgba(239, 68, 68, ${splitAlpha})`;
    ctx.lineWidth = 8 * S;
    ctx.strokeRect(10 * S, 10 * S, W - 20 * S, H - 20 * S);
    ctx.restore();
  }

  drawVignetteAndGrain(ctx, W, H, elapsedSec, usePaperInk);

  // Crisp 2-frame (~0.065s) white/crimson impact flash on dramatic twists
  if (options.isPlaying && sceneElapsed < 0.065 && isDramaticCut) {
    ctx.save();
    ctx.fillStyle =
      scene.transitionType === 'flash-red' || scene.expression === 'angry'
        ? 'rgba(244, 63, 94, 0.42)'
        : 'rgba(255, 255, 255, 0.58)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else if (options.isPlaying && sceneElapsed < 0.34 && isDramaticCut) {
    const decay = Math.pow(1 - sceneElapsed / 0.34, 2);
    ctx.save();
    ctx.fillStyle =
      scene.transitionType === 'flash-red' || scene.expression === 'angry'
        ? `rgba(220, 38, 38, ${decay * 0.36})`
        : `rgba(255, 255, 255, ${decay * 0.38})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // Letterbox bars are strictly opt-in so Timeline preview fills edge-to-edge cleanly
  if (options.cinematicBars === true) {
    const barH = (isGodMode || scene.cameraMotion === 'shake' || scene.cameraMotion === 'crash-zoom' ? 38 : 26) * S;
    drawLetterboxBars(ctx, W, H, barH);
  }

  if (
    options.autoChapterCards !== false &&
    options.isPlaying &&
    (options.isFirstScene || scene.chapterNumber === 1 || isDramaticCut)
  ) {
    drawChapterTitleCard(
      ctx,
      scene,
      sceneElapsed,
      W,
      H,
      Boolean(options.isFirstScene || scene.chapterNumber === 1)
    );
  }

  if (options.showSubtitles && scene.narration.trim()) {
    drawHighlightedSubtitlePill(
      ctx,
      scene.narration,
      progress,
      W,
      H,
      options.subtitleStyle,
      options.isPlaying
    );
  }

  if (options.autoOutroCard !== false && options.isLastScene && options.isPlaying) {
    drawOutroEndCard(ctx, progress, Math.max(1, scene.durationSec), W, H);
  }

  // Subtle IFNation-style hairline scene progress bar along the bottom edge during playback
  if (options.isPlaying && options.autoChapterCards !== false) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(0, H - 3 * S, W, 3 * S);
    ctx.fillStyle = isGodMode ? '#FACC15' : '#6366F1';
    ctx.fillRect(0, H - 3 * S, Math.max(0, Math.min(1, progress)) * W, 3 * S);
    ctx.restore();
  }

  if (options.showSafeGuides) {
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 2 * S;
    ctx.setLineDash([8 * S, 6 * S]);
    ctx.strokeRect(W * 0.05, H * 0.05, W * 0.9, H * 0.9);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.strokeRect(W * 0.1, H * 0.1, W * 0.8, H * 0.8);
    ctx.setLineDash([]);
    ctx.restore();
  }
}

export function loadImageElement(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return preloadImageWithCors(src, 22000);
}

export function loadVideoElement(src?: string): Promise<HTMLVideoElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(ok ? vid : null);
    };
    const timer = window.setTimeout(() => finish(false), 18000);
    vid.onloadeddata = () => finish(true);
    vid.onerror = () => finish(false);
    vid.src = src;
  });
}

export type ExportResolutionPreset = '720p' | '1080p' | '4k' | 'shorts-9x16';

export interface RenderVideoOptions {
  project: StoryProject;
  mimeType: string;
  includeSubtitles: boolean;
  includeAmbientPad: boolean;
  sfxVolume?: number;
  enableBgm?: boolean;
  bgmVolume?: number;
  resolutionPreset?: ExportResolutionPreset;
  avatarConfig?: AvatarConfig;
  sceneRange?: { startIdx: number; endIdx: number };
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
    sfxVolume = 0.55,
    enableBgm = true,
    bgmVolume = 0.34,
    resolutionPreset = '720p',
    sceneRange,
    onProgress,
    signal,
  } = opts;
  const scenes = sceneRange
    ? project.scenes.slice(
        Math.max(0, sceneRange.startIdx),
        Math.min(project.scenes.length, sceneRange.endIdx + 1)
      )
    : project.scenes;
  if (scenes.length === 0) {
    throw new Error('Add at least one scene to the timeline before exporting.');
  }

  // Deduplicate unique media URLs so 45-80 scene long timelines preload instantaneously
  const uniqueUrls = Array.from(
    new Set(scenes.map((s) => s.backgroundUrl).filter(Boolean))
  );
  const bgMap = new Map<string, HTMLImageElement | null>();
  for (let i = 0; i < uniqueUrls.length; i++) {
    if (signal?.aborted) throw new Error('Export cancelled.');
    onProgress({
      percent: Math.round((i / Math.max(1, uniqueUrls.length)) * 18),
      sceneLabel: `Preloading 4K anime keyframe ${i + 1}/${uniqueUrls.length}...`,
      elapsedSec: 0,
      totalSec: 1,
    });
    bgMap.set(uniqueUrls[i], await preloadImageWithCors(uniqueUrls[i], 22000));
  }

  const uniqueSpriteUrls = Array.from(
    new Set(
      scenes
        .map((s) => s.spriteUrl)
        .filter((u): u is string => Boolean(u) && !uniqueUrls.includes(u))
    )
  );
  for (const sUrl of uniqueSpriteUrls) {
    if (signal?.aborted) throw new Error('Export cancelled.');
    bgMap.set(sUrl, await preloadImageWithCors(sUrl, 22000));
  }

  const videoMap = new Map<string, HTMLVideoElement | null>();
  const uniqueVideos = Array.from(
    new Set(scenes.map((s) => s.videoUrl).filter((v): v is string => Boolean(v)))
  );
  for (const vUrl of uniqueVideos) {
    if (signal?.aborted) throw new Error('Export cancelled.');
    videoMap.set(vUrl, await loadVideoElement(vUrl));
  }

  const propSvgMap = new Map<string, HTMLImageElement | null>();
  for (const s of scenes) {
    if (s.vectorPropSvg && !propSvgMap.has(s.vectorPropSvg)) {
      propSvgMap.set(s.vectorPropSvg, await preloadImageWithCors(svgMarkupToDataUrl(s.vectorPropSvg), 6000));
    }
    if (s.vectorRoomSvg && !bgMap.has(s.backgroundUrl)) {
      bgMap.set(s.backgroundUrl, await preloadImageWithCors(svgMarkupToDataUrl(s.vectorRoomSvg), 6000));
    }
  }

  const preloaded = scenes.map((scene) => ({
    scene,
    bg: bgMap.get(scene.backgroundUrl) ?? null,
    sprite:
      scene.spriteUrl && scene.spriteUrl !== scene.backgroundUrl
        ? bgMap.get(scene.spriteUrl) ?? null
        : null,
    propImg: scene.vectorPropSvg ? propSvgMap.get(scene.vectorPropSvg) ?? null : null,
    vid: scene.videoUrl ? videoMap.get(scene.videoUrl) ?? null : null,
  }));

  const isShorts = resolutionPreset === 'shorts-9x16';
  const outW =
    resolutionPreset === '4k'
      ? 3840
      : resolutionPreset === '1080p'
      ? 1920
      : resolutionPreset === 'shorts-9x16'
      ? 1080
      : 1280;
  const outH =
    resolutionPreset === '4k'
      ? 2160
      : resolutionPreset === '1080p'
      ? 1080
      : resolutionPreset === 'shorts-9x16'
      ? 1920
      : 720;

  const stageW = isShorts ? STAGE_WIDTH : outW;
  const stageH = isShorts ? STAGE_HEIGHT : outH;

  const stageCanvas = document.createElement('canvas');
  stageCanvas.width = stageW;
  stageCanvas.height = stageH;
  const stageCtx = stageCanvas.getContext('2d');
  if (!stageCtx) throw new Error('Unable to initialize 60fps stage canvas.');

  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = outW;
  outputCanvas.height = outH;
  const outCtx = outputCanvas.getContext('2d');
  if (!outCtx) throw new Error('Unable to initialize export output canvas.');

  const totalDuration = scenes.reduce((acc, s) => acc + Math.max(1, s.durationSec), 0);
  const canvasStream = outputCanvas.captureStream(60);

  let audioCtx: AudioContext | null = null;
  let voiceAnalyser: AnalyserNode | null = null;
  let voiceAmpBuf: Uint8Array<ArrayBuffer> | null = null;
  let hasVoiceTracks = false;
  try {
    audioCtx = new AudioContext();
    const dest = audioCtx.createMediaStreamDestination();
    const voiceBus = audioCtx.createGain();
    voiceBus.gain.value = 1.0;
    voiceAnalyser = audioCtx.createAnalyser();
    voiceAnalyser.fftSize = 256;
    voiceAmpBuf = new Uint8Array(new ArrayBuffer(voiceAnalyser.frequencyBinCount));
    voiceBus.connect(voiceAnalyser);
    voiceAnalyser.connect(dest);

    let offsetSec = 0;
    for (const s of scenes) {
      if (s.audioUrl) {
        try {
          const resp = await fetch(s.audioUrl);
          const arr = await resp.arrayBuffer();
          const buf = await audioCtx.decodeAudioData(arr);
          const srcNode = audioCtx.createBufferSource();
          srcNode.buffer = buf;
          srcNode.connect(voiceBus);
          srcNode.start(audioCtx.currentTime + offsetSec + 0.05);
          hasVoiceTracks = true;
        } catch {
          // Skip undecodable audio track safely
        }
      }
      offsetSec += Math.max(1, s.durationSec);
    }

    if (includeAmbientPad && (sfxVolume > 0.005 || (enableBgm && bgmVolume > 0.005))) {
      scheduleSfxForTimeline(audioCtx, dest, scenes, sfxVolume, totalDuration, {
        enableBgm,
        bgmVolume,
        bgmMood: project.bgmMood ?? 'dark-piano',
      });
    }

    const audioTrack = dest.stream.getAudioTracks()[0];
    if (audioTrack) canvasStream.addTrack(audioTrack);
  } catch {
    // Fallback cleanly if AudioContext is blocked
  }

  const recorderMime = MediaRecorder.isTypeSupported(mimeType) ? mimeType : 'video/webm';
  const videoBitrate =
    resolutionPreset === '4k'
      ? 24_000_000
      : resolutionPreset === '1080p'
      ? 12_000_000
      : resolutionPreset === 'shorts-9x16'
      ? 8_500_000
      : 6_500_000;
  const recorder = new MediaRecorder(canvasStream, {
    mimeType: recorderMime,
    videoBitsPerSecond: videoBitrate,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const cleanupVideos = () => {
    videoMap.forEach((v) => {
      if (v) v.pause();
    });
  };

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      cleanupVideos();
      if (audioCtx) audioCtx.close().catch(() => {});
      resolve(new Blob(chunks, { type: recorderMime }));
    };
    recorder.onerror = () => {
      cleanupVideos();
      if (audioCtx) audioCtx.close().catch(() => {});
      reject(new Error('Browser video recording failed.'));
    };
  });

  recorder.start(150);

  const startWall = performance.now();
  let lastActiveVideo: HTMLVideoElement | null = null;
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
          sceneLabel: 'Finalizing 4K/HD video file...',
          elapsedSec: totalDuration,
          totalSec: totalDuration,
        });
        recorder.stop();
        resolve();
        return;
      }

      let cursor = 0;
      let activeIdx = 0;
      let sceneElapsed = 0;
      let sceneProgress = 0;
      for (let i = 0; i < preloaded.length; i++) {
        const dur = Math.max(1, preloaded[i].scene.durationSec);
        if (elapsed <= cursor + dur || i === preloaded.length - 1) {
          activeIdx = i;
          sceneElapsed = elapsed - cursor;
          sceneProgress = Math.min(1, Math.max(0, sceneElapsed / dur));
          break;
        }
        cursor += dur;
      }

      const activeItem = preloaded[activeIdx];
      const prevItem = activeIdx > 0 ? preloaded[activeIdx - 1] : null;
      if (activeItem.vid && activeItem.vid !== lastActiveVideo) {
        if (lastActiveVideo) lastActiveVideo.pause();
        activeItem.vid.currentTime = 0;
        void activeItem.vid.play().catch(() => {});
        lastActiveVideo = activeItem.vid;
      } else if (!activeItem.vid && lastActiveVideo) {
        lastActiveVideo.pause();
        lastActiveVideo = null;
      }

      const activeVisual: VisualMediaSource | null =
        isMediaReady(activeItem.vid) ? activeItem.vid : activeItem.bg;
      const prevVisual: VisualMediaSource | null =
        prevItem && isMediaReady(prevItem.vid) ? prevItem.vid : prevItem?.bg ?? null;

      let audioAmplitude = 0;
      if (voiceAnalyser && voiceAmpBuf) {
        voiceAnalyser.getByteTimeDomainData(voiceAmpBuf);
        let sum = 0;
        for (let k = 0; k < voiceAmpBuf.length; k++) {
          const d = (voiceAmpBuf[k] - 128) / 128;
          sum += d * d;
        }
        audioAmplitude = Math.min(1, Math.sqrt(sum / voiceAmpBuf.length) * 3.6);
      }

      if (isShorts) {
        drawStageFrame(
          stageCtx,
          activeItem.scene,
          activeVisual,
          activeItem.sprite,
          null,
          sceneProgress,
          elapsed,
          {
          showSubtitles: false,
          subtitleStyle: project.subtitleStyle,
          showSafeGuides: false,
          isPlaying: true,
          prevBgImg: prevVisual,
          prevScene: prevItem?.scene ?? null,
          sceneElapsedSec: sceneElapsed,
          audioAmplitude,
          cinematicBars: false,
          autoChapterCards: project.autoChapterCards !== false,
          autoSpeedLines: project.autoSpeedLines !== false,
          autoOutroCard: project.autoOutroCard !== false,
          paperGrainInkContrast: project.paperGrainInkContrast !== false,
          colorGrade: project.colorGrade,
          vectorCast: project.vectorCast,
          propImg: activeItem.propImg,
          isFirstScene: activeIdx === 0,
          isLastScene: activeIdx === preloaded.length - 1,
          stageWidth: STAGE_WIDTH,
          stageHeight: STAGE_HEIGHT,
        });

        outCtx.save();
        outCtx.fillStyle = '#05060a';
        outCtx.fillRect(0, 0, outW, outH);
        const fillScale = outH / STAGE_HEIGHT;
        const fillW = STAGE_WIDTH * fillScale;
        outCtx.save();
        outCtx.filter = 'blur(26px) brightness(0.45)';
        outCtx.drawImage(stageCanvas, (outW - fillW) / 2, 0, fillW, outH);
        outCtx.restore();

        const viewW = outW;
        const viewH = Math.round((outW / STAGE_WIDTH) * STAGE_HEIGHT);
        const viewY = Math.round((outH - viewH) * 0.42);
        outCtx.drawImage(stageCanvas, 0, viewY, viewW, viewH);

        const topBlend = outCtx.createLinearGradient(0, viewY - 36, 0, viewY + 40);
        topBlend.addColorStop(0, 'rgba(5, 6, 10, 0.9)');
        topBlend.addColorStop(1, 'rgba(5, 6, 10, 0)');
        outCtx.fillStyle = topBlend;
        outCtx.fillRect(0, viewY - 36, outW, 76);

        const botBlend = outCtx.createLinearGradient(0, viewY + viewH - 40, 0, viewY + viewH + 36);
        botBlend.addColorStop(0, 'rgba(5, 6, 10, 0)');
        botBlend.addColorStop(1, 'rgba(5, 6, 10, 0.92)');
        outCtx.fillStyle = botBlend;
        outCtx.fillRect(0, viewY + viewH - 40, outW, 76);

        if (includeSubtitles && activeItem.scene.narration.trim()) {
          drawHighlightedSubtitlePill(
            outCtx,
            activeItem.scene.narration,
            sceneProgress,
            outW,
            outH - 360,
            project.subtitleStyle,
            true
          );
        }
        outCtx.restore();
      } else {
        drawStageFrame(
          outCtx,
          activeItem.scene,
          activeVisual,
          activeItem.sprite,
          null,
          sceneProgress,
          elapsed,
          {
          showSubtitles: includeSubtitles,
          subtitleStyle: project.subtitleStyle,
          showSafeGuides: false,
          isPlaying: true,
          prevBgImg: prevVisual,
          prevScene: prevItem?.scene ?? null,
          sceneElapsedSec: sceneElapsed,
          audioAmplitude,
          cinematicBars: project.cinematicBars === true,
          autoChapterCards: project.autoChapterCards !== false,
          autoSpeedLines: project.autoSpeedLines !== false,
          autoOutroCard: project.autoOutroCard !== false,
          paperGrainInkContrast: project.paperGrainInkContrast !== false,
          colorGrade: project.colorGrade,
          vectorCast: project.vectorCast,
          propImg: activeItem.propImg,
          isFirstScene: activeIdx === 0,
          isLastScene: activeIdx === preloaded.length - 1,
          stageWidth: outW,
          stageHeight: outH,
        });
      }

      const pct = 18 + Math.round((elapsed / totalDuration) * 81);
      onProgress({
        percent: Math.min(99, pct),
        sceneLabel: `Rendering Scene ${activeItem.scene.chapterNumber}/${scenes.length}: ${activeItem.scene.chapterTitle}`,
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
