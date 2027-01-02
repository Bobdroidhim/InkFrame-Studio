export type StudioMode =
  | 'beginner'
  | 'character'
  | 'backgrounds'
  | 'media'
  | 'script'
  | 'timeline'
  | 'projects';

export type ExpressionId =
  | 'neutral'
  | 'talking'
  | 'shocked'
  | 'angry'
  | 'sad'
  | 'pointing'
  | 'laughing'
  | 'god-mode';

export type SpriteBackgroundMode = 'chroma' | 'transparent' | 'dark-sky';

export type HandDrawnStyleId = 'manhwa' | 'webcomic' | 'flash';

export type CameraMotionId =
  | 'static'
  | 'zoom-in'
  | 'pull-out'
  | 'crash-zoom'
  | 'shake'
  | 'pan-left'
  | 'pan-right';

export type SceneMoodId =
  | 'neutral'
  | 'calm'
  | 'dramatic'
  | 'rain'
  | 'storm'
  | 'embers'
  | 'power';

export type SceneTransitionId =
  | 'crossfade'
  | 'panel-wipe'
  | 'zoom-through'
  | 'flash-white'
  | 'flash-red'
  | 'cut';

export type MusicTrackMoodId = 'dark-piano' | 'epic-synth' | 'lofi-mystery';

export type SubtitleStyleId = 'youtube' | 'minimal' | 'comic';

export type ColorGradeId =
  | 'anime-ink'
  | 'cyber-noir'
  | 'crimson-thriller'
  | 'golden-hour'
  | 'vintage-manga'
  | 'midnight-rain';

export type NarratorPresetId =
  | 'storyteller'
  | 'energetic'
  | 'cinematic'
  | 'dramatic';

export type TextProvider =
  | 'browser'
  | 'gemini'
  | 'openrouter'
  | 'openai'
  | 'anthropic'
  | 'groq'
  | 'requesty'
  | 'nvidia';
export type ImageProvider = 'browser' | 'gemini' | 'openrouter' | 'openai' | 'fal';
export type VideoProvider = 'none' | 'fal' | 'gemini-veo' | 'runway' | 'luma';
export type AssetResolutionTier = '720p' | '1080p' | '4k';

export interface OpenRouterModel {
  id: string;
  name: string;
  isFree: boolean;
  supportsImage: boolean;
  contextLength?: number;
  description?: string;
}

export interface ApiSettings {
  freeBrowserMode: boolean;
  geminiKey: string;
  geminiTextModel: string;
  geminiImageModel: string;
  geminiVeoModel?: string;
  openrouterKey: string;
  openrouterTextModel: string;
  openrouterImageModel: string;
  openaiKey: string;
  openaiTextModel: string;
  openaiImageModel: string;
  openaiTtsVoice: 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer';
  anthropicKey: string;
  anthropicTextModel: string;
  groqKey: string;
  groqTextModel: string;
  requestyKey: string;
  requestyTextModel: string;
  nvidiaKey: string;
  nvidiaTextModel: string;
  falKey: string;
  falImageModel: string;
  falVideoModel: string;
  runwayKey: string;
  runwayVideoModel: string;
  lumaKey: string;
  lumaVideoModel: string;
  activeTextProvider: TextProvider;
  activeImageProvider: ImageProvider;
  activeVideoProvider: VideoProvider;
}

export type HairStyle = 'shaggy' | 'spiky' | 'curtains' | 'swept' | 'ponytail' | 'twinbangs';
export type EyeStyle = 'sharp' | 'determined' | 'soft' | 'tired';
export type OutfitStyle = 'hoodie' | 'coat' | 'blazer' | 'jacket' | 'turtleneck';
export type AccessoryStyle = 'none' | 'scarf' | 'headphones' | 'glasses' | 'bandage';

export interface AvatarConfig {
  hairStyle: HairStyle;
  hairColor: string;
  skinColor: string;
  eyeStyle: EyeStyle;
  eyeColor: string;
  outfitStyle: OutfitStyle;
  outfitPrimary: string;
  outfitAccent: string;
  accessory: AccessoryStyle;
  accessoryColor: string;
  expression: ExpressionId;
  backgroundMode: SpriteBackgroundMode;
  flipHorizontal: boolean;
  styleId: HandDrawnStyleId;
}

export interface StudioAsset {
  id: string;
  type: 'sprite' | 'background';
  name: string;
  url: string;
  expression?: ExpressionId;
  backgroundMode?: SpriteBackgroundMode;
  prompt?: string;
  resolution?: AssetResolutionTier;
  videoUrl?: string;
  mediaKind?: 'image' | 'video';
  source: 'starter' | 'canvas' | 'ai' | 'upload';
  createdAt: number;
}

export type MouthShapeId = 'closed' | 'half-open' | 'wide-talk' | 'grit-teeth' | 'shocked-o';

export type CharacterMotionId =
  | 'stand-idle'
  | 'enter-left'
  | 'enter-right'
  | 'walk-left-right'
  | 'walk-right-left'
  | 'close-up-step-in'
  | 'step-back'
  | 'dash-run'
  | 'exit-left'
  | 'exit-right';

export type VisualRenderMode = 'anime-cutout' | 'vector-puppet';

export type VectorCharacterPose =
  | 'standing'
  | 'sitting'
  | 'lying-down'
  | 'pointing'
  | 'shocked'
  | 'walking'
  | 'low-angle-feet';

export interface VectorCastMember {
  id: string;
  name: string;
  role: 'hero' | 'friend' | 'rival' | 'authority' | 'crowd';
  skinColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  shirtColor: string;
  pantsColor: string;
  shoeColor: string;
  accessory: AccessoryStyle;
  eyeStyle: EyeStyle;
  outlineColor: string;
}

export interface VectorRoomAsset {
  id: string;
  name: string;
  description: string;
  svgMarkup: string;
  dataUrl: string;
}

export interface VectorScenePlacement {
  castId: string;
  pose: VectorCharacterPose;
  xPercent: number;
  yOffsetPercent?: number;
  scale?: number;
  flip?: boolean;
  talking?: boolean;
  expression?: ExpressionId;
  armAngleDeg?: number;
  headTiltDeg?: number;
  lookAt?: 'center' | 'left' | 'right' | 'prop' | 'speaker' | 'movement';
  lookX?: number;
}

export interface TimelineScene {
  id: string;
  chapterNumber: number;
  chapterTitle: string;
  narration: string;
  expression: ExpressionId;
  backgroundPreset: string;
  backgroundUrl: string;
  spriteUrl: string;
  spriteOpenUrl?: string;
  videoUrl?: string;
  resolutionTag?: AssetResolutionTier;
  actNumber?: number;
  durationSec: number;
  cameraMotion: CameraMotionId;
  characterX: number; // -35 to 35 (% offset)
  characterScale: number; // 0.5 to 1.3
  flipHorizontal: boolean;
  lipSync: boolean;
  audioUrl?: string;
  cameraNote: string;
  powerAura?: boolean;
  pose?: string;
  useVectorArt?: boolean;
  renderMode?: VisualRenderMode;
  vectorPlacements?: VectorScenePlacement[];
  vectorPropId?: string;
  vectorPropSvg?: string;
  vectorRoomSvg?: string;
  visualPrompt?: string;
  mood?: SceneMoodId;
  transitionType?: SceneTransitionId;
  locationId?: string;
  cameraFraming?: 'wide' | 'medium' | 'close-up' | 'over-the-shoulder' | 'low-angle' | 'two-shot' | 'prop-insert';
  propOrCallout?: string;
  sfxCue?: 'whoosh' | 'boom' | 'rain' | 'spark' | 'none';
  characterMotion?: CharacterMotionId;
}

export interface StoryProject {
  title: string;
  protagonistName: string;
  lengthMinutes: number;
  styleId: HandDrawnStyleId;
  narratorPreset: NarratorPresetId;
  subtitleStyle: SubtitleStyleId;
  scenes: TimelineScene[];
  updatedAt: number;
  characterAnchor?: string;
  consistentSeed?: number;
  sfxVolume?: number;
  autoBgmEnabled?: boolean;
  bgmMood?: MusicTrackMoodId;
  bgmVolume?: number;
  cinematicBars?: boolean;
  autoChapterCards?: boolean;
  autoSpeedLines?: boolean;
  autoOutroCard?: boolean;
  thumbnailHookText?: string;
  autoBuildMode?: 'quick' | 'complete-ai';
  visualRenderMode?: VisualRenderMode;
  vectorCast?: VectorCastMember[];
  vectorRooms?: VectorRoomAsset[];
  completeAiPrompt?: string;
  preferredQuality?: AssetResolutionTier;
  rateLimitDelayMs?: number;
  posePack?: Partial<Record<ExpressionId, string>>;
  paperGrainInkContrast?: boolean;
  colorGrade?: ColorGradeId;
}

export interface ExpressionPreset {
  id: ExpressionId;
  label: string;
  shortLabel: string;
  promptDetail: string;
  keyHint: string;
}

export interface BackgroundPreset {
  id: string;
  name: string;
  mood: string;
  category?: 'urban' | 'school' | 'action' | 'fantasy' | 'scifi';
  promptDetail: string;
  starterImage?: string;
  swatches: string[];
}

export interface HandDrawnStylePreset {
  id: HandDrawnStyleId;
  name: string;
  tagline: string;
  strokeWidth: number;
  inkColor: string;
  promptAddendum: string;
  palettePreview: string[];
}

export interface NarratorPreset {
  id: NarratorPresetId;
  label: string;
  description: string;
  pitch: number;
  rate: number;
  openaiVoice: ApiSettings['openaiTtsVoice'];
}
