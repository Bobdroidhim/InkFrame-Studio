import { AssetResolutionTier, AvatarConfig, ExpressionId, SceneMoodId } from '../types/studio';

/**
 * Locked Dark Anime / Webtoon style suffix injected into every scene & character prompt.
 */
export const ANIME_STYLE_SUFFIX =
  ', 2D dark anime webtoon illustration, crisp ink lineart, dramatic rim lighting, expressive anime eyes, moody shadows, detailed background, manhwa key visual, masterpiece, no 3D render, no watermark';

const HAIR_COLOR_NAMES: Record<string, string> = {
  '#1f2430': 'ink-black',
  '#4a3225': 'dark espresso-brown',
  '#7a5c47': 'ash-brown',
  '#8b95a5': 'silver-white',
  '#e2c26e': 'pale blonde',
  '#992b2b': 'crimson-red',
  '#1e3a5f': 'midnight-navy',
};

const EYE_COLOR_NAMES: Record<string, string> = {
  '#2563eb': 'glowing cobalt-blue',
  '#262930': 'sharp obsidian-dark',
  '#d97706': 'glowing golden-amber',
  '#15803d': 'emerald-green',
  '#b91c1c': 'crimson-red',
  '#6d28d9': 'violet',
  '#0f766e': 'icy teal',
};

const OUTFIT_COLOR_NAMES: Record<string, string> = {
  '#364152': 'dark slate',
  '#24262b': 'matte charcoal',
  '#2c4c3b': 'deep forest-green',
  '#6b2737': 'dark burgundy',
  '#243b55': 'midnight navy',
  '#8c4128': 'burnt rust',
  '#8a857e': 'weathered stone',
};

const ACCENT_COLOR_NAMES: Record<string, string> = {
  '#f59e0b': 'amber-gold',
  '#b91c1c': 'crimson',
  '#e8e4da': 'ivory',
  '#38bdf8': 'ice-blue',
  '#65a30d': 'olive',
  '#eab308': 'bright gold',
};

const HAIR_STYLE_DESC: Record<AvatarConfig['hairStyle'], string> = {
  shaggy: 'messy layered shaggy hair',
  spiky: 'dynamic spiky anime hair',
  curtains: 'swept curtain bangs',
  swept: 'long windswept side-swept hair',
  ponytail: 'high flowing ponytail',
  twinbangs: 'long hair with sharp face-framing twin bangs',
};

const OUTFIT_STYLE_DESC: Record<AvatarConfig['outfitStyle'], string> = {
  hoodie: 'high-collar zip hoodie',
  coat: 'long dramatic trench coat over black turtleneck',
  blazer: 'dark tailored school blazer with loose tie',
  jacket: 'fitted dark street jacket',
  turtleneck: 'sleek minimalist black turtleneck',
};

const ACCESSORY_DESC: Record<AvatarConfig['accessory'], (colorName: string) => string> = {
  scarf: (c) => `flowing ${c} scarf`,
  headphones: (c) => `${c} over-ear headphones around neck`,
  glasses: () => `sleek dark-framed glasses`,
  bandage: () => `small white bandage on cheek`,
  none: () => '',
};

function colorName(hex: string, map: Record<string, string>, fallback: string): string {
  return map[hex.toLowerCase()] ?? fallback;
}

/**
 * Generates a strict Character Anchor sentence injected into the start of every scene prompt
 * so the protagonist stays visually consistent across the entire anime story.
 */
export function buildCharacterAnchor(cfg: AvatarConfig, name?: string): string {
  const hairCol = colorName(cfg.hairColor, HAIR_COLOR_NAMES, 'silver-white');
  const hairDesc = HAIR_STYLE_DESC[cfg.hairStyle] ?? 'messy layered hair';
  const eyeCol = colorName(cfg.eyeColor, EYE_COLOR_NAMES, 'golden-amber');
  const outfitCol = colorName(cfg.outfitPrimary, OUTFIT_COLOR_NAMES, 'dark slate');
  const outfitDesc = OUTFIT_STYLE_DESC[cfg.outfitStyle] ?? 'high-collar hoodie';
  const accentCol = colorName(cfg.accessoryColor || cfg.outfitAccent, ACCENT_COLOR_NAMES, 'crimson');
  const accDesc = ACCESSORY_DESC[cfg.accessory]?.(accentCol) ?? '';

  const who = name?.trim() ? `young protagonist ${name.trim()}` : 'young anime protagonist';
  return [who, `with ${hairCol} ${hairDesc}`, `${eyeCol} eyes`, `${outfitCol} ${outfitDesc}`, accDesc]
    .filter(Boolean)
    .join(', ');
}

const EXPRESSION_CUES: Record<ExpressionId, string> = {
  neutral: 'calm composed expression, quiet intense gaze',
  talking: 'mid-sentence dramatic expression, slightly parted mouth, expressive posture',
  shocked: 'wide shocked eyes with trembling pupils, sudden revelation, dramatic speed lines',
  angry: 'fierce furrowed brows, clenched jaw, intense glare, ominous dark shadow across forehead',
  sad: 'downcast haunted eyes, melancholic quiet sorrow, moody rainlight on face',
  pointing: 'confident smug smirk, arm raised pointing forward decisively',
  'god-mode':
    'overwhelming power awakening, blinding glowing golden eyes, crackling golden lightning aura enveloping body, wind blowing hair upward, godlike presence',
};

const BG_PROMPT_DESC: Record<string, string> = {
  'night-rooftop': 'school rooftop at night overlooking glowing neon city skyline, crescent moon, dramatic clouds',
  'highschool-hallway': 'empty dramatic high school hallway with lockers, golden late-afternoon window beams, floating dust',
  'suburban-street': 'moody suburban street at dusk with utility poles, power lines, glowing house windows, purple-amber sky',
  'stormy-sky': 'epic dark stormy sky, jagged white lightning bolts shattering thick clouds above silhouetted city',
  'celestial-realm': 'ethereal celestial realm, golden concentric halo rings, floating ancient stone monoliths, indigo and gold clouds',
  'abandoned-classroom': 'abandoned classroom at sunset, long dramatic desk shadows, chalkboard, orange dusk light pouring through tall windows',
  'train-station': 'rain-slicked late-night train station platform, glowing fluorescent lights, reflections on wet concrete',
  'cliff-overlook': 'dramatic rocky cliff edge overlooking misty valley and mountain silhouettes at crimson sunset',
  'cosmic-void': 'dramatic obsidian cosmic void pierced by golden geometric lightning shards and speed lines',
  'cyber-alley': 'rain-soaked cyber Tokyo alley at midnight with vertical neon signs, rising vent steam, and glossy puddle reflections',
  'shattered-arena': 'cracked stone battle crater in city ruins with floating debris boulders and glowing magma fissures',
  'orbital-station': 'vast glass space station observation deck overlooking blue glowing Earth horizon in deep space',
  'ancient-shrine': 'mossy stone torii staircase inside a midnight bamboo forest with drifting golden fireflies and mist',
  'penthouse-glass': 'floor-to-ceiling high-rise penthouse lounge overlooking midnight city lights and storm horizon',
  'hospital-corridor': 'dim quiet hospital corridor late at night with flickering overhead fluorescent lamp and deep shadows',
  'throne-cathedral': 'colossal obsidian gothic throne hall with shattered stained glass and violet-gold volumetric god-rays',
  'holo-command': 'subterranean dark AI command chamber with floating amber and cyan holographic monitors above catwalk',
  'bridge-highway': 'midnight coastal suspension bridge vanishing into thick fog under warm amber streetlamps',
};

const MOOD_LIGHTING: Record<SceneMoodId, string> = {
  neutral: 'cinematic twilight atmosphere',
  calm: 'soft moody golden dusk lighting',
  dramatic: 'high-contrast chiaroscuro dramatic shadows and bright rim light',
  rain: 'heavy angled pouring rain, wet glossy reflections, cool blue-slate atmosphere',
  storm: 'violent lightning storm, stark white-blue flashes, whipping rain and wind',
  embers: 'floating glowing orange embers and smoke, intense fiery backlight',
  power: 'explosive golden-amber aura energy sparks, blazing backlight, lens flare',
};

export function buildAnimeScenePrompt(params: {
  characterAnchor: string;
  visualPrompt?: string;
  expression: ExpressionId;
  backgroundPreset: string;
  mood?: SceneMoodId;
  powerAura?: boolean;
}): string {
  const { characterAnchor, visualPrompt, expression, backgroundPreset, mood, powerAura } = params;
  const effectiveExpr = powerAura ? 'god-mode' : expression;
  const exprCue = EXPRESSION_CUES[effectiveExpr] ?? EXPRESSION_CUES.neutral;
  const bgCue = BG_PROMPT_DESC[backgroundPreset] ?? BG_PROMPT_DESC['night-rooftop'];
  const moodCue = mood ? MOOD_LIGHTING[mood] : MOOD_LIGHTING.dramatic;
  const sceneAction = visualPrompt?.trim()
    ? visualPrompt.trim()
    : `${exprCue}, cinematic medium shot set in ${bgCue}`;

  return `${characterAnchor}, ${sceneAction}, ${exprCue}, ${bgCue}, ${moodCue}${ANIME_STYLE_SUFFIX}`;
}

export function buildAnimeCharacterPortraitPrompt(params: {
  characterAnchor: string;
  expression: ExpressionId;
  customPose?: string;
  backgroundMode?: 'chroma' | 'transparent' | 'dark-sky';
}): string {
  const exprCue = EXPRESSION_CUES[params.expression] ?? EXPRESSION_CUES.neutral;
  const pose = params.customPose?.trim() ? `, ${params.customPose.trim()}` : '';
  const bg =
    params.backgroundMode === 'chroma'
      ? ', isolated on solid flat pure chroma green background #00FF00'
      : params.backgroundMode === 'dark-sky'
      ? ', against moody dark indigo night sky with glowing embers'
      : ', dramatic dark webtoon bust portrait background';
  return `${params.characterAnchor}, waist-up close anime character portrait, ${exprCue}${pose}${bg}${ANIME_STYLE_SUFFIX}`;
}

/**
 * Generates a deterministic seed integer from a string (e.g. story title + protagonist)
 * so every Pollinations.ai frame in the story shares consistent style DNA.
 */
export function computeStorySeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash % 899999) + 100000;
}

/**
 * Zero-Quota Unlimited Free Anime Image URL via Pollinations.ai.
 * Requires zero API keys, zero credits, and never hits limit: 0.
 */
export function buildPollinationsUrl(
  fullPrompt: string,
  seed: number,
  options: { width?: number; height?: number; model?: 'flux' | 'turbo' } = {}
): string {
  const width = options.width ?? 1280;
  const height = options.height ?? 720;
  const model = options.model ?? 'flux';
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(
    fullPrompt
  )}?width=${width}&height=${height}&nologo=true&enhance=true&seed=${seed}&model=${model}`;
}

/**
 * Preloads an image with crossOrigin="anonymous" so Canvas export never triggers
 * a tainted-canvas SecurityError. Resolves null on timeout or network failure.
 */
export function preloadImageWithCors(
  url: string,
  timeoutMs = 26000
): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const done = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(result);
    };
    const timer = window.setTimeout(() => done(null), timeoutMs);
    if (!url.startsWith('data:') && !url.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';
    img.onload = () => done(img.naturalWidth > 0 ? img : null);
    img.onerror = () => done(null);
    img.src = url;
  });
}

export function getResolutionDimensions(tier: AssetResolutionTier): {
  genWidth: number;
  genHeight: number;
  exportWidth: number;
  exportHeight: number;
} {
  if (tier === '4k') {
    return { genWidth: 1920, genHeight: 1080, exportWidth: 3840, exportHeight: 2160 };
  }
  if (tier === '1080p') {
    return { genWidth: 1920, genHeight: 1080, exportWidth: 1920, exportHeight: 1080 };
  }
  return { genWidth: 1280, genHeight: 720, exportWidth: 1280, exportHeight: 720 };
}

/**
 * Renders any CORS-safe asset onto a crisp 1080p or 4K UHD (3840x2160) downloadable PNG.
 */
export async function renderUpscaledAssetDataUrl(
  url: string,
  tier: AssetResolutionTier = '4k'
): Promise<string> {
  const { exportWidth, exportHeight } = getResolutionDimensions(tier);
  const img = await preloadImageWithCors(url, 22000);
  if (!img) return url;
  const canvas = document.createElement('canvas');
  canvas.width = exportWidth;
  canvas.height = exportHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return url;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const ratio = Math.max(exportWidth / img.width, exportHeight / img.height);
  const drawW = img.width * ratio;
  const drawH = img.height * ratio;
  ctx.drawImage(img, (exportWidth - drawW) / 2, (exportHeight - drawH) / 2, drawW, drawH);
  return canvas.toDataURL('image/png');
}

/**
 * Loads a Pollinations.ai anime illustration with automatic turbo-model fallback
 * and final starter-artwork safety net so playback never stalls on broken images.
 */
export async function resolvePreloadedAnimeImage(
  fullPrompt: string,
  seed: number,
  fallbackUrl: string,
  options: { width?: number; height?: number } = {}
): Promise<{ url: string; img: HTMLImageElement | null; isFallback: boolean }> {
  const fluxUrl = buildPollinationsUrl(fullPrompt, seed, { ...options, model: 'flux' });
  const fluxImg = await preloadImageWithCors(fluxUrl, 22000);
  if (fluxImg) return { url: fluxUrl, img: fluxImg, isFallback: false };

  // Fast retry with turbo model before falling back to bundled illustrated artwork
  const turboUrl = buildPollinationsUrl(fullPrompt, seed, { ...options, model: 'turbo' });
  const turboImg = await preloadImageWithCors(turboUrl, 16000);
  if (turboImg) return { url: turboUrl, img: turboImg, isFallback: false };

  const fallbackImg = await preloadImageWithCors(fallbackUrl, 6000);
  return { url: fallbackUrl, img: fallbackImg, isFallback: true };
}
