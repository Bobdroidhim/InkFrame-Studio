import {
  ApiSettings,
  AvatarConfig,
  CameraMotionId,
  ExpressionId,
  OpenRouterModel,
  TimelineScene,
} from '../types/studio';
import {
  estimateSceneDuration,
  FEATURED_OPENROUTER_FREE_MODELS,
  resolveBackgroundUrl,
} from './constants';
import { exportAvatarDataUrl } from './avatarRenderer';
import { exportBackgroundDataUrl } from './backgroundRenderer';

export function isQuotaOrLimitZeroError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /429|limit:\s*0|resource_exhausted|quota|billing|rate[- ]limit|free[- ]tier|exceeded your current/i.test(
    msg
  );
}

/**
 * Smart Free-Tier Routing:
 * Gemini free-tier keys and OpenRouter `:free` models excel at text/JSON script direction,
 * while image-generation endpoints return HTTP 429 / "limit: 0" without paid billing.
 */
export function shouldUseTextOnlyFreeTier(settings: ApiSettings): boolean {
  if (settings.freeBrowserMode || settings.activeImageProvider === 'browser') {
    return true;
  }
  if (settings.activeImageProvider === 'gemini') {
    const imgModel = (settings.geminiImageModel || '').toLowerCase();
    // Free Google AI Studio keys return limit: 0 on Gemini image/preview-image/imagen models
    if (
      !imgModel ||
      imgModel.includes('preview-image') ||
      imgModel.includes('flash-image') ||
      imgModel.includes('imagen')
    ) {
      return true;
    }
  }
  if (settings.activeImageProvider === 'openrouter') {
    const imgModel = (settings.openrouterImageModel || '').trim().toLowerCase();
    const txtModel = (settings.openrouterTextModel || '').trim().toLowerCase();
    if (!imgModel || imgModel.endsWith(':free') || txtModel.endsWith(':free')) {
      return true;
    }
  }
  return false;
}

interface OpenRouterApiModel {
  id: string;
  name?: string;
  description?: string;
  context_length?: number;
  pricing?: {
    prompt?: string;
    completion?: string;
  };
  architecture?: {
    modality?: string;
    output_modalities?: string[];
  };
}

export async function fetchOpenRouterModels(apiKey?: string): Promise<OpenRouterModel[]> {
  const headers: Record<string, string> = {};
  if (apiKey && apiKey.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  const res = await fetch('https://openrouter.ai/api/v1/models', {
    method: 'GET',
    headers,
  });
  if (!res.ok) {
    throw new Error(`OpenRouter model fetch failed (${res.status})`);
  }
  const json = (await res.json()) as { data?: OpenRouterApiModel[] };
  const rawList = Array.isArray(json.data) ? json.data : [];

  const mapped: OpenRouterModel[] = rawList.map((m) => {
    const promptZero = m.pricing?.prompt === '0' || m.pricing?.prompt === '0.0';
    const completionZero = m.pricing?.completion === '0' || m.pricing?.completion === '0.0';
    const isFree = m.id.endsWith(':free') || (promptZero && completionZero);

    const modality = (m.architecture?.modality ?? '').toLowerCase();
    const outMods = (m.architecture?.output_modalities ?? []).map((x) => x.toLowerCase());
    const idLower = m.id.toLowerCase();
    const supportsImage =
      outMods.includes('image') ||
      modality.includes('->image') ||
      idLower.includes('flux') ||
      idLower.includes('imagen') ||
      idLower.includes('image-gen') ||
      idLower.includes('gpt-image') ||
      idLower.includes('gemini-2.5-flash-image') ||
      idLower.includes('gemini-2.0-flash-exp-image');

    return {
      id: m.id,
      name: m.name || m.id,
      isFree,
      supportsImage,
      contextLength: m.context_length,
      description: m.description,
    };
  });

  return mapped.sort((a, b) => {
    const aFeat = FEATURED_OPENROUTER_FREE_MODELS.indexOf(a.id);
    const bFeat = FEATURED_OPENROUTER_FREE_MODELS.indexOf(b.id);
    if (aFeat !== -1 && bFeat !== -1) return aFeat - bFeat;
    if (aFeat !== -1) return -1;
    if (bFeat !== -1) return 1;
    if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
    if (a.supportsImage !== b.supportsImage) return a.supportsImage ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

export async function generateTextWithProvider(
  settings: ApiSettings,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const provider = settings.activeTextProvider;

  if (provider === 'gemini') {
    if (!settings.geminiKey.trim()) {
      throw new Error('Add your Google AI Studio (Gemini) API key in API Keys & Models.');
    }
    const model = settings.geminiTextModel.trim() || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(settings.geminiKey.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.85 },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `Gemini API error (${res.status})`);
    }
    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? '')
        .join('') ?? '';
    if (!text) throw new Error('Gemini returned an empty response.');
    return text;
  }

  if (provider === 'openrouter') {
    if (!settings.openrouterKey.trim()) {
      throw new Error('Add your OpenRouter API key in API Keys & Models.');
    }
    const model = settings.openrouterTextModel.trim() || 'google/gemini-2.0-flash-exp:free';
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.openrouterKey.trim()}`,
        'HTTP-Referer': window.location.origin,
        'X-Title': 'InkFrame Studio',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `OpenRouter API error (${res.status})`);
    }
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error('OpenRouter returned an empty response.');
    return text;
  }

  if (provider === 'openai') {
    if (!settings.openaiKey.trim()) {
      throw new Error('Add your OpenAI API key in API Keys & Models.');
    }
    const model = settings.openaiTextModel.trim() || 'gpt-4o-mini';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.openaiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `OpenAI API error (${res.status})`);
    }
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error('OpenAI returned an empty response.');
    return text;
  }

  if (provider === 'anthropic') {
    if (!settings.anthropicKey.trim()) {
      throw new Error('Add your Anthropic API key in API Keys & Models.');
    }
    const model = settings.anthropicTextModel.trim() || 'claude-3-5-sonnet-20241022';
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': settings.anthropicKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `Anthropic API error (${res.status})`);
    }
    const text = data?.content
      ?.filter((c: { type?: string }) => c.type === 'text')
      .map((c: { text?: string }) => c.text ?? '')
      .join('\n');
    if (!text) throw new Error('Anthropic returned an empty response.');
    return text;
  }

  throw new Error('Select an AI text provider or switch off Free Browser Mode.');
}

export async function generateImageWithProvider(
  settings: ApiSettings,
  prompt: string,
  options: {
    aspectRatio?: '1:1' | '16:9';
    referenceImageDataUrl?: string | null;
  } = {}
): Promise<string> {
  const provider = settings.activeImageProvider;
  const aspectRatio = options.aspectRatio ?? '1:1';

  if (provider === 'gemini') {
    if (!settings.geminiKey.trim()) {
      throw new Error('Add your Google AI Studio (Gemini) API key in API Keys & Models.');
    }
    const model = settings.geminiImageModel.trim() || 'gemini-2.5-flash-image';

    if (model.toLowerCase().startsWith('imagen')) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:predict?key=${encodeURIComponent(settings.geminiKey.trim())}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: { sampleCount: 1, aspectRatio },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || `Imagen API error (${res.status})`);
      }
      const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
      const mime = data?.predictions?.[0]?.mimeType || 'image/png';
      if (!b64) throw new Error('Imagen did not return an image.');
      return `data:${mime};base64,${b64}`;
    }

    const parts: Array<Record<string, unknown>> = [];
    if (options.referenceImageDataUrl) {
      const parsed = parseDataUrl(options.referenceImageDataUrl);
      if (parsed) {
        parts.push({
          inline_data: { mime_type: parsed.mimeType, data: parsed.base64 },
        });
      }
    }
    parts.push({ text: prompt });

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(settings.geminiKey.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `Gemini Image API error (${res.status})`);
    }
    const candidateParts = data?.candidates?.[0]?.content?.parts ?? [];
    const imagePart = candidateParts.find(
      (p: { inlineData?: { data?: string }; inline_data?: { data?: string } }) =>
        p.inlineData?.data || p.inline_data?.data
    );
    const inline = imagePart?.inlineData || imagePart?.inline_data;
    if (!inline?.data) {
      throw new Error('Gemini did not return an image for this model.');
    }
    const mime = inline.mimeType || inline.mime_type || 'image/png';
    return `data:${mime};base64,${inline.data}`;
  }

  if (provider === 'openai') {
    if (!settings.openaiKey.trim()) {
      throw new Error('Add your OpenAI API key in API Keys & Models.');
    }
    const model = settings.openaiImageModel.trim() || 'gpt-image-1';
    const size = aspectRatio === '16:9' ? '1536x1024' : '1024x1024';
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.openaiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        prompt,
        n: 1,
        size: model === 'dall-e-3' && aspectRatio === '16:9' ? '1792x1024' : size,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `OpenAI Image API error (${res.status})`);
    }
    const item = data?.data?.[0];
    if (item?.b64_json) return `data:image/png;base64,${item.b64_json}`;
    if (item?.url) return item.url as string;
    throw new Error('OpenAI returned no image payload.');
  }

  if (provider === 'openrouter') {
    if (!settings.openrouterKey.trim()) {
      throw new Error('Add your OpenRouter API key in API Keys & Models.');
    }
    if (!settings.openrouterImageModel.trim()) {
      throw new Error('Choose an image-capable OpenRouter model in API Keys & Models.');
    }
    const content: Array<Record<string, unknown>> = [{ type: 'text', text: prompt }];
    if (options.referenceImageDataUrl) {
      content.push({
        type: 'image_url',
        image_url: { url: options.referenceImageDataUrl },
      });
    }
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.openrouterKey.trim()}`,
        'HTTP-Referer': window.location.origin,
        'X-Title': 'InkFrame Studio',
      },
      body: JSON.stringify({
        model: settings.openrouterImageModel.trim(),
        modalities: ['image', 'text'],
        messages: [{ role: 'user', content }],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `OpenRouter Image error (${res.status})`);
    }
    const message = data?.choices?.[0]?.message;
    const imgUrl =
      message?.images?.[0]?.image_url?.url ||
      message?.images?.[0]?.url ||
      (Array.isArray(message?.content)
        ? message.content.find((c: { type?: string }) => c.type === 'image_url')?.image_url?.url
        : undefined);
    if (!imgUrl) {
      throw new Error('Selected OpenRouter model did not return an image.');
    }
    return imgUrl as string;
  }

  throw new Error('Switch from Browser Mode to an AI image provider in API Keys & Models.');
}

export async function generateOpenAITTS(
  apiKey: string,
  text: string,
  voice: ApiSettings['openaiTtsVoice'],
  speed: number
): Promise<Blob> {
  if (!apiKey.trim()) {
    throw new Error('Add your OpenAI API key in API Keys & Models to generate MP3 audio.');
  }
  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: 'tts-1',
      input: text.slice(0, 4096),
      voice,
      speed: Math.min(Math.max(speed, 0.5), 2.0),
      response_format: 'mp3',
    }),
  });
  if (!res.ok) {
    let errMsg = `OpenAI TTS error (${res.status})`;
    try {
      const json = await res.json();
      if (json?.error?.message) errMsg = json.error.message;
    } catch {
      // Keep status error
    }
    throw new Error(errMsg);
  }
  return await res.blob();
}

function mapExpressionAlias(raw: string): ExpressionId {
  const v = raw.trim().toLowerCase();
  if (v.includes('god') || v.includes('power') || v.includes('aura') || v.includes('awak')) {
    return 'god-mode';
  }
  if (v.includes('shock') || v.includes('gasp') || v.includes('surpris')) return 'shocked';
  if (v.includes('angr') || v.includes('mad') || v.includes('rage') || v.includes('furi')) {
    return 'angry';
  }
  if (v.includes('sad') || v.includes('worr') || v.includes('fear') || v.includes('nerv')) {
    return 'sad';
  }
  if (v.includes('point') || v.includes('smug') || v.includes('confid') || v.includes('hero')) {
    return 'pointing';
  }
  if (v.includes('talk') || v.includes('speak') || v.includes('narrat')) return 'talking';
  if (v.includes('neutr') || v.includes('calm')) return 'neutral';
  return 'talking';
}

function mapCameraAlias(raw: string, expr: ExpressionId, idx: number): CameraMotionId {
  const v = raw.trim().toLowerCase();
  if (v.includes('shake') || v.includes('impact')) return 'shake';
  if (v.includes('zoom') || v.includes('push')) return 'zoom-in';
  if (v.includes('pan-left') || v.includes('left')) return 'pan-left';
  if (v.includes('pan-right') || v.includes('right')) return 'pan-right';
  if (v.includes('pan')) return idx % 2 === 0 ? 'pan-left' : 'pan-right';
  if (v.includes('static') || v.includes('hold')) return 'static';
  if (expr === 'shocked' || expr === 'angry') return 'shake';
  if (expr === 'god-mode') return 'zoom-in';
  const fallback: CameraMotionId[] = ['zoom-in', 'pan-left', 'shake', 'pan-right', 'static'];
  return fallback[idx % fallback.length];
}

function mapBackgroundAlias(raw: string): string {
  const v = raw.trim().toLowerCase();
  if (v.includes('celest') || v.includes('heaven') || v.includes('divine')) {
    return 'celestial-realm';
  }
  if (v.includes('hall') || v.includes('locker') || v.includes('school')) {
    return 'highschool-hallway';
  }
  if (v.includes('suburb') || v.includes('street') || v.includes('neighb') || v.includes('house')) {
    return 'suburban-street';
  }
  if (v.includes('storm') || v.includes('rain') || v.includes('lightn') || v.includes('thunder')) {
    return 'stormy-sky';
  }
  if (v.includes('class') || v.includes('desk')) return 'abandoned-classroom';
  if (v.includes('train') || v.includes('station') || v.includes('platform')) return 'train-station';
  if (v.includes('cliff') || v.includes('mount') || v.includes('valley')) return 'cliff-overlook';
  if (v.includes('void') || v.includes('cosmic') || v.includes('space')) return 'cosmic-void';
  return 'night-rooftop';
}

export function buildLocalStoryBlueprint(
  title: string,
  protagonist: string,
  lengthMinutes: 1 | 5 | 10 | 20,
  avatarConfig: AvatarConfig
): TimelineScene[] {
  const cleanTitle = title.trim() || 'What If You Were a God, But Raised by Humans?';
  const name = protagonist.trim() || 'Kai';
  const sceneCount =
    lengthMinutes === 1 ? 4 : lengthMinutes === 5 ? 6 : lengthMinutes === 10 ? 7 : 8;

  const beats: Array<{
    chapterTitle: string;
    expression: ExpressionId;
    bg: string;
    camera: CameraMotionId;
    cameraNote: string;
    pose: string;
    powerAura?: boolean;
    text: string;
  }> = [
    {
      chapterTitle: 'The Quiet Beginning',
      expression: 'neutral',
      bg: 'suburban-street',
      camera: 'zoom-in',
      cameraNote: 'Slow Push-In establishing ordinary life',
      pose: 'Calm waist-up stance',
      text: `You grow up believing you are completely ordinary. Every morning starts the same way—creaking stairs, cold cereal, and the hum of power lines outside your window. Your parents call you ${name}, and neither notices that every streetlamp flickers brighter whenever you pass underneath.`,
    },
    {
      chapterTitle: 'The First Slip',
      expression: 'shocked',
      bg: 'highschool-hallway',
      camera: 'shake',
      cameraNote: 'Impact Shake when time stops',
      pose: 'Wide eyes, tense raised shoulders',
      text: `It happens on a Tuesday between third and fourth period. Someone shoves your shoulder near locker 104, and for half a second, you forget to hold back. You blink—and the entire hallway freezes dead silent. Even dust hanging in the sunbeam stops falling.`,
    },
    {
      chapterTitle: 'The Rooftop Question',
      expression: 'talking',
      bg: 'night-rooftop',
      camera: 'pan-left',
      cameraNote: 'Dramatic Pan across moonlit skyline',
      pose: 'Explaining with raised hand',
      text: `That night you climb the rusted stairs to the school rooftop just to breathe. You whisper the question out loud into the cold wind: "${cleanTitle}" Below you, the city blinks back like a game board waiting for its first move.`,
    },
    {
      chapterTitle: 'Weight of the Secret',
      expression: 'sad',
      bg: 'suburban-street',
      camera: 'pan-right',
      cameraNote: 'Soft drift showing isolation',
      pose: 'Worried brow, slumped shoulders',
      text: `Power isn't exciting at first—it's terrifyingly lonely. You sit at the kitchen table smiling through your mom's stories, knowing a single careless exhale could rewrite the sky above your neighborhood.`,
    },
    {
      chapterTitle: 'The Breaking Point',
      expression: 'angry',
      bg: 'stormy-sky',
      camera: 'shake',
      cameraNote: 'Impact Shake on lightning crack',
      pose: 'Grit teeth, intense glare',
      text: `Then the sirens wail across town and the clouds tear open over the ridge. You tell yourself to stay hidden—until you hear your dad's voice shouting over the static. Something snaps inside your chest, and you stop holding back.`,
    },
    {
      chapterTitle: 'God-Mode Awakening',
      expression: 'god-mode',
      bg: 'celestial-realm',
      camera: 'zoom-in',
      cameraNote: 'Slow Push-In onto glowing gold eyes',
      pose: 'Power-Up stance with energy aura',
      powerAura: true,
      text: `Rain freezes three inches above your hair. Your eyes ignite solid gold, and one silent shockwave splits the clouds into a celestial sky. You step off the edge of the rooftop—and the air locks solid beneath your shoes.`,
    },
    {
      chapterTitle: 'The Rule You Make',
      expression: 'pointing',
      bg: 'night-rooftop',
      camera: 'static',
      cameraNote: 'Heroic pointing frame hold',
      pose: 'Smug confident finger point',
      text: `By sunrise the world knows something impossible stood above the skyline. Governments panic and satellites trace empty air. You simply point back toward one quiet house where two people left the porch light on for you.`,
    },
    {
      chapterTitle: 'Tomorrow Still Matters',
      expression: 'neutral',
      bg: 'celestial-realm',
      camera: 'zoom-in',
      cameraNote: 'Calm Slow Push-In to outro card',
      pose: 'Grounded calm smile',
      text: `The hardest part of being a god raised by humans isn't controlling the lightning. It's choosing to walk downstairs, wipe your shoes on the mat, and sit at breakfast like tomorrow still matters.`,
    },
  ];

  const bgCache = new Map<string, string>();
  return beats.slice(0, sceneCount).map((beat, idx) => {
    const isGod = beat.expression === 'god-mode' || Boolean(beat.powerAura);
    const baseSprite = exportAvatarDataUrl(
      { ...avatarConfig, expression: beat.expression, backgroundMode: 'transparent' },
      768,
      { mouthShape: beat.expression === 'angry' ? 'grit-teeth' : 'closed', powerAura: isGod }
    );
    const openSprite = exportAvatarDataUrl(
      { ...avatarConfig, expression: beat.expression, backgroundMode: 'transparent' },
      768,
      {
        mouthShape: beat.expression === 'shocked' ? 'shocked-o' : 'wide-talk',
        powerAura: isGod,
      }
    );
    if (!bgCache.has(beat.bg)) {
      bgCache.set(beat.bg, exportBackgroundDataUrl(beat.bg, 640, 360) || resolveBackgroundUrl(beat.bg));
    }
    return {
      id: `scene-${Date.now()}-${idx}`,
      chapterNumber: idx + 1,
      chapterTitle: beat.chapterTitle,
      narration: beat.text,
      expression: beat.expression,
      backgroundPreset: beat.bg,
      backgroundUrl: bgCache.get(beat.bg) || resolveBackgroundUrl(beat.bg),
      spriteUrl: baseSprite,
      spriteOpenUrl: openSprite,
      durationSec: estimateSceneDuration(beat.text),
      cameraMotion: beat.camera,
      characterX: idx % 2 === 0 ? 0 : idx % 3 === 0 ? -8 : 8,
      characterScale: isGod ? 1.02 : 0.94,
      flipHorizontal: idx % 3 === 1,
      lipSync: true,
      cameraNote: beat.cameraNote,
      powerAura: isGod,
      pose: beat.pose,
      useVectorArt: true,
    };
  });
}

export function extractScenesFromAIResponse(
  raw: string,
  avatarConfig: AvatarConfig
): TimelineScene[] {
  const trimmed = raw.trim();
  const jsonMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = jsonMatch ? jsonMatch[1].trim() : trimmed;
  const bgCache = new Map<string, string>();

  const makeScene = (
    idx: number,
    chapterTitle: string,
    narration: string,
    expr: ExpressionId,
    bgPreset: string,
    cameraMotion: CameraMotionId,
    cameraNote: string,
    pose?: string,
    powerAura?: boolean
  ): TimelineScene => {
    const isGod = expr === 'god-mode' || Boolean(powerAura);
    const resolvedBg = mapBackgroundAlias(bgPreset);
    const baseSprite = exportAvatarDataUrl(
      { ...avatarConfig, expression: expr, backgroundMode: 'transparent' },
      768,
      { mouthShape: expr === 'angry' ? 'grit-teeth' : 'closed', powerAura: isGod }
    );
    const openSprite = exportAvatarDataUrl(
      { ...avatarConfig, expression: expr, backgroundMode: 'transparent' },
      768,
      { mouthShape: expr === 'shocked' ? 'shocked-o' : 'wide-talk', powerAura: isGod }
    );
    if (!bgCache.has(resolvedBg)) {
      bgCache.set(
        resolvedBg,
        exportBackgroundDataUrl(resolvedBg, 640, 360) || resolveBackgroundUrl(resolvedBg)
      );
    }
    return {
      id: `scene-${Date.now()}-${idx}`,
      chapterNumber: idx + 1,
      chapterTitle,
      narration,
      expression: expr,
      backgroundPreset: resolvedBg,
      backgroundUrl: bgCache.get(resolvedBg) || resolveBackgroundUrl(resolvedBg),
      spriteUrl: baseSprite,
      spriteOpenUrl: openSprite,
      durationSec: estimateSceneDuration(narration),
      cameraMotion,
      characterX: idx % 2 === 0 ? 0 : idx % 3 === 0 ? -6 : 6,
      characterScale: isGod ? 1.02 : 0.94,
      flipHorizontal: idx % 4 === 2,
      lipSync: true,
      cameraNote,
      pose,
      powerAura: isGod,
      useVectorArt: true,
    };
  };

  const tryParseArray = (str: string): TimelineScene[] | null => {
    try {
      const parsed = JSON.parse(str);
      const arr = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.scenes)
        ? parsed.scenes
        : null;
      if (!arr) return null;
      return arr
        .filter((item: Record<string, unknown>) => item && typeof item.narration === 'string')
        .map((item: Record<string, unknown>, idx: number) => {
          const expr = mapExpressionAlias(String(item.emotion ?? item.expression ?? 'talking'));
          const powerAura =
            Boolean(item.powerAura) ||
            expr === 'god-mode' ||
            /god[- ]?mode|gold eyes|aura/i.test(String(item.emotion ?? item.pose ?? ''));
          const cam = mapCameraAlias(
            String(item.cameraEffect ?? item.cameraMotion ?? ''),
            expr,
            idx
          );
          const bg = String(item.backgroundType ?? item.backgroundPreset ?? 'night-rooftop');
          const pose = item.pose ? String(item.pose) : undefined;
          return makeScene(
            idx,
            String(item.chapterTitle ?? `Chapter ${idx + 1}`),
            String(item.narration ?? ''),
            powerAura ? 'god-mode' : expr,
            bg,
            cam,
            String(item.cameraNote ?? item.cameraEffect ?? 'Dynamic 2D framing'),
            pose,
            powerAura
          );
        });
    } catch {
      return null;
    }
  };

  const direct = tryParseArray(candidate);
  if (direct && direct.length > 0) return direct;

  const start = candidate.indexOf('[');
  const end = candidate.lastIndexOf(']');
  if (start !== -1 && end > start) {
    const sliced = tryParseArray(candidate.slice(start, end + 1));
    if (sliced && sliced.length > 0) return sliced;
  }

  const paragraphs = trimmed
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 20);
  const cycleBg = [
    'suburban-street',
    'highschool-hallway',
    'night-rooftop',
    'stormy-sky',
    'celestial-realm',
  ];
  const cycleExpr: ExpressionId[] = [
    'neutral',
    'shocked',
    'talking',
    'sad',
    'angry',
    'god-mode',
    'pointing',
  ];
  return paragraphs.slice(0, 10).map((text, idx) => {
    const expr = cycleExpr[idx % cycleExpr.length];
    return makeScene(
      idx,
      `Scene ${idx + 1}`,
      text,
      expr,
      cycleBg[idx % cycleBg.length],
      mapCameraAlias('', expr, idx),
      'Auto-matched camera motion',
      undefined,
      expr === 'god-mode'
    );
  });
}
