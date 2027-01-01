import { AvatarConfig, ExpressionId, StoryProject, TimelineScene } from '../types/studio';
import { preloadImageWithCors } from './animeImageEngine';
import {
  createDefaultVectorCast,
  drawGeometricVectorPuppet,
  drawVectorPropOverlay,
} from './vectorPuppetEngine';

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
  const lower = title.toLowerCase();
  if (/billionaire.*pretend.*broke|rich.*pretend.*poor|secret.*billionaire/.test(lower)) {
    return 'BILLIONAIRE IN DISGUISE';
  }
  if (/god.*raised by humans|god.*human/.test(lower)) {
    return 'GOD AMONG HUMANS';
  }
  if (/never sleep|stopped sleeping/.test(lower)) {
    return 'AWAKE FOREVER';
  }
  if (/read minds|heard.*thoughts/.test(lower)) {
    return 'HEARING EVERY THOUGHT';
  }
  if (/time froze|stopped time|freeze time/.test(lower)) {
    return 'TIME STOPPED';
  }

  const cleaned = title
    .replace(/^what\s+if\s+(you\s+were|you\s+had|you\s+could|you|we|the|everyone)\s+/i, '')
    .replace(/^(a|an|the)\s+/i, '')
    .replace(/[?!.,'"]/g, '')
    .trim();

  const danglingEnd = /^(to|of|the|and|but|for|in|on|at|with|a|an|be|is|was|your|my|their|or|as|so|pretending|trying|being|getting|having|going|acting|living|hiding|thinking|feeling|looking|watching|wearing|holding)$/i;
  const trimDangling = (arr: string[]) => {
    const copy = [...arr];
    while (copy.length > 1 && danglingEnd.test(copy[copy.length - 1])) {
      copy.pop();
    }
    return copy;
  };

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'THE AWAKENING';

  // Prefer a short punchy clause after a dramatic pivot word ("but", "until", "when", "except")
  const pivotIdx = words.findIndex((w) => /^(but|until|when|except|suddenly)$/i.test(w));
  if (pivotIdx !== -1 && words.length - pivotIdx - 1 >= 2) {
    const after = trimDangling(words.slice(pivotIdx + 1, pivotIdx + 6));
    if (after.length >= 2) return after.join(' ').toUpperCase();
  }

  // Otherwise keep a complete phrase up to 5 words without slicing mid-gerund/preposition
  const phrase = trimDangling(words.slice(0, Math.min(5, words.length)));
  if (phrase.length === 1 && words.length >= 2) {
    return words.slice(0, Math.min(3, words.length)).join(' ').toUpperCase();
  }
  return phrase.join(' ').toUpperCase();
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
  style: ThumbnailStyleId = 'gold',
  avatarConfig?: AvatarConfig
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

  // Composite expressive Hero Vector Puppet (+ scene prop) into the right focal zone
  const castList =
    Array.isArray(project.vectorCast) && project.vectorCast.length > 0
      ? project.vectorCast
      : createDefaultVectorCast(project.protagonistName || 'Kai', avatarConfig);
  const heroCast = castList[0];
  const thumbExpr: ExpressionId =
    bestScene?.expression === 'angry' ||
    bestScene?.expression === 'laughing' ||
    bestScene?.expression === 'shocked'
      ? bestScene.expression
      : 'shocked';
  const thumbPose =
    bestScene?.expression === 'laughing'
      ? 'pointing'
      : bestScene?.vectorPlacements?.[0]?.pose &&
        bestScene.vectorPlacements[0].pose !== 'lying-down' &&
        bestScene.vectorPlacements[0].pose !== 'low-angle-feet'
      ? bestScene.vectorPlacements[0].pose
      : 'shocked';

  // Glow halo behind hero puppet for crisp thumbnail pop
  ctx.save();
  const puppetGlow = ctx.createRadialGradient(W * 0.75, H * 0.56, 30, W * 0.75, H * 0.56, 290);
  puppetGlow.addColorStop(
    0,
    style === 'crimson'
      ? 'rgba(239,68,68,0.45)'
      : style === 'ice'
      ? 'rgba(56,189,248,0.45)'
      : 'rgba(250,204,21,0.45)'
  );
  puppetGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = puppetGlow;
  ctx.beginPath();
  ctx.arc(W * 0.75, H * 0.56, 290, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const thumbPropId =
    bestScene?.vectorPropId && bestScene.vectorPropId !== 'none'
      ? bestScene.vectorPropId
      : 'megaphone';
  ctx.save();
  ctx.translate(W * 0.14, H * 0.04);
  drawVectorPropOverlay(ctx, thumbPropId, W, H, 0.35, true, undefined);
  ctx.restore();

  drawGeometricVectorPuppet(
    ctx,
    {
      castId: heroCast.id,
      pose: thumbPose,
      xPercent: 24,
      yOffsetPercent: 18,
      scale: 1.54,
      flip: true,
      talking: true,
      expression: thumbExpr,
      lookAt: 'left',
      armAngleDeg: -18,
      headTiltDeg: -6,
    },
    heroCast,
    W,
    H,
    0.45,
    false,
    { audioAmplitude: 0.75, lipSync: true }
  );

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
  ctx.font = '900 22px "Inter", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#07080c';
  ctx.textBaseline = 'middle';
  ctx.fillText('ANIMATED STORY', 76, 148);
  ctx.restore();

  // Massive high-CTR stacked title hook (adaptive 2-3 line balanced wrap)
  const hookText = (hookOverride?.trim() || buildAutoThumbnailHook(project.title)).toUpperCase();
  const words = hookText.split(/\s+/).filter(Boolean);
  const lines: string[] = [];

  if (words.length <= 2) {
    if (words.length === 2 && words.join(' ').length > 12) {
      lines.push(words[0], words[1]);
    } else {
      lines.push(words.join(' '));
    }
  } else if (words.length === 3) {
    // Keep prepositional/short pairs together cleanly on line 2
    if (words[1].length <= 3 || words[0].length >= 8) {
      lines.push(words[0]);
      lines.push(words.slice(1).join(' '));
    } else {
      lines.push(words.slice(0, 2).join(' '));
      lines.push(words[2]);
    }
  } else if (words.length >= 6 || hookText.length > 26) {
    // Balanced 3-line wrap for longer dramatic headlines
    const targetPerLine = Math.ceil(words.join(' ').length / 3);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (lines.length < 2 && current && candidate.length > targetPerLine + 2) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  } else {
    // Balanced 2-line wrap
    const totalChars = words.reduce((sum, w) => sum + w.length, 0);
    let runningChars = 0;
    let splitIdx = 1;
    for (let i = 0; i < words.length - 1; i++) {
      runningChars += words[i].length;
      if (runningChars >= totalChars / 2) {
        splitIdx = i + 1;
        break;
      }
    }
    lines.push(words.slice(0, splitIdx).join(' '));
    lines.push(words.slice(splitIdx).join(' '));
  }

  ctx.save();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';

  const maxLineWidth = W * 0.58; // 742px safe zone on left half
  const startFont = lines.length >= 3 ? 88 : 108;
  let fontSize = startFont;
  for (let s = startFont; s >= 48; s -= 4) {
    ctx.font = `900 ${s}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const fits = lines.every((l) => ctx.measureText(l).width <= maxLineWidth);
    if (fits) {
      fontSize = s;
      break;
    }
    fontSize = s;
  }
  ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;

  const lineGap = lines.length >= 3 ? 8 : 12;
  let y = lines.length === 1 ? 248 : lines.length === 2 ? 204 : 186;
  lines.forEach((line, idx) => {
    ctx.fillStyle = 'rgba(0,0,0,0.88)';
    ctx.fillText(line, 66, y + 10);

    ctx.lineWidth = Math.max(10, Math.round(fontSize * 0.16));
    ctx.strokeStyle = '#050609';
    ctx.strokeText(line, 58, y);

    ctx.fillStyle = idx === lines.length - 1 ? accentHex : '#FFFFFF';
    ctx.fillText(line, 58, y);
    y += fontSize + lineGap;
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
