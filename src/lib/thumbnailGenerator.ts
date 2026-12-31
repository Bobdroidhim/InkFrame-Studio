import { StoryProject, TimelineScene } from '../types/studio';
import { preloadImageWithCors } from './animeImageEngine';

export type ThumbnailStyleId = 'gold' | 'crimson' | 'ice';

/**
 * Picks the highest-drama climax frame from the story for a high-CTR YouTube thumbnail.
 */
export function pickBestThumbnailScene(scenes: TimelineScene[]): TimelineScene | null {
  if (scenes.length === 0) return null;
  const score = (s: TimelineScene): number => {
    let pts = 0;
    if (s.expression === 'god-mode' || s.powerAura) pts += 60;
    if (s.mood === 'power') pts += 45;
    if (s.expression === 'shocked' || s.expression === 'angry') pts += 30;
    if (s.mood === 'storm' || s.mood === 'embers') pts += 25;
    if (s.cameraMotion === 'shake' || s.cameraMotion === 'crash-zoom') pts += 20;
    if (s.transitionType === 'flash-white' || s.transitionType === 'flash-red') pts += 12;
    return pts;
  };
  return [...scenes].sort((a, b) => score(b) - score(a))[0];
}

/**
 * Auto-distills a long "What If..." title into a punchy 2-4 word viral thumbnail hook.
 */
export function buildAutoThumbnailHook(title: string): string {
  const cleaned = title
    .replace(/^what\s+if\s+(you\s+were|you\s+had|you\s+could|you|we|the)\s+/i, '')
    .replace(/[?!.,'"]/g, '')
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'THE AWAKENING';
  if (words.length <= 4) return words.join(' ').toUpperCase();
  const pivotIdx = words.findIndex((w) => /^(but|until|when|except)$/i.test(w));
  if (pivotIdx !== -1 && words.length - pivotIdx - 1 >= 2) {
    return words.slice(pivotIdx + 1, pivotIdx + 5).join(' ').toUpperCase();
  }
  return words.slice(0, 4).join(' ').toUpperCase();
}

/**
 * Generates YouTube-ready titles, description, timestamped chapters, and SEO tags.
 */
export function buildYouTubeUploadKit(project: StoryProject): {
  titleIdeas: string[];
  description: string;
  chaptersText: string;
  tags: string;
} {
  const baseTitle = project.title.trim() || 'What If You Were a God, But Raised by Humans?';
  const cleanHook = buildAutoThumbnailHook(baseTitle);

  let cursor = 0;
  const chapters = project.scenes.map((s) => {
    const m = Math.floor(cursor / 60);
    const r = Math.floor(cursor % 60);
    const stamp = `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    cursor += Math.max(1, s.durationSec);
    return `${stamp} ${s.chapterTitle}`;
  });
  const chaptersText = chapters.join('\n');

  const openingLine =
    project.scenes[0]?.narration || `Every moment leads to one choice that changes everything.`;
  const description = [
    `${openingLine}`,
    ``,
    `In this dark animated story, you step into the shoes of ${
      project.protagonistName || 'Kai'
    }—discovering what happens when everything you thought was ordinary shatters in a single night.`,
    ``,
    `CHAPTERS`,
    chaptersText,
    ``,
    `Subscribe for more original animated stories every week.`,
    `#AnimatedStory #DarkAnime #Webtoon #MotionComic #Storytime`,
  ].join('\n');

  const titleIdeas = [
    baseTitle,
    `${baseTitle.replace(/\?+$/, '')} (Animated Story)`,
    `${cleanHook}: Full Animated Film`,
  ];

  const tags = [
    'animated story',
    'what if story',
    'dark anime',
    'motion comic',
    'webtoon animation',
    'storytime animation',
    'manhwa visual',
    '2d animation',
    project.protagonistName?.toLowerCase() || 'anime protagonist',
  ].join(', ');

  return { titleIdeas, description, chaptersText, tags };
}

/**
 * Renders a 1280x720 high-CTR YouTube thumbnail directly from the climax anime frame
 * with dramatic contrast, 2.5D focal burst, rim lighting, and bold stacked hook text.
 */
export async function renderYouTubeThumbnailDataUrl(
  project: StoryProject,
  hookOverride?: string,
  style: ThumbnailStyleId = 'gold'
): Promise<string> {
  const bestScene = pickBestThumbnailScene(project.scenes) ?? project.scenes[0];
  const W = 1280;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize thumbnail canvas.');

  const bgGrad = ctx.createRadialGradient(W * 0.65, H * 0.45, 50, W * 0.5, H * 0.5, W * 0.8);
  bgGrad.addColorStop(0, style === 'crimson' ? '#4a1118' : style === 'ice' ? '#132d4f' : '#4a2f09');
  bgGrad.addColorStop(1, '#06070c');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  if (bestScene?.backgroundUrl) {
    const img = await preloadImageWithCors(bestScene.backgroundUrl, 16000);
    if (img) {
      ctx.save();
      ctx.filter = 'contrast(1.2) saturate(1.24) brightness(0.96)';
      const ratio = Math.max(W / img.width, H / img.height);
      const dw = img.width * ratio * 1.1;
      const dh = img.height * ratio * 1.1;
      ctx.drawImage(img, (W - dw) / 2 + 52, (H - dh) / 2 - 12, dw, dh);
      ctx.restore();
    }
  }

  // Left-side dark cinematic readability scrim
  const scrim = ctx.createLinearGradient(0, 0, W * 0.74, 0);
  scrim.addColorStop(0, 'rgba(4, 5, 10, 0.94)');
  scrim.addColorStop(0.52, 'rgba(4, 5, 10, 0.65)');
  scrim.addColorStop(1, 'rgba(4, 5, 10, 0.04)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);

  // Accent rim burst rays
  const accentHex =
    style === 'crimson' ? '#ef4444' : style === 'ice' ? '#38bdf8' : '#facc15';
  ctx.save();
  const cx = W * 0.73;
  const cy = H * 0.48;
  ctx.strokeStyle =
    style === 'crimson'
      ? 'rgba(252,165,165,0.22)'
      : style === 'ice'
      ? 'rgba(186,230,253,0.22)'
      : 'rgba(254,240,138,0.22)';
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2;
    const inner = 220 + (i % 3) * 45;
    ctx.lineWidth = 1.5 + (i % 4) * 0.9;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
    ctx.lineTo(cx + Math.cos(ang) * 980, cy + Math.sin(ang) * 980);
    ctx.stroke();
  }
  ctx.restore();

  // Outer thumbnail power border
  ctx.save();
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, W - 10, H - 10);
  ctx.restore();

  // Eyebrow badge
  ctx.save();
  ctx.fillStyle = accentHex;
  ctx.fillRect(58, 126, 252, 42);
  ctx.font = '900 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillStyle = '#07080c';
  ctx.textBaseline = 'middle';
  ctx.fillText('ANIMATED STORY', 76, 148);
  ctx.restore();

  // Massive high-CTR stacked title hook
  const hookText = (hookOverride?.trim() || buildAutoThumbnailHook(project.title)).toUpperCase();
  const words = hookText.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  if (words.length <= 2) {
    lines.push(words.join(' '));
  } else if (words.length === 3) {
    lines.push(words.slice(0, 1).join(' '));
    lines.push(words.slice(1).join(' '));
  } else {
    const mid = Math.ceil(words.length / 2);
    lines.push(words.slice(0, mid).join(' '));
    lines.push(words.slice(mid).join(' '));
  }

  ctx.save();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  const fontSize = lines.some((l) => l.length > 12) ? 92 : 114;
  ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;

  let y = 196;
  lines.forEach((line, idx) => {
    ctx.fillStyle = 'rgba(0,0,0,0.88)';
    ctx.fillText(line, 66, y + 10);

    ctx.lineWidth = 18;
    ctx.strokeStyle = '#050609';
    ctx.strokeText(line, 58, y);

    ctx.fillStyle = idx === lines.length - 1 ? accentHex : '#FFFFFF';
    ctx.fillText(line, 58, y);
    y += fontSize + 14;
  });
  ctx.restore();

  // Bottom dramatic accent bar
  ctx.save();
  ctx.fillStyle = accentHex;
  ctx.fillRect(58, H - 118, 128, 10);
  ctx.font = '800 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(`${project.scenes.length} SCENES · 60FPS ANIME FILM`, 58, H - 88);
  ctx.restore();

  try {
    return canvas.toDataURL('image/png');
  } catch {
    return bestScene?.backgroundUrl || '';
  }
}
