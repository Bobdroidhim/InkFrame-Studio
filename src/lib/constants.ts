import {
  ApiSettings,
  AvatarConfig,
  BackgroundPreset,
  CameraMotionId,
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

export const ART_STYLE_LOCK =
  'Flat 2D Adobe Animate / Flash vector cartoon illustration, thick clean black ink outlines, solid unshaded flat colors, zero 3D airbrushing, zero soft gradients, zero photorealistic lighting, hand-drawn indie YouTube animator look.';

export const STARTER_BG_NIGHT_ROOFTOP = '/src/assets/images/bg_night_rooftop_1798675220288.jpg';
export const STARTER_BG_HALLWAY = '/src/assets/images/bg_highschool_hallway_1798675219624.jpg';
export const STARTER_BG_SUBURBAN = '/src/assets/images/bg_suburban_street_1798675220993.jpg';
export const STARTER_BG_STORMY = '/src/assets/images/bg_stormy_sky_1798675220379.jpg';

export const HAND_DRAWN_STYLES: HandDrawnStylePreset[] = [
  {
    id: 'ifnation',
    name: 'Flat 2D Vector',
    tagline: 'Bold ink, dramatic unshaded color blocks',
    strokeWidth: 6.5,
    inkColor: '#121318',
    promptAddendum:
      'IFNation / What-If YouTube explainer channel look, bold crisp vector linework, moody high-contrast flat color blocking.',
    palettePreview: ['#1c2438', '#364152', '#f59e0b', '#e6e8ec'],
  },
  {
    id: 'webcomic',
    name: 'Indie Webcomic Ink',
    tagline: 'Expressive thick ink, muted drama tones',
    strokeWidth: 8,
    inkColor: '#18141c',
    promptAddendum:
      'Hand-drawn indie webcomic panel illustration, thick expressive black ink lineart, desaturated atmospheric flat tones.',
    palettePreview: ['#2b2636', '#6b4d57', '#d89b79', '#f2ece4'],
  },
  {
    id: 'flash',
    name: 'Clean Flash Cartoon',
    tagline: 'Crisp classic Adobe Animate clarity',
    strokeWidth: 5,
    inkColor: '#0e1116',
    promptAddendum:
      'Classic clean Adobe Flash / Animate 2D cartoon rig aesthetic, uniform thin-to-medium black outlines, bright punchy flat fills.',
    palettePreview: ['#1e3a5f', '#38bdf8', '#facc15', '#f8fafc'],
  },
];

export const CAMERA_MOTION_PRESETS: Array<{
  id: CameraMotionId;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  { id: 'static', label: 'Static Hold', shortLabel: 'Static', description: 'Locked frame' },
  { id: 'zoom-in', label: 'Slow Zoom In', shortLabel: 'Zoom In', description: 'Builds tension' },
  { id: 'shake', label: 'Dramatic Shake', shortLabel: 'Shake', description: 'Impact energy' },
  { id: 'pan-left', label: 'Pan Left', shortLabel: 'Pan L', description: 'Smooth drift left' },
  { id: 'pan-right', label: 'Pan Right', shortLabel: 'Pan R', description: 'Smooth drift right' },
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
  geminiTextModel: 'gemini-2.5-flash',
  geminiImageModel: 'gemini-2.5-flash-image',
  openrouterKey: '',
  openrouterTextModel: 'google/gemini-2.0-flash-exp:free',
  openrouterImageModel: '',
  openaiKey: '',
  openaiTextModel: 'gpt-4o-mini',
  openaiImageModel: 'gpt-image-1',
  openaiTtsVoice: 'onyx',
  anthropicKey: '',
  anthropicTextModel: 'claude-3-5-sonnet-20241022',
  activeTextProvider: 'browser',
  activeImageProvider: 'browser',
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
    id: 'god-mode',
    label: 'Power-Up (Gold Eyes)',
    shortLabel: 'Power-Up',
    promptDetail:
      'intense glowing flat bright gold eyes with zero pupils, dramatic jagged flat golden yellow vector energy aura outlining the whole silhouette, wind-swept raised hair spikes, calm intimidating power pose',
    keyHint: '7',
  },
];

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: 'night-rooftop',
    name: 'Night Rooftop',
    mood: 'Deep navy · moonlit urban',
    promptDetail:
      'high school concrete rooftop at night with chain-link fence, water tower silhouette, AC unit, distant city skyline lights, deep navy sky, crescent moon, crisp flat stars',
    starterImage: STARTER_BG_NIGHT_ROOFTOP,
    swatches: ['#1d284d', '#545b6b', '#f8eb9c', '#0f131f'],
  },
  {
    id: 'highschool-hallway',
    name: 'High School Hallway',
    mood: 'Warm afternoon · lockers',
    promptDetail:
      'empty high school hallway in clean perspective, slate blue metal lockers along the left wall, tall windows casting flat pale yellow sunlight beams onto checkered floor tiles, bulletin board, wooden classroom doors',
    starterImage: STARTER_BG_HALLWAY,
    swatches: ['#5b7fa6', '#f2e89d', '#d8d4c8', '#5c4134'],
  },
  {
    id: 'suburban-street',
    name: 'Suburban Street',
    mood: 'Dusk lavender · power lines',
    promptDetail:
      'quiet suburban neighborhood street at dusk, houses with flat warm orange lit windows, wooden utility poles with crisp black power lines, sidewalk, shrubs, asphalt road, flat muted lavender and peach horizon bands',
    starterImage: STARTER_BG_SUBURBAN,
    swatches: ['#637391', '#d89b79', '#5a616d', '#e8b365'],
  },
  {
    id: 'stormy-sky',
    name: 'Stormy Sky',
    mood: 'Charcoal storm · lightning',
    promptDetail:
      'dramatic stormy sky above a dark silhouetted city skyline ridge, bold layered charcoal and slate blue cartoon storm clouds, crisp jagged flat white lightning bolt on one side, open central composition',
    starterImage: STARTER_BG_STORMY,
    swatches: ['#36414f', '#52606e', '#ffffff', '#12161c'],
  },
  {
    id: 'abandoned-classroom',
    name: 'Abandoned Classroom',
    mood: 'Quiet dusk · empty desks',
    promptDetail:
      'empty high school classroom after hours with wooden desks in rows, green chalkboard with faint flat chalk lines, tall windows overlooking orange dusk sky, open center space for character',
    swatches: ['#2e4d3b', '#8c694a', '#d88b5b', '#232830'],
  },
  {
    id: 'train-station',
    name: 'Late Night Station',
    mood: 'Cool slate · waiting platform',
    promptDetail:
      'empty commuter train station platform at night, flat yellow safety line, simple metal awning, distant tracks disappearing into dark horizon, minimalist overhead tube lights, flat unshaded colors',
    swatches: ['#2c3645', '#d6b744', '#6d7a8c', '#141921'],
  },
  {
    id: 'cliff-overlook',
    name: 'Cliff Overlook',
    mood: 'Golden dusk · vast valley',
    promptDetail:
      'dramatic rocky cliff edge overlooking a sprawling flat cartoon valley and distant mountain silhouettes at sunset, bold flat amber, muted crimson, and deep indigo sky bands',
    swatches: ['#3c3352', '#c86f49', '#e5b25d', '#1c1824'],
  },
  {
    id: 'celestial-realm',
    name: 'Celestial Realm',
    mood: 'Indigo & gold · floating arches',
    promptDetail:
      'ethereal high-altitude celestial realm with indigo-to-gold sky gradient, concentric glowing golden rings, floating ancient stone monoliths, luminous cloud banks, drifting gold embers',
    swatches: ['#1d1838', '#4b3b75', '#fbbf24', '#fef08a'],
  },
  {
    id: 'cosmic-void',
    name: 'God-Mode Void',
    mood: 'Gold & obsidian · awakening',
    promptDetail:
      'dramatic minimalist comic animation void, deep obsidian charcoal backdrop with jagged flat golden geometric lightning shards and stark concentric circular ink speed lines radiating outward',
    swatches: ['#101116', '#f5b726', '#fef08a', '#262936'],
  },
];

export function resolveBackgroundUrl(presetId: string, assets?: StudioAsset[]): string {
  const preset = BACKGROUND_PRESETS.find((b) => b.id === presetId);
  if (preset?.starterImage) return preset.starterImage;
  if (assets) {
    const match = assets.find(
      (a) =>
        a.type === 'background' &&
        a.name.toLowerCase().includes((preset?.name ?? presetId).toLowerCase())
    );
    if (match) return match.url;
  }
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
  expression: 'neutral',
  backgroundMode: 'transparent',
  flipHorizontal: false,
  styleId: 'ifnation',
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
  'google/gemini-2.0-flash-exp:free',
  'meta-llama/llama-3.3-70b-instruct:free',
  'deepseek/deepseek-r1:free',
];

export function buildCharacterPrompt(
  expressionId: string,
  customPose: string,
  backgroundMode: string,
  hasReference: boolean,
  styleId: HandDrawnStyleId = 'ifnation'
): string {
  const style = HAND_DRAWN_STYLES.find((s) => s.id === styleId) ?? HAND_DRAWN_STYLES[0];
  const preset = EXPRESSION_PRESETS.find((e) => e.id === expressionId);
  const bgInstruction =
    backgroundMode === 'chroma'
      ? 'placed cleanly on a solid flat pure chroma key bright green background (#00FF00) with zero shadows or textures on the background'
      : backgroundMode === 'dark-sky'
      ? 'placed cleanly against a simple flat dark navy night sky background (#101526) with a few tiny flat stars'
      : 'isolated cleanly on a plain solid pure white or flat neutral background for easy cutout';

  const refLine = hasReference
    ? 'Strictly preserve the exact character face, hairstyle, hair color, eye color, and outfit design from the attached reference character image.'
    : 'Single memorable young adult anime-influenced YouTube storytelling protagonist, waist-up character sprite centered with generous margin around head and shoulders.';

  const poseLine = customPose.trim()
    ? `Custom pose and action: ${customPose.trim()}.`
    : `Expression and pose: ${preset?.promptDetail ?? 'calm neutral waist-up pose'}.`;

  return `${ART_STYLE_LOCK} ${style.promptAddendum} ${refLine} ${poseLine} Framing: crisp character sprite ${bgInstruction}. No text, no speech bubbles, no watermarks.`;
}

export function buildBackgroundPrompt(
  sceneDescription: string,
  mood?: string,
  styleId: HandDrawnStyleId = 'ifnation'
): string {
  const style = HAND_DRAWN_STYLES.find((s) => s.id === styleId) ?? HAND_DRAWN_STYLES[0];
  return `${ART_STYLE_LOCK} ${style.promptAddendum} Wide 16:9 widescreen animation background layout: ${sceneDescription.trim()}.${
    mood ? ` Color palette mood: ${mood}.` : ''
  } Leave open balanced negative space in the lower center for compositing a 2D character sprite. No characters, no people, no text, no watermarks.`;
}

export function estimateSceneDuration(narration: string, rate = 1.0): number {
  const words = narration.trim().split(/\s+/).filter(Boolean).length;
  const raw = words / (2.55 * Math.max(0.65, rate));
  return Math.max(4, Math.min(45, Math.round(raw * 10) / 10));
}
