export type StudioMode =
  | 'beginner'
  | 'character'
  | 'backgrounds'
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
  | 'god-mode';

export type SpriteBackgroundMode = 'chroma' | 'transparent' | 'dark-sky';

export type HandDrawnStyleId = 'ifnation' | 'webcomic' | 'flash';

export type CameraMotionId =
  | 'static'
  | 'zoom-in'
  | 'shake'
  | 'pan-left'
  | 'pan-right';

export type SubtitleStyleId = 'youtube' | 'minimal' | 'comic';

export type NarratorPresetId =
  | 'storyteller'
  | 'energetic'
  | 'cinematic'
  | 'dramatic';

export type TextProvider = 'browser' | 'gemini' | 'openrouter' | 'openai' | 'anthropic';
export type ImageProvider = 'browser' | 'gemini' | 'openrouter' | 'openai';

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
  openrouterKey: string;
  openrouterTextModel: string;
  openrouterImageModel: string;
  openaiKey: string;
  openaiTextModel: string;
  openaiImageModel: string;
  openaiTtsVoice: 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer';
  anthropicKey: string;
  anthropicTextModel: string;
  activeTextProvider: TextProvider;
  activeImageProvider: ImageProvider;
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
  source: 'starter' | 'canvas' | 'ai';
  createdAt: number;
}

export type MouthShapeId = 'closed' | 'half-open' | 'wide-talk' | 'grit-teeth' | 'shocked-o';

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
}

export interface StoryProject {
  title: string;
  protagonistName: string;
  lengthMinutes: 1 | 5 | 10 | 20;
  styleId: HandDrawnStyleId;
  narratorPreset: NarratorPresetId;
  subtitleStyle: SubtitleStyleId;
  scenes: TimelineScene[];
  updatedAt: number;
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
