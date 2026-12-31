import {
  ApiSettings,
  AssetResolutionTier,
  AvatarConfig,
  CameraMotionId,
  ExpressionId,
  MusicTrackMoodId,
  NarratorPresetId,
  OpenRouterModel,
  SceneMoodId,
  SceneTransitionId,
  TimelineScene,
} from '../types/studio';
import {
  BACKGROUND_PRESETS,
  buildRandomAvatarConfig,
  estimateSceneDuration,
  EXPRESSION_PRESETS,
  FEATURED_OPENROUTER_FREE_MODELS,
  resolveBackgroundUrl,
} from './constants';
import {
  buildCharacterAnchor,
  CLEAN_2D_NEGATIVE_PROMPT,
  computeStorySeed,
} from './animeImageEngine';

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
    const model = settings.openrouterTextModel.trim() || 'meta-llama/llama-3.3-70b-instruct:free';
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
    resolutionTier?: AssetResolutionTier;
    negativePrompt?: string;
    seed?: number;
  } = {}
): Promise<string> {
  const provider = settings.activeImageProvider;
  const aspectRatio = options.aspectRatio ?? '1:1';
  const tier = options.resolutionTier ?? '1080p';
  const negativePrompt = options.negativePrompt ?? CLEAN_2D_NEGATIVE_PROMPT;
  const promptWithAvoid = negativePrompt
    ? `${prompt}. Avoid: ${negativePrompt}`
    : prompt;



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
          instances: [{ prompt: promptWithAvoid }],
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
    parts.push({ text: promptWithAvoid });

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(settings.geminiKey.trim())}`;
    const generationConfig: Record<string, unknown> = {
      responseModalities: ['IMAGE', 'TEXT'],
    };
    if (model.toLowerCase().includes('nano-banana-3') || model.toLowerCase().includes('pro-image')) {
      generationConfig.imageConfig = {
        aspectRatio,
        imageSize: tier === '4k' ? '4K' : tier === '1080p' ? '2K' : '1K',
      };
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig,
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
        prompt: promptWithAvoid,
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
    const content: Array<Record<string, unknown>> = [{ type: 'text', text: promptWithAvoid }];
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

  if (provider === 'fal') {
    if (!settings.falKey.trim()) {
      throw new Error('Add your Fal.ai API key in Account & API Vault.');
    }
    const model = settings.falImageModel.trim() || 'fal-ai/flux-pro/v1.1-ultra';
    const res = await fetch(`https://fal.run/${model}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Key ${settings.falKey.trim()}`,
      },
      body: JSON.stringify({
        prompt,
        negative_prompt: negativePrompt,
        ...(typeof options.seed === 'number' ? { seed: options.seed } : {}),
        aspect_ratio: aspectRatio === '16:9' ? '16:9' : '1:1',
        output_format: 'png',
        raw: tier === '4k',
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.detail || data?.message || `Fal.ai Image error (${res.status})`);
    }
    const url = data?.images?.[0]?.url || data?.image?.url;
    if (!url) throw new Error('Fal.ai did not return an image URL.');
    return url as string;
  }

  throw new Error('Switch from Browser Mode to an AI image provider in API Keys & Models.');
}

async function pollUntil<T>(
  fn: () => Promise<{ done: boolean; value?: T; error?: string }>,
  maxAttempts = 45,
  intervalMs = 3000
): Promise<T> {
  for (let i = 0; i < maxAttempts; i++) {
    const step = await fn();
    if (step.done) {
      if (step.error) throw new Error(step.error);
      if (step.value !== undefined) return step.value;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error('Video generation timed out while waiting for provider queue.');
}

/**
 * Generates a real AI video clip (.mp4) using connected paid video providers
 * (Fal Kling/Veo, Google Veo, Runway Gen-4 Turbo, or Luma Ray-2).
 */
export async function generateVideoClipWithProvider(
  settings: ApiSettings,
  prompt: string,
  options: {
    imageUrl?: string;
    durationSec?: number;
  } = {}
): Promise<string> {
  const provider = settings.activeVideoProvider;
  if (!provider || provider === 'none') {
    throw new Error('Select a paid AI video generator in Account & API Vault first.');
  }

  if (provider === 'fal') {
    if (!settings.falKey.trim()) {
      throw new Error('Add your Fal.ai key in Account & API Vault.');
    }
    const model = settings.falVideoModel.trim() || 'fal-ai/kling-video/v2/master/text-to-video';
    const payload: Record<string, unknown> = {
      prompt,
      aspect_ratio: '16:9',
      duration: options.durationSec && options.durationSec >= 8 ? '10' : '5',
    };
    if (options.imageUrl && options.imageUrl.startsWith('http') && model.includes('image')) {
      payload.image_url = options.imageUrl;
    }
    const submit = await fetch(`https://queue.fal.run/${model}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Key ${settings.falKey.trim()}`,
      },
      body: JSON.stringify(payload),
    });
    const queueData = await submit.json();
    if (!submit.ok) {
      throw new Error(queueData?.detail || `Fal Video submit failed (${submit.status})`);
    }
    const directUrl = queueData?.video?.url;
    if (directUrl) return directUrl as string;

    const statusUrl = queueData?.status_url as string | undefined;
    const responseUrl = queueData?.response_url as string | undefined;
    if (!statusUrl || !responseUrl) {
      throw new Error('Fal.ai queue did not return status URLs.');
    }
    await pollUntil(async () => {
      const st = await fetch(statusUrl, {
        headers: { Authorization: `Key ${settings.falKey.trim()}` },
      });
      const stJson = await st.json();
      if (stJson?.status === 'COMPLETED') return { done: true, value: true };
      if (stJson?.status === 'FAILED') {
        return { done: true, error: stJson?.error || 'Fal video generation failed.' };
      }
      return { done: false };
    });
    const finalRes = await fetch(responseUrl, {
      headers: { Authorization: `Key ${settings.falKey.trim()}` },
    });
    const finalJson = await finalRes.json();
    const videoUrl = finalJson?.video?.url || finalJson?.data?.video?.url;
    if (!videoUrl) throw new Error('Fal.ai returned no video URL.');
    return videoUrl as string;
  }

  if (provider === 'gemini-veo') {
    if (!settings.geminiKey.trim()) {
      throw new Error('Add your Google AI Studio (Gemini) key in Account & API Vault.');
    }
    const key = settings.geminiKey.trim();
    const submit = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/veo-2.0-generate-001:predictLongRunning?key=${encodeURIComponent(
        key
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: { aspectRatio: '16:9', personGeneration: 'allow_adult' },
        }),
      }
    );
    const op = await submit.json();
    if (!submit.ok) {
      throw new Error(op?.error?.message || `Google Veo API error (${submit.status})`);
    }
    const opName = op?.name as string | undefined;
    if (!opName) throw new Error('Veo did not return a long-running operation name.');

    return await pollUntil(async () => {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/${opName}?key=${encodeURIComponent(key)}`
      );
      const json = await res.json();
      if (json?.error) return { done: true, error: json.error.message || 'Veo failed.' };
      if (json?.done) {
        const uri =
          json?.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri ||
          json?.response?.predictions?.[0]?.videoUri;
        if (!uri) return { done: true, error: 'Veo completed without a video URI.' };
        const downloadUrl = uri.includes('?') ? `${uri}&key=${encodeURIComponent(key)}` : `${uri}?key=${encodeURIComponent(key)}`;
        return { done: true, value: downloadUrl };
      }
      return { done: false };
    });
  }

  if (provider === 'runway') {
    if (!settings.runwayKey.trim()) {
      throw new Error('Add your Runway Gen-4 API key in Account & API Vault.');
    }
    const submit = await fetch('https://api.dev.runwayml.com/v1/image_to_video', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.runwayKey.trim()}`,
        'X-Runway-Version': '2024-11-06',
      },
      body: JSON.stringify({
        model: settings.runwayVideoModel || 'gen4_turbo',
        promptText: prompt.slice(0, 1000),
        promptImage: options.imageUrl || undefined,
        ratio: '1280:720',
        duration: 5,
      }),
    });
    const task = await submit.json();
    if (!submit.ok) {
      throw new Error(task?.error || `Runway API error (${submit.status})`);
    }
    const taskId = task?.id as string;
    if (!taskId) throw new Error('Runway did not return a task ID.');
    return await pollUntil(async () => {
      const res = await fetch(`https://api.dev.runwayml.com/v1/tasks/${taskId}`, {
        headers: {
          Authorization: `Bearer ${settings.runwayKey.trim()}`,
          'X-Runway-Version': '2024-11-06',
        },
      });
      const data = await res.json();
      if (data?.status === 'SUCCEEDED' && data?.output?.[0]) {
        return { done: true, value: String(data.output[0]) };
      }
      if (data?.status === 'FAILED') {
        return { done: true, error: data?.failure || 'Runway generation failed.' };
      }
      return { done: false };
    });
  }

  if (provider === 'luma') {
    if (!settings.lumaKey.trim()) {
      throw new Error('Add your Luma Dream Machine API key in Account & API Vault.');
    }
    const submit = await fetch('https://api.lumalabs.ai/dream-machine/v1/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.lumaKey.trim()}`,
      },
      body: JSON.stringify({
        model: settings.lumaVideoModel || 'ray-2',
        prompt,
        aspect_ratio: '16:9',
        resolution: '1080p',
      }),
    });
    const gen = await submit.json();
    if (!submit.ok) {
      throw new Error(gen?.detail || `Luma API error (${submit.status})`);
    }
    const genId = gen?.id as string;
    if (!genId) throw new Error('Luma did not return a generation ID.');
    return await pollUntil(async () => {
      const res = await fetch(`https://api.lumalabs.ai/dream-machine/v1/generations/${genId}`, {
        headers: { Authorization: `Bearer ${settings.lumaKey.trim()}` },
      });
      const data = await res.json();
      if (data?.state === 'completed' && data?.assets?.video) {
        return { done: true, value: String(data.assets.video) };
      }
      if (data?.state === 'failed') {
        return { done: true, error: data?.failure_reason || 'Luma generation failed.' };
      }
      return { done: false };
    });
  }

  throw new Error('Unsupported video generator.');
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
  if (v.includes('crash') || v.includes('punch') || v.includes('snap')) return 'crash-zoom';
  if (v.includes('shake') || v.includes('impact')) return 'shake';
  if (v.includes('pull') || v.includes('out') || v.includes('reveal')) return 'pull-out';
  if (v.includes('zoom') || v.includes('push') || v.includes('in')) return 'zoom-in';
  if (v.includes('pan-left') || v.includes('left')) return 'pan-left';
  if (v.includes('pan-right') || v.includes('right')) return 'pan-right';
  if (v.includes('pan')) return idx % 2 === 0 ? 'pan-left' : 'pan-right';
  if (v.includes('static') || v.includes('hold')) return 'static';
  if (expr === 'shocked') return 'crash-zoom';
  if (expr === 'angry') return 'shake';
  if (expr === 'god-mode') return 'pull-out';
  const fallback: CameraMotionId[] = ['zoom-in', 'pan-left', 'crash-zoom', 'pull-out', 'shake', 'pan-right'];
  return fallback[idx % fallback.length];
}

function mapMoodAlias(raw: string, expr: ExpressionId, bg: string): SceneMoodId {
  const v = raw.trim().toLowerCase();
  if (v.includes('storm') || v.includes('thunder') || v.includes('lightn')) return 'storm';
  if (v.includes('rain')) return 'rain';
  if (v.includes('ember') || v.includes('fire') || v.includes('spark')) return 'embers';
  if (v.includes('power') || v.includes('aura') || v.includes('god')) return 'power';
  if (v.includes('calm') || v.includes('quiet') || v.includes('soft')) return 'calm';
  if (v.includes('dramat') || v.includes('dark') || v.includes('tense')) return 'dramatic';
  if (expr === 'god-mode') return 'power';
  if (expr === 'angry') return 'embers';
  if (bg === 'stormy-sky') return 'storm';
  if (bg === 'night-rooftop' || bg === 'train-station') return 'rain';
  if (bg === 'celestial-realm' || bg === 'cosmic-void') return 'power';
  if (bg === 'suburban-street') return 'calm';
  return 'dramatic';
}

function mapTransitionAlias(
  raw: string,
  camera: CameraMotionId,
  expr: ExpressionId
): SceneTransitionId {
  const v = raw.trim().toLowerCase();
  if (v.includes('wipe') || v.includes('panel') || v.includes('slash') || v.includes('slide')) {
    return 'panel-wipe';
  }
  if (v.includes('through') || v.includes('plunge') || v.includes('warp')) {
    return 'zoom-through';
  }
  if (v.includes('red')) return 'flash-red';
  if (v.includes('white') || v.includes('flash')) return 'flash-white';
  if (v.includes('cut')) return 'cut';
  if (v.includes('fade') || v.includes('cross')) return 'crossfade';
  if (camera === 'crash-zoom') return 'panel-wipe';
  if (expr === 'angry') return 'flash-red';
  if (expr === 'god-mode' || camera === 'shake') return 'flash-white';
  return 'crossfade';
}

function mapBackgroundAlias(raw: string): string {
  const v = raw.trim().toLowerCase();
  if (v.includes('cyber') || v.includes('neon') || v.includes('alley')) return 'cyber-alley';
  if (v.includes('crater') || v.includes('arena') || v.includes('ruin')) return 'shattered-arena';
  if (v.includes('orbit') || v.includes('station') && v.includes('space')) return 'orbital-station';
  if (v.includes('shrine') || v.includes('torii') || v.includes('bamboo')) return 'ancient-shrine';
  if (v.includes('penthouse') || v.includes('skyscraper')) return 'penthouse-glass';
  if (v.includes('hospital') || v.includes('ward') || v.includes('clinic')) return 'hospital-corridor';
  if (v.includes('throne') || v.includes('cathedral') || v.includes('gothic')) return 'throne-cathedral';
  if (v.includes('holo') || v.includes('command') || v.includes('core') || v.includes('bunker')) return 'holo-command';
  if (v.includes('bridge') || v.includes('highway')) return 'bridge-highway';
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
  if (v.includes('train') || v.includes('platform')) return 'train-station';
  if (v.includes('cliff') || v.includes('mount') || v.includes('valley')) return 'cliff-overlook';
  if (v.includes('void') || v.includes('cosmic') || v.includes('space')) return 'cosmic-void';
  return 'night-rooftop';
}

export interface CompleteStoryDesign {
  title: string;
  protagonistName: string;
  avatarConfig: AvatarConfig;
  characterAnchor: string;
  bgmMood: MusicTrackMoodId;
  narratorPreset: NarratorPresetId;
}

export async function deriveStoryDesignFromPrompt(
  rawPrompt: string,
  settings: ApiSettings,
  baseAvatar: AvatarConfig
): Promise<CompleteStoryDesign> {
  const cleanPrompt = rawPrompt.trim() || 'What If You Were a God, But Raised by Humans?';
  const isAiText = !settings.freeBrowserMode && settings.activeTextProvider !== 'browser';

  if (isAiText) {
    try {
      const sys = `Return ONLY valid JSON: {"title":"punchy YouTube hook title","protagonistName":"single short name","characterAnchor":"rich visual description of protagonist clothing, hair, eyes, and vibe","bgmMood":"dark-piano"|"epic-synth"|"lofi-mystery","narratorPreset":"storyteller"|"energetic"|"cinematic"|"dramatic"}.`;
      const raw = await generateTextWithProvider(settings, sys, `Story concept: ${cleanPrompt}`);
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Partial<CompleteStoryDesign>;
        const randomAvatar = buildRandomAvatarConfig(baseAvatar);
        const name = String(parsed.protagonistName || 'Kai').trim();
        return {
          title: String(parsed.title || cleanPrompt.slice(0, 72)).trim(),
          protagonistName: name,
          avatarConfig: randomAvatar,
          characterAnchor:
            String(parsed.characterAnchor || '').trim() || buildCharacterAnchor(randomAvatar, name),
          bgmMood:
            parsed.bgmMood === 'epic-synth' || parsed.bgmMood === 'lofi-mystery'
              ? parsed.bgmMood
              : 'dark-piano',
          narratorPreset:
            parsed.narratorPreset === 'energetic' ||
            parsed.narratorPreset === 'cinematic' ||
            parsed.narratorPreset === 'dramatic'
              ? parsed.narratorPreset
              : 'storyteller',
        };
      }
    } catch {
      // Fall back smoothly to deterministic local prompt extraction
    }
  }

  const lower = cleanPrompt.toLowerCase();
  const nextAvatar = buildRandomAvatarConfig(baseAvatar);
  if (lower.includes('cyber') || lower.includes('sci-fi') || lower.includes('space')) {
    nextAvatar.outfitStyle = 'jacket';
    nextAvatar.eyeColor = '#0f766e';
  } else if (lower.includes('king') || lower.includes('knight') || lower.includes('fantasy')) {
    nextAvatar.outfitStyle = 'coat';
    nextAvatar.eyeColor = '#d97706';
  }
  const nameMatch = cleanPrompt.match(/(?:named|called|hero)\s+([A-Z][a-z]{2,14})/);
  const name = nameMatch?.[1] || 'Kai';
  const shortTitle =
    cleanPrompt.length <= 78 ? cleanPrompt : `${cleanPrompt.slice(0, 72).replace(/\s+\S*$/, '')}...`;

  return {
    title: shortTitle,
    protagonistName: name,
    avatarConfig: nextAvatar,
    characterAnchor: buildCharacterAnchor(nextAvatar, name),
    bgmMood:
      lower.includes('war') || lower.includes('battle') || lower.includes('cyber')
        ? 'epic-synth'
        : lower.includes('mystery') || lower.includes('school')
        ? 'lofi-mystery'
        : 'dark-piano',
    narratorPreset: lower.includes('horror') || lower.includes('dark') ? 'dramatic' : 'storyteller',
  };
}

export function buildLocalStoryBlueprint(
  title: string,
  protagonist: string,
  lengthMinutes: number,
  avatarConfig: AvatarConfig,
  customAnchor?: string,
  seedOverride?: number,
  customPrompt?: string
): TimelineScene[] {
  const cleanTitle = title.trim() || 'What If You Were a God, But Raised by Humans?';
  const name = protagonist.trim() || 'Kai';
  const anchor = customAnchor?.trim() || buildCharacterAnchor(avatarConfig, name);
  const seed = seedOverride ?? computeStorySeed(`${cleanTitle}-${name}`);
  const clampedMin = Math.max(1, Math.min(180, lengthMinutes || 5));

  // Scale scene count & beat pacing cleanly from 1 min up to 80+ mins
  const targetScenes =
    clampedMin <= 1
      ? 8
      : clampedMin <= 5
      ? 12
      : clampedMin <= 10
      ? 20
      : clampedMin <= 20
      ? 32
      : clampedMin <= 30
      ? 42
      : clampedMin <= 60
      ? 64
      : 78;
  const targetTotalSec = clampedMin * 60;
  const avgSecPerScene = Math.max(5.5, targetTotalSec / targetScenes);
  const promptFlavor = (customPrompt || '').trim();

  const beats: Array<{
    chapterTitle: string;
    expression: ExpressionId;
    bg: string;
    camera: CameraMotionId;
    mood: SceneMoodId;
    transition: SceneTransitionId;
    cameraNote: string;
    visualPrompt: string;
    powerAura?: boolean;
    text: string;
  }> = [
    {
      chapterTitle: 'The Ordinary Lie',
      expression: avatarConfig.expression || 'neutral',
      bg: 'suburban-street',
      camera: 'zoom-in',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Slow Push-In establishing dusk atmosphere',
      visualPrompt: `walking alone down a quiet dusk street beneath glowing power lines, streetlamps flaring faintly brighter as he passes, moody low-angle wide shot`,
      text: `You grow up believing you are completely ordinary. Every morning looks identical—cold air, buzzing power lines, and a town that never asks questions. They call you ${name}, and nobody notices the streetlamps burning brighter whenever you walk past.`,
    },
    {
      chapterTitle: 'Something Is Wrong',
      expression: 'sad',
      bg: 'highschool-hallway',
      camera: 'pan-right',
      mood: 'dramatic',
      transition: 'crossfade',
      cameraNote: 'Cinematic pan through empty golden hallway',
      visualPrompt: `standing quietly near blue school lockers bathed in harsh diagonal late-afternoon sunlight, casting an abnormally long shadow, solitary side-profile`,
      text: `Still, deep down, you feel a quiet crack beneath the surface. Every time your pulse spikes, the glass in your bedroom hums. You spend eighteen years pretending not to hear it.`,
    },
    {
      chapterTitle: 'The First Slip',
      expression: 'shocked',
      bg: 'highschool-hallway',
      camera: 'crash-zoom',
      mood: 'dramatic',
      transition: 'flash-white',
      cameraNote: 'Viral Crash-Zoom + white impact flash as time freezes',
      visualPrompt: `extreme close-up eyes wide in shock as floating dust particles and shattered locker papers freeze motionless in mid-air around him, dramatic speed lines`,
      text: `It happens on a Tuesday between third and fourth period. Someone slams your shoulder into locker 104—and for half a second, you forget to hold back. You blink, and the entire hallway freezes dead silent.`,
    },
    {
      chapterTitle: 'A Frozen World',
      expression: 'neutral',
      bg: 'abandoned-classroom',
      camera: 'pull-out',
      mood: 'calm',
      transition: 'panel-wipe',
      cameraNote: 'Comic Panel Wipe + Dramatic Pull-Out revealing frozen dust',
      visualPrompt: `standing in the center of a silent sunset classroom, floating chalk dust suspended in glowing orange rays, hair gently lifted by static energy`,
      text: `Even dust drifting through the window beam hangs motionless in the air. Your heart hammers against your ribs. Because for the first time in your life, you realize you weren't born like them.`,
    },
    {
      chapterTitle: 'The Rooftop Question',
      expression: 'talking',
      bg: 'night-rooftop',
      camera: 'pan-left',
      mood: 'rain',
      transition: 'crossfade',
      cameraNote: 'Cinematic Pan across rain-soaked skyline',
      visualPrompt: `leaning against a wet chain-link fence on a dark school rooftop at night overlooking dazzling neon city lights, rain falling, scarf whipping in wind`,
      text: `That night you climb to the rooftop just to breathe. Cold rain stings your face as you whisper the question into the dark: "${promptFlavor || cleanTitle}" Below you, a million windows blink back like eyes.`,
    },
    {
      chapterTitle: 'Neon Shadows',
      expression: 'talking',
      bg: 'cyber-alley',
      camera: 'pan-right',
      mood: 'rain',
      transition: 'panel-wipe',
      cameraNote: 'Tracking pan through rain-soaked neon backstreet',
      visualPrompt: `walking through a narrow rain-slicked neon alley reflecting pink and cyan signs, collar raised, tense watchful glance over shoulder`,
      text: `Down in the lower district, rain turns neon signs into liquid knives on wet asphalt. Every reflection shows someone standing behind you—until you turn around and only steam fills the alley.`,
    },
    {
      chapterTitle: 'The Warning',
      expression: 'shocked',
      bg: 'train-station',
      camera: 'crash-zoom',
      mood: 'rain',
      transition: 'panel-wipe',
      cameraNote: 'Panel Wipe + Crash-Zoom punch-in on midnight platform',
      visualPrompt: `standing on a gleaming rain-slicked late-night train station platform, distant red warning lights reflecting in puddles, ominous shadow behind pillars`,
      text: `Then every phone in the city lights up at once with an emergency tone. On the wet platform, reflections ripple backward—and the sky above the downtown towers splits purple.`,
    },
    {
      chapterTitle: 'Glass Sanctuary',
      expression: 'sad',
      bg: 'penthouse-glass',
      camera: 'pull-out',
      mood: 'dramatic',
      transition: 'crossfade',
      cameraNote: 'Pull-Out above glittering city nightscape',
      visualPrompt: `standing before floor-to-ceiling penthouse glass overlooking a burning amber cityscape, hand pressed softly against trembling glass`,
      text: `High above the avenues, warning sirens echo in stereo. You watch helicopters sweep floodlights over places you used to walk barefoot, realizing silence will never return.`,
    },
    {
      chapterTitle: 'Weight of the Secret',
      expression: 'sad',
      bg: 'suburban-street',
      camera: 'pull-out',
      mood: 'rain',
      transition: 'crossfade',
      cameraNote: 'Pull-Out showing isolation in pouring rain',
      visualPrompt: `looking up toward dark pouring clouds outside a warm lit family home window, silhouette framed between safety and overwhelming power`,
      text: `Power isn't exciting at first—it's terrifyingly lonely. One careless exhale could shatter the block where your parents left the porch light glowing for you.`,
    },
    {
      chapterTitle: 'Beneath the Shrine',
      expression: 'neutral',
      bg: 'ancient-shrine',
      camera: 'zoom-in',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Slow Push-In beneath crimson torii gates',
      visualPrompt: `kneeling beside mist-wrapped ancient stone lanterns under towering red torii gates, golden rune dust drifting softly through bamboo`,
      text: `Beneath the oldest bamboo grove in the valley, etched stone seals ignite the instant your shadow crosses them. Whatever sleeps inside your blood remembers names humanity forgot.`,
    },
    {
      chapterTitle: 'Tactical Lockdown',
      expression: 'talking',
      bg: 'holo-command',
      camera: 'pan-left',
      mood: 'dramatic',
      transition: 'panel-wipe',
      cameraNote: 'Holographic sweep across crimson alert screens',
      visualPrompt: `surrounded by glowing crimson tactical holographic threat monitors in a subterranean bunker, calm piercing eyes analyzing trajectory projections`,
      text: `Three miles underground, alarms scream your biometrics across glass war-tables. Generals call it an extinction signature. You call it Tuesday catching up to you.`,
    },
    {
      chapterTitle: 'The Breaking Point',
      expression: 'angry',
      bg: 'stormy-sky',
      camera: 'shake',
      mood: 'storm',
      transition: 'flash-red',
      cameraNote: 'Impact Shake + crimson flash on thunder crack',
      visualPrompt: `fierce furious glare in the middle of a violent lightning storm, dark shadow over brow, crackling red-gold energy flickering off clenched fists`,
      text: `When the sirens wail and your family's voice breaks over static, hesitation dies instantly. Something ancient snaps awake behind your eyes—and you finally stop holding back.`,
    },
    {
      chapterTitle: 'Shattered Earth',
      expression: 'angry',
      bg: 'shattered-arena',
      camera: 'crash-zoom',
      mood: 'embers',
      transition: 'flash-white',
      cameraNote: 'Explosion shockwave zoom across smoking crater',
      visualPrompt: `standing inside a cracked blazing crater rim surrounded by hovering boulders and swirling cinder trails, torn sleeve, blazing battle stance`,
      text: `The asphalt splits beneath your boots into jagged glowing trenches. Dust and pebbles float weightless around your shoulders before snapping outward faster than sound.`,
    },
    {
      chapterTitle: 'God-Mode Awakening',
      expression: 'god-mode',
      bg: 'celestial-realm',
      camera: 'pull-out',
      mood: 'power',
      transition: 'zoom-through',
      cameraNote: 'Zoom-Through plunge + dramatic pull-out reveal',
      visualPrompt: `levitating mid-air above shattered storm clouds as golden celestial rings ignite behind him, blinding golden eyes, explosive golden lightning aura tearing open the night sky`,
      powerAura: true,
      text: `Rain freezes three inches above your hair. Your eyes ignite solid gold, and one silent shockwave turns midnight into blinding daylight. When you step off the rooftop edge, the sky itself locks solid beneath your boots.`,
    },
    {
      chapterTitle: 'Obsidian Throne',
      expression: 'god-mode',
      bg: 'throne-cathedral',
      camera: 'zoom-in',
      mood: 'power',
      transition: 'panel-wipe',
      cameraNote: 'Rising push-in through shattered stained glass rays',
      visualPrompt: `floating in a ruined obsidian gothic cathedral bathed in golden light beams pouring through broken stained glass, floating luminous halo fragments`,
      powerAura: true,
      text: `Old crowns fracture without a single touch. In the cathedral of ash and stained glass, every shadow kneels before the stillness in your voice.`,
    },
    {
      chapterTitle: 'Eyes of the World',
      expression: 'god-mode',
      bg: 'orbital-station',
      camera: 'crash-zoom',
      mood: 'embers',
      transition: 'flash-white',
      cameraNote: 'Punchy Crash-Zoom on glowing eyes above Earth',
      visualPrompt: `dramatic close-up portrait framed against the glowing curved horizon of Earth from orbit, swirling golden embers and obsidian darkness, piercing amber eyes`,
      powerAura: true,
      text: `Satellites spin blind. Every screen on earth goes static white as the world scrambles for a name to fear. Yet in all that godlike silence, you only care about one quiet street.`,
    },
    {
      chapterTitle: 'The Rule You Make',
      expression: 'pointing',
      bg: 'cliff-overlook',
      camera: 'pan-right',
      mood: 'embers',
      transition: 'panel-wipe',
      cameraNote: 'Diagonal panel wipe + epic sunset pan across horizon',
      visualPrompt: `standing tall on a dramatic rocky cliff overlook at blazing crimson sunset, cloak and scarf billowing, pointing decisively across a glowing distant valley`,
      text: `By sunrise, humanity learns a new law—written not in thunder, but in mercy. Whoever breaks the peace of the people you love answers directly to the sky.`,
    },
    {
      chapterTitle: 'Tomorrow Still Matters',
      expression: 'neutral',
      bg: 'bridge-highway',
      camera: 'pull-out',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Gentle Pull-Out sunrise finale frame',
      visualPrompt: `walking calmly along an empty golden sunrise suspension bridge overlooking glowing water, soft golden rim light, warm hopeful anime finale shot`,
      text: `Because the hardest part of being unbreakable isn't commanding the lightning. It's walking back downstairs, wiping your shoes on the mat, and sitting at breakfast like tomorrow still matters.`,
    },
  ];

  const actLabels = [
    'Act I · Spark',
    'Act II · Fracture',
    'Act III · Hunted',
    'Act IV · Crucible',
    'Act V · Ascension',
    'Act VI · Reckoning',
  ];

  const keyframesBudget = Math.min(targetScenes, clampedMin <= 10 ? targetScenes : 18);
  const keyframeUrls: string[] = [];
  const scenes: TimelineScene[] = [];
  let runningSec = 0;

  const hookCore = (promptFlavor || cleanTitle)
    .replace(/^what if\s+/i, '')
    .replace(/[?.!]+$/, '')
    .trim();
  const beatOffset = Math.abs(seed) % beats.length;
  const beatUsageCount = new Map<number, number>();

  for (let idx = 0; idx < targetScenes; idx++) {
    // Spread cleanly across the 18 beats, keeping opening & finale anchored while varying middle beats by title/seed
    let templateIdx: number;
    if (idx === 0) {
      templateIdx = 0;
    } else if (idx === targetScenes - 1) {
      templateIdx = beats.length - 1;
    } else if (targetScenes <= beats.length) {
      const middleRatio = idx / Math.max(1, targetScenes - 1);
      const rawIdx = Math.round(middleRatio * (beats.length - 1));
      templateIdx =
        idx % 4 === 2 && beats.length > 6
          ? 1 + ((rawIdx + (beatOffset % 3)) % (beats.length - 2))
          : rawIdx;
    } else {
      templateIdx = (Math.floor((idx / targetScenes) * beats.length) + (beatOffset % 2)) % beats.length;
    }

    const beat = beats[templateIdx];
    const actIdx = Math.min(actLabels.length - 1, Math.floor((idx / targetScenes) * actLabels.length));
    const actNumber = actIdx + 1;

    // Sequential Part numbering per repeated beat (never jumps from Part 2 to Part 4)
    const usedSoFar = (beatUsageCount.get(templateIdx) ?? 0) + 1;
    beatUsageCount.set(templateIdx, usedSoFar);
    const chapterSuffix = usedSoFar > 1 ? ` · Part ${usedSoFar}` : '';
    const isGod = beat.expression === 'god-mode' || Boolean(beat.powerAura);

    const variance = idx % 3 === 0 ? 1.12 : idx % 3 === 1 ? 0.94 : 0.96;
    const sceneDur =
      idx === targetScenes - 1
        ? Math.max(5, Math.round((targetTotalSec - runningSec) * 10) / 10)
        : Math.min(85, Math.max(5, Math.round(avgSecPerScene * variance * 10) / 10));
    runningSec += sceneDur;

    // Share up to 18 starter/safe keyframes without spamming Pollinations inside blueprint generation
    const keyframeSlot = Math.floor((idx / targetScenes) * keyframesBudget);
    let imageUrl = keyframeUrls[keyframeSlot];
    if (!imageUrl) {
      imageUrl = resolveBackgroundUrl(beat.bg);
      keyframeUrls[keyframeSlot] = imageUrl;
    }

    // Dynamically personalize narration around the chosen Video Title & Hero Name
    let customNarration = beat.text;
    if (idx === 0) {
      customNarration = `Imagine this: ${hookCore}. Everybody calls you ${name}, and until tonight you swore you were as ordinary as everyone else on your street.`;
    } else if (idx === 2) {
      customNarration = `Then the rule breaks right in front of you: "${cleanTitle}" Your pulse spikes, every clock ticks backward, and the people beside you freeze mid-sentence.`;
    } else if (idx === Math.floor(targetScenes * 0.55)) {
      customNarration = `${beat.text} Still echoing in ${name}'s head is the truth of ${hookCore.slice(0, 90)}—and nobody can stop what comes next.`;
    } else if (targetScenes > beats.length && idx % 4 === 1 && hookCore) {
      customNarration = `${beat.text} Every second pushes ${name} deeper into "${hookCore.slice(0, 90)}".`;
    }

    scenes.push({
      id: `scene-${Date.now()}-${idx}-${seed % 1000}`,
      chapterNumber: idx + 1,
      actNumber,
      chapterTitle: `${beat.chapterTitle}${chapterSuffix}`,
      narration: customNarration,
      expression: beat.expression,
      backgroundPreset: beat.bg,
      backgroundUrl: imageUrl,
      spriteUrl: imageUrl,
      spriteOpenUrl: imageUrl,
      durationSec: sceneDur,
      cameraMotion: beat.camera,
      characterX: 0,
      characterScale: 1,
      flipHorizontal: idx % 5 === 2,
      lipSync: false,
      cameraNote: `${actLabels[actIdx]} · ${beat.cameraNote}`,
      powerAura: isGod,
      visualPrompt: `${beat.visualPrompt}, story theme: ${hookCore.slice(0, 100)}`,
      mood: beat.mood,
      transitionType: beat.transition,
      resolutionTag: '720p',
      useVectorArt: false,
    });
  }

  return scenes;
}

export async function generateCompleteAnimationScript(params: {
  rawPrompt: string;
  title: string;
  protagonist: string;
  lengthMinutes: number;
  avatarConfig: AvatarConfig;
  characterAnchor: string;
  consistentSeed: number;
  settings: ApiSettings;
  onProgress?: (msg: string) => void;
}): Promise<{ scenes: TimelineScene[]; usedAi: boolean }> {
  const {
    rawPrompt,
    title,
    protagonist,
    lengthMinutes,
    avatarConfig,
    characterAnchor,
    consistentSeed,
    settings,
    onProgress,
  } = params;

  const canUseAiText = !settings.freeBrowserMode && settings.activeTextProvider !== 'browser';
  const clampedMin = Math.max(1, Math.min(180, lengthMinutes || 5));

  if (!canUseAiText) {
    return {
      scenes: buildLocalStoryBlueprint(
        title,
        protagonist,
        clampedMin,
        avatarConfig,
        characterAnchor,
        consistentSeed,
        rawPrompt
      ),
      usedAi: false,
    };
  }

  const totalActs = clampedMin <= 5 ? 1 : clampedMin <= 15 ? 2 : clampedMin <= 35 ? 4 : 6;
  const scenesPerAct = clampedMin <= 1 ? 8 : clampedMin <= 5 ? 12 : 11;
  const totalTargetSec = clampedMin * 60;
  const allBgIds = BACKGROUND_PRESETS.map((b) => b.id).join(', ');
  const collected: TimelineScene[] = [];
  let priorSummary = 'Beginning of the story.';

  try {
    for (let act = 1; act <= totalActs; act++) {
      onProgress?.(`AI Director writing Act ${act}/${totalActs} (${clampedMin}m epic)...`);
      const actShareSec = Math.round(totalTargetSec / totalActs);
      const secPerScene = Math.max(6, Math.round(actShareSec / scenesPerAct));

      const sys = `You are a viral YouTube 2D anime animator & showrunner directing a ${clampedMin}-minute feature story.
Return ONLY a valid JSON array of ${scenesPerAct} scene objects for Act ${act} of ${totalActs}.
Each object MUST use these exact keys:
- "chapterTitle": short dramatic 2-4 word scene title
- "narration": gripping 2nd-person ("You...") storytelling beat (2-4 sentences, intense pacing)
- "emotion": "neutral"|"talking"|"shocked"|"angry"|"sad"|"pointing"|"god-mode"
- "backgroundType": choose from [${allBgIds}]
- "cameraEffect": "zoom-in"|"pull-out"|"crash-zoom"|"pan-left"|"pan-right"|"shake"|"static"
- "mood": "calm"|"dramatic"|"rain"|"storm"|"embers"|"power"
- "transitionType": "crossfade"|"panel-wipe"|"zoom-through"|"flash-white"|"flash-red"
- "powerAura": boolean
- "visualPrompt": vivid anime action/camera framing visual description`;

      const userMsg = `Title: "${title}"
Protagonist: "${protagonist}" (${characterAnchor})
Original User Prompt: "${rawPrompt}"
Previous Act Continuity: ${priorSummary}
Write Act ${act} of ${totalActs}.`;

      const raw = await generateTextWithProvider(settings, sys, userMsg);
      const parsed = extractScenesFromAIResponse(
        raw,
        avatarConfig,
        characterAnchor,
        consistentSeed + act * 101
      );
      if (parsed.length === 0) {
        throw new Error('AI returned zero scenes');
      }

      parsed.forEach((s, idx) => {
        collected.push({
          ...s,
          id: `scene-${Date.now()}-${act}-${idx}`,
          chapterNumber: collected.length + 1,
          actNumber: act,
          durationSec: Math.min(85, Math.max(5, Math.round((secPerScene + (idx % 2 === 0 ? 1 : -1)) * 10) / 10)),
        });
      });

      const tail = parsed[parsed.length - 1];
      priorSummary = `Ended Act ${act} on "${tail.chapterTitle}": ${tail.narration.slice(0, 180)}`;
    }

    // Re-normalize durations cleanly to hit clampedMin exact target
    const currentSum = collected.reduce((acc, s) => acc + s.durationSec, 0);
    if (currentSum > 0 && Math.abs(currentSum - totalTargetSec) > 5) {
      const ratio = totalTargetSec / currentSum;
      collected.forEach((s) => {
        s.durationSec = Math.max(4.5, Math.min(90, Math.round(s.durationSec * ratio * 10) / 10));
      });
    }

    return { scenes: collected, usedAi: true };
  } catch {
    return {
      scenes: buildLocalStoryBlueprint(
        title,
        protagonist,
        clampedMin,
        avatarConfig,
        characterAnchor,
        consistentSeed,
        rawPrompt
      ),
      usedAi: false,
    };
  }
}

export function extractScenesFromAIResponse(
  raw: string,
  avatarConfig: AvatarConfig,
  customAnchor?: string,
  seedOverride?: number
): TimelineScene[] {
  const trimmed = raw.trim();
  const jsonMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = jsonMatch ? jsonMatch[1].trim() : trimmed;
  void customAnchor;
  void seedOverride;

  const makeScene = (
    idx: number,
    chapterTitle: string,
    narration: string,
    expr: ExpressionId,
    bgPreset: string,
    cameraMotion: CameraMotionId,
    cameraNote: string,
    visualPrompt?: string,
    moodRaw?: string,
    transitionRaw?: string,
    powerAura?: boolean
  ): TimelineScene => {
    const isGod = expr === 'god-mode' || Boolean(powerAura);
    const resolvedBg = mapBackgroundAlias(bgPreset);
    const mood = mapMoodAlias(moodRaw || '', isGod ? 'god-mode' : expr, resolvedBg);
    const transitionType = mapTransitionAlias(transitionRaw || '', cameraMotion, expr);
    const starterUrl = resolveBackgroundUrl(resolvedBg);
    return {
      id: `scene-${Date.now()}-${idx}`,
      chapterNumber: idx + 1,
      chapterTitle,
      narration,
      expression: isGod ? 'god-mode' : expr,
      backgroundPreset: resolvedBg,
      backgroundUrl: starterUrl,
      spriteUrl: starterUrl,
      spriteOpenUrl: starterUrl,
      durationSec: Math.max(4.5, Math.min(10, estimateSceneDuration(narration))),
      cameraMotion,
      characterX: 0,
      characterScale: 1,
      flipHorizontal: false,
      lipSync: false,
      cameraNote,
      powerAura: isGod,
      visualPrompt,
      mood,
      transitionType,
      useVectorArt: false,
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
            /god[- ]?mode|gold eyes|aura/i.test(String(item.emotion ?? item.visualPrompt ?? ''));
          const cam = mapCameraAlias(
            String(item.cameraEffect ?? item.cameraMotion ?? ''),
            powerAura ? 'god-mode' : expr,
            idx
          );
          const bg = String(item.backgroundType ?? item.backgroundPreset ?? 'night-rooftop');
          const visualPrompt = String(item.visualPrompt ?? item.visualDescription ?? item.pose ?? '').trim() || undefined;
          return makeScene(
            idx,
            String(item.chapterTitle ?? `Scene ${idx + 1}`),
            String(item.narration ?? ''),
            expr,
            bg,
            cam,
            String(item.cameraNote ?? item.cameraEffect ?? 'Dynamic anime camera'),
            visualPrompt,
            item.mood ? String(item.mood) : undefined,
            item.transitionType ? String(item.transitionType) : undefined,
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
    'cliff-overlook',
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
  return paragraphs.slice(0, 12).map((text, idx) => {
    const expr = cycleExpr[idx % cycleExpr.length];
    return makeScene(
      idx,
      `Scene ${idx + 1}`,
      text,
      expr,
      cycleBg[idx % cycleBg.length],
      mapCameraAlias('', expr, idx),
      'Auto-matched anime framing',
      undefined,
      undefined,
      undefined,
      expr === 'god-mode'
    );
  });
}
