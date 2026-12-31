import { AssetResolutionTier, AvatarConfig, ExpressionId, SceneMoodId } from '../types/studio';

export const CLEAN_2D_STYLE_LABEL = 'Clean 2D Ink Cutout';

export const CLEAN_2D_CHAR_WRAPPER =
  'flat 2D cartoon illustration, thick uniform dark ink outlines, solid flat cel colors, minimal 1-step shadow, expressive simple eyes, clean readable silhouette, centered upper-body character sprite, solid flat chroma background #00FF00 for clean cutout, consistent outfit across poses';

export const CLEAN_2D_BG_WRAPPER =
  'flat 2D animated series background art, clean simple architecture, soft muted flat color palette, subtle atmospheric depth, thick-to-thin clean lineart, no text, no signs, no characters, uncluttered space for foreground hero';

export const CLEAN_2D_NEGATIVE_PROMPT =
  '3D render, photorealistic, glossy skin, plastic texture, neon glow, lens flare, heavy fog, muddy gradients, messy double lines, garbled text, watermark, signature, extra fingers, distorted face, overly detailed background';

/**
 * Locked Clean 2D Ink Cutout suffix injected into generated scenes & portraits.
 */
export const ANIME_STYLE_SUFFIX =
  ', flat 2D cartoon illustration, thick uniform dark ink outlines, solid flat cel colors, minimal 1-step shadow, expressive simple eyes, clean readable silhouette';

const SKIN_COLOR_NAMES: Record<string, string> = {
  '#f7dfd0': 'fair porcelain skin',
  '#f2cbb0': 'warm fair skin',
  '#e0ad86': 'warm honey skin',
  '#c78c62': 'golden tan skin',
  '#96613e': 'warm brown skin',
  '#633d28': 'deep rich brown skin',
};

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
  const skinDesc = colorName(cfg.skinColor, SKIN_COLOR_NAMES, 'warm fair skin');
  const hairCol = colorName(cfg.hairColor, HAIR_COLOR_NAMES, 'silver-white');
  const hairDesc = HAIR_STYLE_DESC[cfg.hairStyle] ?? 'messy layered hair';
  const eyeCol = colorName(cfg.eyeColor, EYE_COLOR_NAMES, 'golden-amber');
  const outfitCol = colorName(cfg.outfitPrimary, OUTFIT_COLOR_NAMES, 'dark slate');
  const outfitDesc = OUTFIT_STYLE_DESC[cfg.outfitStyle] ?? 'high-collar hoodie';
  const accentCol = colorName(cfg.accessoryColor || cfg.outfitAccent, ACCENT_COLOR_NAMES, 'crimson');
  const accDesc = ACCESSORY_DESC[cfg.accessory]?.(accentCol) ?? '';

  const who = name?.trim() ? `young 2D animated protagonist ${name.trim()}` : 'young 2D animated protagonist';
  return [
    who,
    skinDesc,
    `${hairCol} ${hairDesc}`,
    `${eyeCol} eyes`,
    `${outfitCol} ${outfitDesc} with ${accentCol} trim`,
    accDesc,
    'consistent color palette and outfit',
  ]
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
  laughing: 'joyful laughing expression, bright squinted eyes, wide cheerful open smile',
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
  neutral: 'clean flat dusk atmosphere',
  calm: 'soft muted golden dusk cel tones',
  dramatic: 'crisp 1-step graphic shadows and clean flat cel contrast',
  rain: 'clean angled 2D rain streaks, cool muted blue-slate cel palette',
  storm: 'stark lightning bolt silhouette, cool charcoal cloud layers',
  embers: 'simple graphic orange embers, warm flat twilight palette',
  power: 'crisp golden vector aura sparks, bold graphic contrast, clean energy arcs',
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
    : `${exprCue}, medium shot set in ${bgCue}`;

  return `${CLEAN_2D_CHAR_WRAPPER}, ${characterAnchor}, ${sceneAction}, ${exprCue}, ${bgCue}, ${moodCue}`;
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
    params.backgroundMode === 'dark-sky'
      ? ', simple flat dark navy night sky background #101526 with crisp distant stars'
      : ', solid flat chroma background #00FF00 for clean cutout, zero ground shadows';
  return `${CLEAN_2D_CHAR_WRAPPER}, ${params.characterAnchor}, ${exprCue}${pose}${bg}`;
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
  options: { width?: number; height?: number; model?: 'flux' | 'turbo'; negativePrompt?: string } = {}
): string {
  const width = options.width ?? 1280;
  const height = options.height ?? 720;
  const model = options.model ?? 'flux';
  const negative = options.negativePrompt ?? CLEAN_2D_NEGATIVE_PROMPT;
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(
    fullPrompt
  )}?width=${width}&height=${height}&nologo=true&enhance=false&seed=${seed}&model=${model}&negative=${encodeURIComponent(negative)}`;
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

// --- Pollinations 46-Second Rate-Limit Safe Queue & Banner Detector ---

export const POLLINATIONS_COOLDOWN_MS = 46_000;

export interface PollinationsQueueStatus {
  busy: boolean;
  waitingSec: number;
  rateLimited: boolean;
  message: string | null;
}

type QueueListener = (status: PollinationsQueueStatus) => void;

const queueListeners = new Set<QueueListener>();
let lastPollinationsCallAt = 0;
let queueChain: Promise<void> = Promise.resolve();
let currentStatus: PollinationsQueueStatus = {
  busy: false,
  waitingSec: 0,
  rateLimited: false,
  message: null,
};

function emitQueueStatus(next: PollinationsQueueStatus) {
  currentStatus = next;
  queueListeners.forEach((cb) => {
    try {
      cb(next);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function subscribePollinationsQueue(cb: QueueListener): () => void {
  queueListeners.add(cb);
  cb(currentStatus);
  return () => {
    queueListeners.delete(cb);
  };
}

export function getPollinationsRemainingCooldownSec(): number {
  if (lastPollinationsCallAt === 0) return 0;
  const remaining = POLLINATIONS_COOLDOWN_MS - (Date.now() - lastPollinationsCallAt);
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

async function waitWithCountdown(
  waitMs: number,
  reasonPrefix: string,
  rateLimited: boolean,
  onStatus?: (status: PollinationsQueueStatus) => void,
  signal?: AbortSignal
): Promise<void> {
  const targetAt = Date.now() + waitMs;
  while (Date.now() < targetAt) {
    if (signal?.aborted) throw new Error('Image generation cancelled');
    const secLeft = Math.max(1, Math.ceil((targetAt - Date.now()) / 1000));
    const status: PollinationsQueueStatus = {
      busy: true,
      waitingSec: secLeft,
      rateLimited,
      message: `${reasonPrefix} ${secLeft}s...`,
    };
    emitQueueStatus(status);
    onStatus?.(status);
    await new Promise((r) => setTimeout(r, Math.min(1000, Math.max(150, targetAt - Date.now()))));
  }
}

/**
 * Inspects returned dimensions, compressed byte-size, and corner pixel uniformity
 * to reject Pollinations' rate-limit graphic banners before they hit the canvas.
 */
function isLikelyPollinationsRateLimitBanner(
  img: HTMLImageElement,
  blobSizeBytes: number,
  expectedWidth: number,
  expectedHeight: number,
  allowSolidBg = false
): boolean {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w < 280 || h < 240) return true;

  const expectedRatio = expectedWidth / Math.max(1, expectedHeight);
  const actualRatio = w / Math.max(1, h);
  if (expectedRatio > 1.4 && Math.abs(actualRatio - 1) < 0.08) {
    return true;
  }

  try {
    const sample = document.createElement('canvas');
    sample.width = 48;
    sample.height = 48;
    const sctx = sample.getContext('2d');
    if (!sctx) return false;
    sctx.drawImage(img, 0, 0, 48, 48);
    const data = sctx.getImageData(0, 0, 48, 48).data;

    // Sample pixel (0,0) as outer banner background reference
    const r0 = data[0];
    const g0 = data[1];
    const b0 = data[2];
    let matchingCorners = 0;
    const totalPixels = 48 * 48;
    for (let i = 0; i < data.length; i += 4) {
      const dr = Math.abs(data[i] - r0);
      const dg = Math.abs(data[i + 1] - g0);
      const db = Math.abs(data[i + 2] - b0);
      if (dr <= 14 && dg <= 14 && db <= 14) {
        matchingCorners++;
      }
    }
    const uniformFraction = matchingCorners / totalPixels;

    // Pure warning banners have >78% flat background color and small PNG/JPEG footprint
    if (!allowSolidBg && uniformFraction >= 0.78 && blobSizeBytes < 95_000) {
      return true;
    }
    // Bright orange/amber/white warning card with heavy uniform margins
    const isOrangeCard = r0 > 195 && g0 > 85 && g0 < 185 && b0 < 95 && uniformFraction > 0.55;
    const isWhiteNotice = r0 > 240 && g0 > 240 && b0 > 240 && uniformFraction > 0.68 && !allowSolidBg;
    if (isOrangeCard || isWhiteNotice) {
      return true;
    }
  } catch {
    // Fallback size heuristic if pixel inspect is disallowed
    if (blobSizeBytes > 0 && blobSizeBytes < 18_000) return true;
  }

  return false;
}

async function fetchPollinationsFrameOnce(
  url: string,
  expectedWidth: number,
  expectedHeight: number,
  allowSolidBg: boolean,
  signal?: AbortSignal
): Promise<{ ok: boolean; rateLimited: boolean; url: string; img: HTMLImageElement | null }> {
  lastPollinationsCallAt = Date.now();
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 25000);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });

    const res = await fetch(url, {
      mode: 'cors',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);

    if (res.status === 429 || res.status === 503) {
      return { ok: false, rateLimited: true, url: '', img: null };
    }
    if (!res.ok) {
      return { ok: false, rateLimited: false, url: '', img: null };
    }
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype && !ctype.startsWith('image/')) {
      return { ok: false, rateLimited: true, url: '', img: null };
    }

    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const img = await preloadImageWithCors(objectUrl, 12000);
    if (!img) {
      URL.revokeObjectURL(objectUrl);
      return { ok: false, rateLimited: false, url: '', img: null };
    }

    if (isLikelyPollinationsRateLimitBanner(img, blob.size, expectedWidth, expectedHeight, allowSolidBg)) {
      URL.revokeObjectURL(objectUrl);
      return { ok: false, rateLimited: true, url: '', img: null };
    }

    return { ok: true, rateLimited: false, url: objectUrl, img };
  } catch (err) {
    if (signal?.aborted) throw err;
    // Fallback to direct Image preload if fetch CORS preflight is quirky
    const directImg = await preloadImageWithCors(url, 24000);
    if (!directImg) {
      return { ok: false, rateLimited: false, url: '', img: null };
    }
    if (isLikelyPollinationsRateLimitBanner(directImg, 60_000, expectedWidth, expectedHeight, allowSolidBg)) {
      return { ok: false, rateLimited: true, url: '', img: null };
    }
    return { ok: true, rateLimited: false, url, img: directImg };
  }
}

/**
 * Free-tier image resolver: resolves clean 2D ink anime illustration via Pollinations.ai 46s safe queue
 * and fallback starter art so the canvas stays clean and watermark-free.
 */
export async function resolveFreeImageWithFallback(
  fullPrompt: string,
  seed: number,
  fallbackUrl: string,
  options: {
    width?: number;
    height?: number;
    model?: 'flux' | 'turbo';
    negativePrompt?: string;
    allowSolidBg?: boolean;
    skipCooldownWait?: boolean;
    signal?: AbortSignal;
    onQueueStatus?: (status: PollinationsQueueStatus) => void;
  } = {}
): Promise<{
  url: string;
  img: HTMLImageElement | null;
  isFallback: boolean;
  rateLimited: boolean;
  provider: 'pollinations' | 'fallback';
  notice?: string;
}> {
  const poll = await resolvePreloadedAnimeImage(fullPrompt, seed, fallbackUrl, options);
  return {
    ...poll,
    provider: poll.isFallback ? 'fallback' : 'pollinations',
  };
}

/**
 * Loads a Pollinations.ai anime illustration strictly through the 46-second queue
 * cooldown & rate-limit banner detector so canvases never display Pollinations
 * warning graphics. Automatically retries once after cooldown if rate-limited.
 */
export async function resolvePreloadedAnimeImage(
  fullPrompt: string,
  seed: number,
  fallbackUrl: string,
  options: {
    width?: number;
    height?: number;
    model?: 'flux' | 'turbo';
    negativePrompt?: string;
    allowSolidBg?: boolean;
    skipCooldownWait?: boolean;
    signal?: AbortSignal;
    onQueueStatus?: (status: PollinationsQueueStatus) => void;
  } = {}
): Promise<{
  url: string;
  img: HTMLImageElement | null;
  isFallback: boolean;
  rateLimited: boolean;
  notice?: string;
}> {
  const width = options.width ?? 1280;
  const height = options.height ?? 720;
  const model = options.model ?? 'flux';
  const allowSolidBg = Boolean(options.allowSolidBg);

  const runTask = async (): Promise<{
    url: string;
    img: HTMLImageElement | null;
    isFallback: boolean;
    rateLimited: boolean;
    notice?: string;
  }> => {
    if (options.signal?.aborted) {
      throw new Error('Image generation cancelled');
    }

    if (!options.skipCooldownWait && lastPollinationsCallAt > 0) {
      const elapsed = Date.now() - lastPollinationsCallAt;
      if (elapsed < POLLINATIONS_COOLDOWN_MS) {
        await waitWithCountdown(
          POLLINATIONS_COOLDOWN_MS - elapsed,
          'Rate-limit safe mode: generating next frame in',
          false,
          options.onQueueStatus,
          options.signal
        );
      }
    }

    const activeStatus: PollinationsQueueStatus = {
      busy: true,
      waitingSec: 0,
      rateLimited: false,
      message: 'Rendering anime illustration via Pollinations...',
    };
    emitQueueStatus(activeStatus);
    options.onQueueStatus?.(activeStatus);

    const fluxUrl = buildPollinationsUrl(fullPrompt, seed, {
      width,
      height,
      model,
      negativePrompt: options.negativePrompt,
    });
    let attempt = await fetchPollinationsFrameOnce(fluxUrl, width, height, allowSolidBg, options.signal);

    if (attempt.rateLimited) {
      await waitWithCountdown(
        POLLINATIONS_COOLDOWN_MS,
        'Rate-limit notice detected — retrying safely in',
        true,
        options.onQueueStatus,
        options.signal
      );
      const retryUrl = buildPollinationsUrl(fullPrompt, seed + 1, {
        width,
        height,
        model: 'turbo',
        negativePrompt: options.negativePrompt,
      });
      attempt = await fetchPollinationsFrameOnce(retryUrl, width, height, allowSolidBg, options.signal);
    } else if (!attempt.ok) {
      // Wait cooldown before turbo retry so we don't trigger a 429 burst
      await waitWithCountdown(
        POLLINATIONS_COOLDOWN_MS,
        'Rate-limit safe mode: retrying fallback model in',
        false,
        options.onQueueStatus,
        options.signal
      );
      const turboUrl = buildPollinationsUrl(fullPrompt, seed, {
        width,
        height,
        model: 'turbo',
        negativePrompt: options.negativePrompt,
      });
      attempt = await fetchPollinationsFrameOnce(turboUrl, width, height, allowSolidBg, options.signal);
    }

    const idle: PollinationsQueueStatus = {
      busy: false,
      waitingSec: 0,
      rateLimited: Boolean(attempt.rateLimited && !attempt.ok),
      message:
        attempt.rateLimited && !attempt.ok
          ? 'Pollinations rate-limit active (1 image / 45s). Loaded fallback artwork safely.'
          : null,
    };
    emitQueueStatus(idle);
    options.onQueueStatus?.(idle);

    if (attempt.ok && attempt.url) {
      return {
        url: attempt.url,
        img: attempt.img,
        isFallback: false,
        rateLimited: false,
      };
    }

    const fallbackImg = await preloadImageWithCors(fallbackUrl, 6000);
    return {
      url: fallbackUrl,
      img: fallbackImg,
      isFallback: true,
      rateLimited: attempt.rateLimited,
      notice: attempt.rateLimited
        ? 'Pollinations rate-limit active (1 request per 45s). Wait for cooldown before retrying.'
        : 'Could not reach Pollinations right now — using bundled starter artwork.',
    };
  };

  const chained = queueChain.then(runTask, runTask);
  queueChain = chained.then(
    () => undefined,
    () => undefined
  );
  return chained;
}
