import {
  ApiSettings,
  AvatarConfig,
  BackgroundPreset,
  CameraMotionId,
  CharacterMotionId,
  ExpressionPreset,
  AccessoryStyle,
  EyeStyle,
  HairStyle,
  HandDrawnStyleId,
  HandDrawnStylePreset,
  NarratorPreset,
  OutfitStyle,
  StudioAsset,
  SubtitleStyleId,
} from '../types/studio';
import {
  CLEAN_2D_BG_WRAPPER,
  CLEAN_2D_CHAR_WRAPPER,
  CLEAN_2D_NEGATIVE_PROMPT,
  CLEAN_2D_STYLE_LABEL,
} from './animeImageEngine';
import { getSvgBackgroundDataUrl } from './svgBackgroundArt';

export {
  CLEAN_2D_BG_WRAPPER,
  CLEAN_2D_CHAR_WRAPPER,
  CLEAN_2D_NEGATIVE_PROMPT,
  CLEAN_2D_STYLE_LABEL,
};

export const ART_STYLE_LOCK = CLEAN_2D_CHAR_WRAPPER;

export const STARTER_BG_NIGHT_ROOFTOP = '/src/assets/images/bg_night_rooftop_1798675220288.jpg';
export const STARTER_BG_HALLWAY = '/src/assets/images/bg_highschool_hallway_1798675219624.jpg';
export const STARTER_BG_SUBURBAN = '/src/assets/images/bg_suburban_street_1798675220993.jpg';
export const STARTER_BG_STORMY = '/src/assets/images/bg_stormy_sky_1798675220379.jpg';

export const HAND_DRAWN_STYLES: HandDrawnStylePreset[] = [
  {
    id: 'manhwa',
    name: CLEAN_2D_STYLE_LABEL,
    tagline: 'Thick uniform dark ink outlines & solid flat cel colors',
    strokeWidth: 7.5,
    inkColor: '#121318',
    promptAddendum: CLEAN_2D_CHAR_WRAPPER,
    palettePreview: ['#1c2438', '#364152', '#f59e0b', '#e6e8ec'],
  },
  {
    id: 'webcomic',
    name: 'Expressive Webtoon Ink',
    tagline: 'Bold ink strokes, moody atmospheric color',
    strokeWidth: 8,
    inkColor: '#18141c',
    promptAddendum:
      'Hand-drawn indie webtoon panel illustration, thick expressive black ink lineart, atmospheric dramatic tones.',
    palettePreview: ['#2b2636', '#6b4d57', '#d89b79', '#f2ece4'],
  },
  {
    id: 'flash',
    name: 'Crisp Storytime Cel',
    tagline: 'Clean cel-shaded anime clarity',
    strokeWidth: 5,
    inkColor: '#0e1116',
    promptAddendum:
      'Crisp 2D cel-shaded anime animation frame, uniform clean black outlines, vivid punchy cinematic fills.',
    palettePreview: ['#1e3a5f', '#38bdf8', '#facc15', '#f8fafc'],
  },
];

export const CAMERA_MOTION_PRESETS: Array<{
  id: CameraMotionId;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  { id: 'zoom-in', label: 'Slow Push-In', shortLabel: 'Push-In', description: '1.0x to 1.16x zoom' },
  { id: 'pull-out', label: 'Dramatic Pull-Out', shortLabel: 'Pull-Out', description: '1.15x to 1.0x reveal' },
  { id: 'crash-zoom', label: 'Crash Zoom', shortLabel: 'Crash', description: 'Fast punch-in hook' },
  { id: 'shake', label: 'Impact Shake', shortLabel: 'Shake', description: '0.4s shake + impact' },
  { id: 'pan-left', label: 'Cinematic Pan L', shortLabel: 'Pan L', description: 'Glide right to left' },
  { id: 'pan-right', label: 'Cinematic Pan R', shortLabel: 'Pan R', description: 'Glide left to right' },
  { id: 'static', label: 'Static Hold', shortLabel: 'Static', description: 'Subtle breathing drift' },
];

export const SUBTITLE_STYLES: Array<{
  id: SubtitleStyleId;
  label: string;
}> = [
  { id: 'youtube', label: 'YouTube Bold' },
  { id: 'minimal', label: 'Minimal Bar' },
  { id: 'comic', label: 'Comic Box' },
];

export const NARRATOR_PRESETS: NarratorPreset[] = [
  {
    id: 'storyteller',
    label: 'Deep Storyteller',
    description: 'Measured, gripping What-If tone',
    pitch: 0.9,
    rate: 0.98,
    openaiVoice: 'onyx',
  },
  {
    id: 'energetic',
    label: 'Energetic Hook',
    description: 'Punchy, fast YouTube retention pace',
    pitch: 1.05,
    rate: 1.1,
    openaiVoice: 'echo',
  },
  {
    id: 'cinematic',
    label: 'Calm Cinematic',
    description: 'Smooth reflective narration',
    pitch: 1.0,
    rate: 0.94,
    openaiVoice: 'nova',
  },
  {
    id: 'dramatic',
    label: 'Dramatic Tension',
    description: 'Lower pitch for intense twists',
    pitch: 0.82,
    rate: 0.9,
    openaiVoice: 'fable',
  },
];

export const DEFAULT_API_SETTINGS: ApiSettings = {
  freeBrowserMode: true,
  geminiKey: '',
  geminiTextModel: 'gemini-3.5-flash-lite',
  geminiImageModel: 'gemini-nano-banana-3',
  geminiVeoModel: 'veo-2.0-generate-001',
  openrouterKey: '',
  openrouterTextModel: 'openrouter/free',
  openrouterImageModel: '',
  openaiKey: '',
  openaiTextModel: 'gpt-4o-mini',
  openaiImageModel: 'gpt-image-1',
  openaiTtsVoice: 'onyx',
  anthropicKey: '',
  anthropicTextModel: 'claude-3-5-sonnet-20241022',
  groqKey: '',
  groqTextModel: 'llama-3.3-70b-versatile',
  requestyKey: '',
  requestyTextModel: 'openai/gpt-4o-mini',
  nvidiaKey: '',
  nvidiaTextModel: 'meta/llama-3.3-70b-instruct',
  falKey: '',
  falImageModel: 'fal-ai/flux-pro/v1.1-ultra',
  falVideoModel: 'fal-ai/kling-video/v2/master/text-to-video',
  runwayKey: '',
  runwayVideoModel: 'gen4_turbo',
  lumaKey: '',
  lumaVideoModel: 'ray-2',
  activeTextProvider: 'browser',
  activeImageProvider: 'browser',
  activeVideoProvider: 'none',
};

export const EXPRESSION_PRESETS: ExpressionPreset[] = [
  {
    id: 'neutral',
    label: 'Neutral',
    shortLabel: 'Neutral',
    promptDetail:
      'calm composed expression, relaxed straight eyebrows, gentle closed mouth, arms relaxed at sides, waist-up front-three-quarter facing pose',
    keyHint: '1',
  },
  {
    id: 'talking',
    label: 'Talking (Mouth Open)',
    shortLabel: 'Talking',
    promptDetail:
      'mid-sentence speaking expression, open animated cartoon mouth with visible flat tongue, slightly raised eyebrows, expressive hand lifted near chest',
    keyHint: '2',
  },
  {
    id: 'shocked',
    label: 'Shocked + Sweat Drop',
    shortLabel: 'Shocked',
    promptDetail:
      'wide shocked eyes with tiny pupils, large jagged open gasp mouth, bold flat cyan anime sweat drop on side of temple, tense raised shoulders',
    keyHint: '3',
  },
  {
    id: 'angry',
    label: 'Angry',
    shortLabel: 'Angry',
    promptDetail:
      'fierce furrowed V-shaped eyebrows, clenched gritted teeth, sharp focused glare, subtle flat red cross-vein mark near forehead, leaned-in tense posture',
    keyHint: '4',
  },
  {
    id: 'sad',
    label: 'Sad / Worried',
    shortLabel: 'Sad',
    promptDetail:
      'upturned worried eyebrows, half-lidded downcast eyes, small wavy frowning mouth, slightly slumped shoulders, somber emotional acting',
    keyHint: '5',
  },
  {
    id: 'pointing',
    label: 'Pointing',
    shortLabel: 'Pointing',
    promptDetail:
      'confident smirk with slight open mouth, determined sharp eyes, one arm extended forward cleanly pointing index finger straight toward the viewer',
    keyHint: '6',
  },
  {
    id: 'laughing',
    label: 'Laughing',
    shortLabel: 'Laughing',
    promptDetail:
      'joyful laughing expression, cheerful squinted happy eyes, wide open laughing mouth, lighthearted relaxed shoulders',
    keyHint: '7',
  },
  {
    id: 'god-mode',
    label: 'Power-Up (Gold Eyes)',
    shortLabel: 'Power-Up',
    promptDetail:
      'intense glowing flat bright gold eyes with zero pupils, dramatic jagged flat golden yellow vector energy aura outlining the whole silhouette, wind-swept raised hair spikes, calm intimidating power pose',
    keyHint: '8',
  },
];

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: 'night-rooftop',
    name: 'Night Rooftop',
    mood: 'Deep navy · moonlit urban',
    category: 'urban',
    promptDetail:
      'high school concrete rooftop at night with chain-link fence, water tower silhouette, AC unit, distant city skyline lights, deep navy sky, crescent moon',
    starterImage: STARTER_BG_NIGHT_ROOFTOP,
    swatches: ['#1d284d', '#545b6b', '#f8eb9c', '#0f131f'],
  },
  {
    id: 'highschool-hallway',
    name: 'High School Hallway',
    mood: 'Warm afternoon · lockers',
    category: 'school',
    promptDetail:
      'empty high school hallway in clean perspective, slate blue metal lockers along left wall, tall windows casting golden sunlight beams onto floor tiles',
    starterImage: STARTER_BG_HALLWAY,
    swatches: ['#5b7fa6', '#f2e89d', '#d8d4c8', '#5c4134'],
  },
  {
    id: 'suburban-street',
    name: 'Suburban Street',
    mood: 'Dusk lavender · power lines',
    category: 'urban',
    promptDetail:
      'quiet suburban neighborhood street at dusk, houses with warm lit windows, wooden utility poles with black power lines, lavender and amber sunset sky',
    starterImage: STARTER_BG_SUBURBAN,
    swatches: ['#637391', '#d89b79', '#5a616d', '#e8b365'],
  },
  {
    id: 'stormy-sky',
    name: 'Stormy Sky',
    mood: 'Charcoal storm · lightning',
    category: 'action',
    promptDetail:
      'dramatic stormy sky above silhouetted city skyline ridge, layered charcoal storm clouds, jagged bright lightning bolt tearing through dark atmosphere',
    starterImage: STARTER_BG_STORMY,
    swatches: ['#36414f', '#52606e', '#ffffff', '#12161c'],
  },
  {
    id: 'abandoned-classroom',
    name: 'Abandoned Classroom',
    mood: 'Quiet dusk · empty desks',
    category: 'school',
    promptDetail:
      'empty high school classroom after hours with wooden desks in rows, chalkboard, tall windows overlooking orange dusk sky with floating chalk dust',
    swatches: ['#2e4d3b', '#8c694a', '#d88b5b', '#232830'],
  },
  {
    id: 'train-station',
    name: 'Late Night Station',
    mood: 'Cool slate · wet platform',
    category: 'urban',
    promptDetail:
      'empty commuter train station platform at night in heavy rain, glowing yellow safety line, neon reflections on wet concrete, distant red signal lights',
    swatches: ['#2c3645', '#d6b744', '#6d7a8c', '#141921'],
  },
  {
    id: 'cliff-overlook',
    name: 'Cliff Overlook',
    mood: 'Golden dusk · vast valley',
    category: 'action',
    promptDetail:
      'dramatic rocky cliff edge overlooking a sprawling misty valley and jagged mountain silhouettes at crimson sunset, windswept grass and epic scale',
    swatches: ['#3c3352', '#c86f49', '#e5b25d', '#1c1824'],
  },
  {
    id: 'celestial-realm',
    name: 'Celestial Realm',
    mood: 'Indigo & gold · monoliths',
    category: 'fantasy',
    promptDetail:
      'ethereal high-altitude celestial realm with indigo-to-gold sky, concentric glowing golden rings, floating ancient stone monoliths, luminous clouds',
    swatches: ['#1d1838', '#4b3b75', '#fbbf24', '#fef08a'],
  },
  {
    id: 'cosmic-void',
    name: 'God-Mode Void',
    mood: 'Gold & obsidian · awakening',
    category: 'fantasy',
    promptDetail:
      'dramatic obsidian cosmic void pierced by jagged golden geometric lightning shards and stark circular ink shockwave speed lines radiating outward',
    swatches: ['#101116', '#f5b726', '#fef08a', '#262936'],
  },
  {
    id: 'cyber-alley',
    name: 'Neon Rain Alley',
    mood: 'Teal & amber · cyberpunk',
    category: 'scifi',
    promptDetail:
      'rain-soaked Tokyo cyber back alley at midnight, vertical glowing kanji neon signs, steam rising from vents, glossy puddle reflections, dramatic mist',
    swatches: ['#0b192c', '#0ea5e9', '#f59e0b', '#070b12'],
  },
  {
    id: 'shattered-arena',
    name: 'Shattered Crater',
    mood: 'Crimson embers · impact zone',
    category: 'action',
    promptDetail:
      'massive cracked stone battle crater in downtown ruins, floating pulverized boulders, glowing orange magma fissures, swirling ash and dramatic rim light',
    swatches: ['#1f1315', '#991b1b', '#f97316', '#0c0a0e'],
  },
  {
    id: 'orbital-station',
    name: 'Orbital Observation Deck',
    mood: 'Starlight · earth horizon',
    category: 'scifi',
    promptDetail:
      'vast futuristic glass observation deck aboard a silent space station overlooking blue glowing Earth curvature and drifting orbital debris in deep space',
    swatches: ['#091326', '#2563eb', '#93c5fd', '#050810'],
  },
  {
    id: 'ancient-shrine',
    name: 'Moonlit Forest Shrine',
    mood: 'Emerald mist · torii gates',
    category: 'fantasy',
    promptDetail:
      'ancient mossy stone torii staircase inside a towering midnight bamboo forest, drifting spiritual fireflies, pale silver moonlight filtering through mist',
    swatches: ['#0d1f1a', '#166534', '#fde68a', '#060c0a'],
  },
  {
    id: 'penthouse-glass',
    name: 'Skyscraper Penthouse',
    mood: 'Cold luxury · skyline glass',
    category: 'urban',
    promptDetail:
      'high-rise floor-to-ceiling glass penthouse lounge at midnight overlooking sprawling illuminated metropolis, stark moonlight and cold amber lamps',
    swatches: ['#111827', '#334155', '#fbbf24', '#090d14'],
  },
  {
    id: 'hospital-corridor',
    name: 'Flickering Ward Corridor',
    mood: 'Pale cyan · sterile dread',
    category: 'school',
    promptDetail:
      'long dim quiet hospital corridor late at night with one flickering fluorescent ceiling lamp casting stark shadows across polished linoleum floor',
    swatches: ['#162229', '#38bdf8', '#94a3b8', '#0b1014'],
  },
  {
    id: 'throne-cathedral',
    name: 'Obsidian Throne Hall',
    mood: 'Violet shafts · cathedral',
    category: 'fantasy',
    promptDetail:
      'colossal ruined gothic obsidian throne hall with shattered stained glass windows, volumetric violet and gold god-rays slicing through dust',
    swatches: ['#1b122b', '#6d28d9', '#facc15', '#0b0812'],
  },
  {
    id: 'holo-command',
    name: 'Neural Command Core',
    mood: 'Cyan matrix · dark tech',
    category: 'scifi',
    promptDetail:
      'dark subterranean AI command chamber with floating amber and ice-blue holographic screens surrounding an elevated catwalk, moody backlight',
    swatches: ['#0c1524', '#0284c7', '#f59e0b', '#050911'],
  },
  {
    id: 'bridge-highway',
    name: 'Midnight Suspension Bridge',
    mood: 'Fog & headlights · overpass',
    category: 'action',
    promptDetail:
      'wet highway suspension bridge stretching into thick midnight coastal fog, warm amber streetlights cutting through mist, dramatic anime wide shot',
    swatches: ['#161c26', '#475569', '#f59e0b', '#090c12'],
  },
];

export function resolveBackgroundUrl(presetId: string, assets?: StudioAsset[]): string {
  const preset = BACKGROUND_PRESETS.find((b) => b.id === presetId);
  if (preset?.starterImage) return preset.starterImage;
  if (assets) {
    const match = assets.find(
      (a) =>
        a.type === 'background' &&
        (a.id === presetId ||
          a.name.toLowerCase().includes((preset?.name ?? presetId).toLowerCase()))
    );
    if (match) return match.url;
  }
  const svgUrl = getSvgBackgroundDataUrl(presetId) || (preset?.id ? getSvgBackgroundDataUrl(preset.id) : null);
  if (svgUrl) return svgUrl;
  return STARTER_BG_NIGHT_ROOFTOP;
}

export const STARTER_ASSETS: StudioAsset[] = [
  {
    id: 'starter-bg-rooftop',
    type: 'background',
    name: 'Night Rooftop',
    url: STARTER_BG_NIGHT_ROOFTOP,
    prompt: BACKGROUND_PRESETS[0].promptDetail,
    source: 'starter',
    createdAt: 1700000001000,
  },
  {
    id: 'starter-bg-hallway',
    type: 'background',
    name: 'High School Hallway',
    url: STARTER_BG_HALLWAY,
    prompt: BACKGROUND_PRESETS[1].promptDetail,
    source: 'starter',
    createdAt: 1700000002000,
  },
  {
    id: 'starter-bg-suburban',
    type: 'background',
    name: 'Suburban Street',
    url: STARTER_BG_SUBURBAN,
    prompt: BACKGROUND_PRESETS[2].promptDetail,
    source: 'starter',
    createdAt: 1700000003000,
  },
  {
    id: 'starter-bg-stormy',
    type: 'background',
    name: 'Stormy Sky',
    url: STARTER_BG_STORMY,
    prompt: BACKGROUND_PRESETS[3].promptDetail,
    source: 'starter',
    createdAt: 1700000004000,
  },
];

export const DEFAULT_EXPRESSION = 'neutral' as const;

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  hairStyle: 'shaggy',
  hairColor: '#1f2430',
  skinColor: '#f2cbb0',
  eyeStyle: 'sharp',
  eyeColor: '#2563eb',
  outfitStyle: 'hoodie',
  outfitPrimary: '#364152',
  outfitAccent: '#f59e0b',
  accessory: 'scarf',
  accessoryColor: '#b91c1c',
  expression: DEFAULT_EXPRESSION,
  backgroundMode: 'transparent',
  flipHorizontal: false,
  styleId: 'manhwa',
};

export function buildRandomAvatarConfig(base: AvatarConfig): AvatarConfig {
  const hairs: HairStyle[] = ['shaggy', 'spiky', 'curtains', 'swept', 'ponytail', 'twinbangs'];
  const eyes: EyeStyle[] = ['sharp', 'determined', 'soft', 'tired'];
  const outfits: OutfitStyle[] = ['hoodie', 'coat', 'blazer', 'jacket', 'turtleneck'];
  const accessories: AccessoryStyle[] = ['scarf', 'headphones', 'glasses', 'bandage', 'none'];
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const accent = pick(ACCENT_COLORS).hex;
  return {
    ...base,
    hairStyle: pick(hairs),
    hairColor: pick(HAIR_COLORS).hex,
    skinColor: pick(SKIN_TONES).hex,
    eyeStyle: pick(eyes),
    eyeColor: pick(EYE_COLORS).hex,
    outfitStyle: pick(outfits),
    outfitPrimary: pick(OUTFIT_COLORS).hex,
    outfitAccent: accent,
    accessory: pick(accessories),
    accessoryColor: accent,
  };
}

export const HAIR_COLORS = [
  { label: 'Ink Black', hex: '#1f2430' },
  { label: 'Espresso', hex: '#4a3225' },
  { label: 'Ash Brown', hex: '#7a5c47' },
  { label: 'Slate Silver', hex: '#8b95a5' },
  { label: 'Pale Blonde', hex: '#e2c26e' },
  { label: 'Crimson', hex: '#992b2b' },
  { label: 'Deep Navy', hex: '#1e3a5f' },
];

export const SKIN_TONES = [
  { label: 'Porcelain', hex: '#f7dfd0' },
  { label: 'Warm Fair', hex: '#f2cbb0' },
  { label: 'Honey', hex: '#e0ad86' },
  { label: 'Tan', hex: '#c78c62' },
  { label: 'Warm Brown', hex: '#96613e' },
  { label: 'Deep', hex: '#633d28' },
];

export const EYE_COLORS = [
  { label: 'Cobalt', hex: '#2563eb' },
  { label: 'Charcoal', hex: '#262930' },
  { label: 'Amber', hex: '#d97706' },
  { label: 'Emerald', hex: '#15803d' },
  { label: 'Crimson', hex: '#b91c1c' },
  { label: 'Violet', hex: '#6d28d9' },
  { label: 'Teal', hex: '#0f766e' },
];

export const OUTFIT_COLORS = [
  { label: 'Slate', hex: '#364152' },
  { label: 'Charcoal', hex: '#24262b' },
  { label: 'Forest', hex: '#2c4c3b' },
  { label: 'Burgundy', hex: '#6b2737' },
  { label: 'Navy', hex: '#243b55' },
  { label: 'Rust', hex: '#8c4128' },
  { label: 'Stone', hex: '#8a857e' },
];

export const ACCENT_COLORS = [
  { label: 'Amber', hex: '#f59e0b' },
  { label: 'Crimson', hex: '#b91c1c' },
  { label: 'Ivory', hex: '#e8e4da' },
  { label: 'Sky', hex: '#38bdf8' },
  { label: 'Olive', hex: '#65a30d' },
  { label: 'Gold', hex: '#eab308' },
];

export const STORY_IDEA_SEEDS = [
  'What If You Were a God, But Raised by Humans?',
  'What If Everyone Saw Your Countdown — Except You?',
  'What If Time Froze Whenever You Held Your Breath?',
  'What If You Woke Up With 100% Brain Control?',
];

export const FEATURED_OPENROUTER_FREE_MODELS = [
  'openrouter/free',
  'z-ai/glm-5.3:free',
  'google/gemma-4-31b-it:free',
];

export function buildCharacterPrompt(
  expressionId: string,
  customPose: string,
  backgroundMode: string,
  hasReference: boolean,
  styleId: HandDrawnStyleId = 'manhwa'
): string {
  const style = HAND_DRAWN_STYLES.find((s) => s.id === styleId) ?? HAND_DRAWN_STYLES[0];
  const preset = EXPRESSION_PRESETS.find((e) => e.id === expressionId);
  const bgInstruction =
    backgroundMode === 'dark-sky'
      ? 'placed cleanly against a simple flat dark navy night sky background (#101526) with crisp distant stars'
      : 'placed cleanly on a solid flat pure chroma green background (#00FF00) with zero shadows or textures on the background for clean cutout';

  const refLine = hasReference
    ? 'Strictly preserve the exact character face, hairstyle, hair color, eye color, and outfit palette from the character anchor and reference.'
    : 'Single memorable young protagonist character sprite with consistent color palette and outfit.';

  const poseLine = customPose.trim()
    ? `Custom pose and action: ${customPose.trim()}.`
    : `Expression and pose: ${preset?.promptDetail ?? 'calm neutral waist-up pose'}.`;

  const styleLine = style.id === 'manhwa' ? '' : `${style.promptAddendum} `;
  return `${CLEAN_2D_CHAR_WRAPPER}. ${styleLine}${refLine} ${poseLine} Framing: ${bgInstruction}.`;
}

export function buildBackgroundPrompt(
  sceneDescription: string,
  mood?: string,
  styleId: HandDrawnStyleId = 'manhwa'
): string {
  const style = HAND_DRAWN_STYLES.find((s) => s.id === styleId) ?? HAND_DRAWN_STYLES[0];
  const styleLine = style.id === 'manhwa' ? '' : ` ${style.promptAddendum}`;
  return `${CLEAN_2D_BG_WRAPPER}.${styleLine} Wide 16:9 widescreen animation background layout: ${sceneDescription.trim()}.${
    mood ? ` Color palette mood: ${mood}.` : ''
  } Keep uncluttered floor/foreground space for compositing a 2D hero sprite.`;
}

export const DURATION_PRESETS: Array<{ minutes: number; label: string }> = [
  { minutes: 1, label: '1m' },
  { minutes: 5, label: '5m' },
  { minutes: 10, label: '10m' },
  { minutes: 20, label: '20m' },
  { minutes: 30, label: '30m' },
  { minutes: 60, label: '1h' },
  { minutes: 80, label: '1h 20m' },
];

export function formatDurationLabel(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}h ${m}m ${String(r).padStart(2, '0')}s`;
  if (m > 0) return `${m}m ${String(r).padStart(2, '0')}s`;
  return `${r}s`;
}

export function estimateSceneDuration(narration: string, rate = 1.0): number {
  const words = narration.trim().split(/\s+/).filter(Boolean).length;
  const raw = words / (2.45 * Math.max(0.65, rate));
  return Math.max(4, Math.min(90, Math.round(raw * 10) / 10));
}

export interface CharacterMotionPresetItem {
  id: CharacterMotionId;
  label: string;
  description: string;
}

export const CHARACTER_MOTION_PRESETS: CharacterMotionPresetItem[] = [
  { id: 'stand-idle', label: 'Stand Idle', description: 'Stays centered with subtle breathing bob' },
  { id: 'enter-left', label: 'Enter Left -> Center', description: 'Walks in smoothly from off-screen left' },
  { id: 'enter-right', label: 'Enter Right -> Center', description: 'Walks in smoothly from off-screen right' },
  { id: 'walk-left-right', label: 'Walk Left -> Right', description: 'Moves steadily across the full scene' },
  { id: 'walk-right-left', label: 'Walk Right -> Left', description: 'Walks across right to left' },
  { id: 'close-up-step-in', label: 'Center -> Close-Up Step In', description: 'Steps forward with scale zoom' },
  { id: 'step-back', label: 'Step Back / Recoil', description: 'Quick startled slide backward' },
  { id: 'dash-run', label: 'Dash / Run Across', description: 'Fast angled sprint with speed lines' },
  { id: 'exit-left', label: 'Exit Left', description: 'Walks off-screen left at the end' },
  { id: 'exit-right', label: 'Exit Right', description: 'Walks off-screen right at the end' },
];

export function computeCharacterMotionState(
  motion: CharacterMotionId | undefined,
  elapsedSec: number,
  durationSec: number,
  baseX: number,
  baseScale: number,
  flip: boolean
) {
  const dur = Math.max(0.5, durationSec);
  const p = Math.max(0, Math.min(1, elapsedSec / dur));
  const easeOut = 1 - Math.pow(1 - p, 3);
  const easeInOut = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;

  let x = baseX;
  let scale = baseScale;
  let tiltRad = 0;
  let isFlipped = flip;
  let isMoving = false;

  const m = motion || 'stand-idle';

  switch (m) {
    case 'enter-left': {
      const startX = -48;
      x = startX + (baseX - startX) * easeOut;
      isMoving = p < 0.85;
      isFlipped = flip;
      break;
    }
    case 'enter-right': {
      const startX = 48;
      x = startX + (baseX - startX) * easeOut;
      isMoving = p < 0.85;
      isFlipped = !flip;
      break;
    }
    case 'walk-left-right': {
      const startX = -38;
      const endX = 38;
      x = startX + (endX - startX) * p;
      isMoving = true;
      isFlipped = flip;
      break;
    }
    case 'walk-right-left': {
      const startX = 38;
      const endX = -38;
      x = startX + (endX - startX) * p;
      isMoving = true;
      isFlipped = !flip;
      break;
    }
    case 'close-up-step-in': {
      scale = baseScale * (1.0 + 0.28 * easeOut);
      x = baseX + (p * 4);
      break;
    }
    case 'step-back': {
      const recoil = Math.sin(p * Math.PI) * 14;
      x = baseX + (p < 0.3 ? -recoil : 4);
      break;
    }
    case 'dash-run': {
      const startX = -42;
      const endX = 42;
      x = startX + (endX - startX) * easeInOut;
      scale = baseScale * 1.05;
      tiltRad = 0.06;
      isMoving = true;
      isFlipped = flip;
      break;
    }
    case 'exit-left': {
      const endX = -52;
      x = baseX + (endX - baseX) * easeOut;
      isMoving = p > 0.2;
      isFlipped = !flip;
      break;
    }
    case 'exit-right': {
      const endX = 52;
      x = baseX + (endX - baseX) * easeOut;
      isMoving = p > 0.2;
      isFlipped = flip;
      break;
    }
    case 'stand-idle':
    default: {
      x = baseX;
      scale = baseScale;
      break;
    }
  }

  let bounceY = 0;
  if (isMoving) {
    const stepCycle = elapsedSec * 9.2;
    bounceY = -Math.abs(Math.sin(stepCycle)) * 7;
    tiltRad += Math.sin(stepCycle) * 0.045;
  }

  return { x, scale, bounceY, tiltRad, isFlipped };
}

