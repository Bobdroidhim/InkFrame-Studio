import {
  ApiSettings,
  AssetResolutionTier,
  AvatarConfig,
  CameraMotionId,
  CharacterMotionId,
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
  DEFAULT_OPENROUTER_FREE_MODEL,
  isConfirmedStandardGeminiConfigModel,
  sanitizeGeminiTextModel,
} from './modelDirectory';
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
      (idLower.includes('gemini') && idLower.includes('image')) ||
      idLower.includes('nano-banana');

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
    const model = sanitizeGeminiTextModel(settings.geminiTextModel);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;
    const bodyPayload: Record<string, unknown> = {
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    };
    if (isConfirmedStandardGeminiConfigModel(model)) {
      bodyPayload.generationConfig = { temperature: 0.85 };
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': settings.geminiKey.trim(),
      },
      body: JSON.stringify(bodyPayload),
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
    const primaryModel = settings.openrouterTextModel.trim() || DEFAULT_OPENROUTER_FREE_MODEL;
    const candidateModels =
      primaryModel === DEFAULT_OPENROUTER_FREE_MODEL
        ? [primaryModel]
        : [primaryModel, DEFAULT_OPENROUTER_FREE_MODEL];
    let lastError: Error | null = null;
    for (const model of candidateModels) {
      try {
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
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }
    throw lastError ?? new Error('OpenRouter request failed.');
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

  if (provider === 'groq') {
    if (!settings.groqKey.trim()) {
      throw new Error('Add your Groq API key in Account & API Vault.');
    }
    const model = settings.groqTextModel.trim() || 'llama-3.3-70b-versatile';
    // Omit unsupported Groq params (logprobs, logit_bias, top_logprobs, messages[].name); keep n = 1
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.groqKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        n: 1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Groq API error (${res.status})`);
    }
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error('Groq returned an empty response.');
    return text;
  }

  if (provider === 'requesty') {
    if (!settings.requestyKey.trim()) {
      throw new Error('Add your Requesty API key in Account & API Vault.');
    }
    const model = settings.requestyTextModel.trim() || 'openai/gpt-4o-mini';
    const res = await fetch('https://router.requesty.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.requestyKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        n: 1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Requesty API error (${res.status})`);
    }
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error('Requesty returned an empty response.');
    return text;
  }

  if (provider === 'nvidia') {
    if (!settings.nvidiaKey.trim()) {
      throw new Error('Add your NVIDIA NIM API key in Account & API Vault.');
    }
    const model = settings.nvidiaTextModel.trim() || 'meta/llama-3.3-70b-instruct';
    const res = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.nvidiaKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        n: 1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `NVIDIA NIM API error (${res.status})`);
    }
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error('NVIDIA NIM returned an empty response.');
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
    const model = settings.geminiImageModel.trim() || 'gemini-nano-banana-3';

    if (model.toLowerCase().startsWith('imagen')) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:predict`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': settings.geminiKey.trim(),
        },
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
    )}:generateContent`;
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
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': settings.geminiKey.trim(),
      },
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
    const veoModel =
      (settings.geminiVeoModel || '').trim().replace(/^models\//i, '') ||
      'veo-2.0-generate-001';
    const submit = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(veoModel)}:predictLongRunning`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key,
        },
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
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/${opName}`, {
        headers: { 'x-goog-api-key': key },
      });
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
        const fallbackTitle = cleanPrompt.length <= 140 ? cleanPrompt : cleanPrompt.slice(0, 140).replace(/\s+\S*$/, '').trim();
        return {
          title: String(parsed.title || fallbackTitle).trim(),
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
    cleanPrompt.length <= 150
      ? cleanPrompt
      : `${cleanPrompt.slice(0, 144).replace(/\s+\S*$/, '').trim()}?`;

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

  const promptLower = `${cleanTitle} ${customPrompt || ''}`.toLowerCase();
  const isMoneyDrama =
    promptLower.includes('money') ||
    promptLower.includes('rich') ||
    promptLower.includes('poor') ||
    promptLower.includes('billion') ||
    promptLower.includes('million') ||
    promptLower.includes('dollar') ||
    promptLower.includes('school') ||
    promptLower.includes('everyday') ||
    promptLower.includes('exam') ||
    promptLower.includes('student') ||
    promptLower.includes('rent') ||
    promptLower.includes('job') ||
    promptLower.includes('debt') ||
    promptLower.includes('bank') ||
    promptLower.includes('lottery') ||
    promptLower.includes('cash') ||
    promptLower.includes('office') ||
    promptLower.includes('boss') ||
    promptLower.includes('fired') ||
    promptLower.includes('cheat') ||
    promptLower.includes('class') ||
    promptLower.includes('teacher') ||
    promptLower.includes('bully') ||
    promptLower.includes('college') ||
    promptLower.includes('teen');

  const isHorrorMystery =
    !isMoneyDrama &&
    (promptLower.includes('horror') ||
      promptLower.includes('creepy') ||
      promptLower.includes('ghost') ||
      promptLower.includes('shadow') ||
      promptLower.includes('monster') ||
      promptLower.includes('nightmare') ||
      promptLower.includes('curse') ||
      promptLower.includes('death') ||
      promptLower.includes('haunt') ||
      promptLower.includes('killer') ||
      promptLower.includes('detective') ||
      promptLower.includes('mystery') ||
      promptLower.includes('hospital') ||
      promptLower.includes('flicker') ||
      promptLower.includes('darkness') ||
      promptLower.includes('whisper') ||
      promptLower.includes('corpse') ||
      promptLower.includes('demon') ||
      promptLower.includes('asylum') ||
      promptLower.includes('locked') ||
      promptLower.includes('investigat'));

  // Scale scene count & beat pacing cleanly (1m = 12 unique crisp beats ~150-165 words / ~60s)
  const targetScenes =
    clampedMin <= 1
      ? 12
      : clampedMin <= 5
      ? 16
      : clampedMin <= 10
      ? 24
      : clampedMin <= 20
      ? 32
      : clampedMin <= 30
      ? 42
      : clampedMin <= 60
      ? 64
      : 78;
  const targetTotalSec = clampedMin * 60;
  const avgSecPerScene = Math.max(4.8, targetTotalSec / targetScenes);
  const promptFlavor = (customPrompt || '').trim();

  interface BlueprintBeat {
    chapterTitle: string;
    expression: ExpressionId;
    bg: string;
    camera: CameraMotionId;
    characterMotion?: CharacterMotionId;
    mood: SceneMoodId;
    transition: SceneTransitionId;
    cameraNote: string;
    visualPrompt: string;
    propOrCallout?: string;
    sfxCue?: 'whoosh' | 'boom' | 'rain' | 'spark' | 'none';
    powerAura?: boolean;
    text: string;
  }

  const scifiBeats: BlueprintBeat[] = [
    {
      chapterTitle: 'The Ordinary Lie',
      expression: avatarConfig.expression || 'neutral',
      bg: 'suburban-street',
      camera: 'zoom-in',
      characterMotion: 'walk-left-right',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Slow Push-In establishing dusk atmosphere',
      visualPrompt: `walking alone down a quiet dusk street beneath glowing power lines, streetlamps flaring faintly brighter as he passes, moody low-angle wide shot`,
      text: `You grow up believing you are completely ordinary. Every sunrise looks identical—cold air, buzzing power lines, and a town that never asks questions. They call you ${name}, and nobody notices the streetlamps burning brighter whenever you walk past.`,
    },
    {
      chapterTitle: 'Something Is Wrong',
      expression: 'sad',
      bg: 'highschool-hallway',
      camera: 'pan-right',
      characterMotion: 'stand-idle',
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
      characterMotion: 'step-back',
      mood: 'dramatic',
      transition: 'flash-white',
      cameraNote: 'Viral Crash-Zoom + white impact flash as time freezes',
      visualPrompt: `extreme close-up eyes wide in shock as floating dust particles and shattered locker papers freeze motionless in mid-air around him, dramatic speed lines`,
      propOrCallout: 'WAIT WHAT?!',
      sfxCue: 'boom',
      text: `It happens on a Tuesday between third and fourth period. Someone slams your shoulder into locker 104—and for half a second, you forget to hold back. You blink, and the entire hallway freezes dead silent.`,
    },
    {
      chapterTitle: 'A Frozen World',
      expression: 'neutral',
      bg: 'abandoned-classroom',
      camera: 'pull-out',
      characterMotion: 'enter-left',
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
      characterMotion: 'stand-idle',
      mood: 'rain',
      transition: 'crossfade',
      cameraNote: 'Cinematic Pan across rain-soaked skyline',
      visualPrompt: `leaning against a wet chain-link fence on a dark school rooftop at night overlooking dazzling neon city lights, rain falling, scarf whipping in wind`,
      sfxCue: 'rain',
      text: `That night you climb to the rooftop just to breathe. Cold rain stings your face as you whisper the question into the dark: "${promptFlavor || cleanTitle}" Below you, a million windows blink back like eyes.`,
    },
    {
      chapterTitle: 'Neon Shadows',
      expression: 'talking',
      bg: 'cyber-alley',
      camera: 'pan-right',
      characterMotion: 'walk-left-right',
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
      characterMotion: 'step-back',
      mood: 'rain',
      transition: 'panel-wipe',
      cameraNote: 'Panel Wipe + Crash-Zoom punch-in on midnight platform',
      visualPrompt: `standing on a gleaming rain-slicked late-night train station platform, distant red warning lights reflecting in puddles, ominous shadow behind pillars`,
      propOrCallout: 'ALERT!',
      sfxCue: 'boom',
      text: `Then every phone in the city lights up at once with an emergency tone. On the wet platform, reflections ripple backward—and the sky above the downtown towers splits purple.`,
    },
    {
      chapterTitle: 'Glass Sanctuary',
      expression: 'sad',
      bg: 'penthouse-glass',
      camera: 'pull-out',
      characterMotion: 'close-up-step-in',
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
      characterMotion: 'stand-idle',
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
      characterMotion: 'enter-right',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Slow Push-In beneath crimson torii gates',
      visualPrompt: `kneeling beside mist-wrapped ancient stone lanterns under towering red torii gates, golden rune dust drifting softly through bamboo`,
      sfxCue: 'spark',
      text: `Beneath the oldest bamboo grove in the valley, etched stone seals ignite the instant your shadow crosses them. Whatever sleeps inside your blood remembers names humanity forgot.`,
    },
    {
      chapterTitle: 'Tactical Lockdown',
      expression: 'talking',
      bg: 'holo-command',
      camera: 'pan-left',
      characterMotion: 'walk-right-left',
      mood: 'dramatic',
      transition: 'panel-wipe',
      cameraNote: 'Holographic sweep across crimson alert screens',
      visualPrompt: `surrounded by glowing crimson tactical holographic threat monitors in a subterranean bunker, calm piercing eyes analyzing trajectory projections`,
      propOrCallout: 'TARGET LOCKED',
      text: `Three miles underground, alarms scream your biometrics across glass war-tables. Generals call it an extinction signature. You call it Tuesday catching up to you.`,
    },
    {
      chapterTitle: 'The Breaking Point',
      expression: 'angry',
      bg: 'stormy-sky',
      camera: 'shake',
      characterMotion: 'dash-run',
      mood: 'storm',
      transition: 'flash-red',
      cameraNote: 'Impact Shake + crimson flash on thunder crack',
      visualPrompt: `fierce furious glare in the middle of a violent lightning storm, dark shadow over brow, crackling red-gold energy flickering off clenched fists`,
      propOrCallout: 'NO MORE RUNNING',
      sfxCue: 'boom',
      text: `When the sirens wail and your family's voice breaks over static, hesitation dies instantly. Something ancient snaps awake behind your eyes—and you finally stop holding back.`,
    },
    {
      chapterTitle: 'Shattered Earth',
      expression: 'angry',
      bg: 'shattered-arena',
      camera: 'crash-zoom',
      characterMotion: 'close-up-step-in',
      mood: 'embers',
      transition: 'flash-white',
      cameraNote: 'Explosion shockwave zoom across smoking crater',
      visualPrompt: `standing inside a cracked blazing crater rim surrounded by hovering boulders and swirling cinder trails, torn sleeve, blazing battle stance`,
      propOrCallout: 'IMPACT!',
      sfxCue: 'boom',
      text: `The asphalt splits beneath your boots into jagged glowing trenches. Dust and pebbles float weightless around your shoulders before snapping outward faster than sound.`,
    },
    {
      chapterTitle: 'God-Mode Awakening',
      expression: 'god-mode',
      bg: 'celestial-realm',
      camera: 'pull-out',
      characterMotion: 'stand-idle',
      mood: 'power',
      transition: 'zoom-through',
      cameraNote: 'Zoom-Through plunge + dramatic pull-out reveal',
      visualPrompt: `levitating mid-air above shattered storm clouds as golden celestial rings ignite behind him, blinding golden eyes, explosive golden lightning aura tearing open the night sky`,
      powerAura: true,
      propOrCallout: 'AWAKENED',
      sfxCue: 'spark',
      text: `Rain freezes three inches above your hair. Your eyes ignite solid gold, and one silent shockwave turns midnight into blinding daylight. When you step off the rooftop edge, the sky itself locks solid beneath your boots.`,
    },
    {
      chapterTitle: 'Obsidian Throne',
      expression: 'god-mode',
      bg: 'throne-cathedral',
      camera: 'zoom-in',
      characterMotion: 'enter-left',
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
      characterMotion: 'close-up-step-in',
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
      characterMotion: 'close-up-step-in',
      mood: 'embers',
      transition: 'panel-wipe',
      cameraNote: 'Diagonal panel wipe + epic sunset pan across horizon',
      visualPrompt: `standing tall on a dramatic rocky cliff overlook at blazing crimson sunset, cloak and scarf billowing, pointing decisively across a glowing distant valley`,
      propOrCallout: 'REMEMBER THIS',
      sfxCue: 'spark',
      text: `By sunrise, humanity learns a new law—written not in thunder, but in mercy. Whoever breaks the peace of the people you love answers directly to the sky.`,
    },
    {
      chapterTitle: 'Tomorrow Still Matters',
      expression: 'neutral',
      bg: 'bridge-highway',
      camera: 'pull-out',
      characterMotion: 'walk-left-right',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Gentle Pull-Out sunrise finale frame',
      visualPrompt: `walking calmly along an empty golden sunrise suspension bridge overlooking glowing water, soft golden rim light, warm hopeful anime finale shot`,
      text: `Because the hardest part of being unbreakable isn't commanding the lightning. It's walking back downstairs, wiping your shoes on the mat, and sitting at breakfast like tomorrow still matters.`,
    },
  ];

  const dramaMoneyBeats: BlueprintBeat[] = [
    {
      chapterTitle: 'The Daily Balance',
      expression: 'neutral',
      bg: 'suburban-street',
      camera: 'zoom-in',
      characterMotion: 'walk-left-right',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Morning push-in down a quiet residential sidewalk',
      visualPrompt: `walking down a quiet morning suburban street checking mobile banking screen with furrowed brow, pale sunrise rim light`,
      text: `Every morning starts with the exact same arithmetic. You check your phone, check your account balance, and wonder how everyone around you makes survival look so effortless. They call you ${name}, and nobody knows you're down to your last forty dollars.`,
    },
    {
      chapterTitle: 'The Tilted Hallway',
      expression: 'sad',
      bg: 'highschool-hallway',
      camera: 'pan-right',
      characterMotion: 'stand-idle',
      mood: 'dramatic',
      transition: 'crossfade',
      cameraNote: 'Tracking pan past students who never worry about rent',
      visualPrompt: `leaning against green school lockers in solitary thought, students chatting casually in background, late afternoon sunlight`,
      text: `In the hallways, people talk about weekend vacations and imported clothes like they're guaranteed rights. You tell yourself working three evening shifts will level the playing field—even as exhaustion digs deep circles under your eyes.`,
    },
    {
      chapterTitle: 'The Eviction Notice',
      expression: 'shocked',
      bg: 'suburban-street',
      camera: 'crash-zoom',
      characterMotion: 'step-back',
      mood: 'dramatic',
      transition: 'flash-white',
      cameraNote: 'Crash-Zoom on yellow final warning envelope',
      visualPrompt: `extreme close-up staring in disbelief at a red stamped final notice envelope on the porch door, dusk wind whipping coat`,
      propOrCallout: 'FINAL NOTICE!',
      sfxCue: 'boom',
      text: `Then comes the letter wedged in your doorframe. Rent increase: doubled. Effective Friday at 5 PM. If the balance isn't wired, the locks get changed. Your stomach turns completely inside out.`,
    },
    {
      chapterTitle: 'Empty Classroom Strategy',
      expression: 'neutral',
      bg: 'abandoned-classroom',
      camera: 'pull-out',
      characterMotion: 'enter-left',
      mood: 'calm',
      transition: 'panel-wipe',
      cameraNote: 'Pull-Out across chalkboard covered in loan math',
      visualPrompt: `sitting alone in an empty golden hour study classroom with notebook open to calculated budgets, intense focused gaze`,
      text: `You stay after hours in the quiet study room, filling three spiral notebook pages with budget projections. Every loan carries predatory interest. Every legal path requires months you simply don't have.`,
    },
    {
      chapterTitle: 'The Midnight Offer',
      expression: 'talking',
      bg: 'cyber-alley',
      camera: 'pan-left',
      characterMotion: 'stand-idle',
      mood: 'rain',
      transition: 'crossfade',
      cameraNote: 'Low-angle neon pan across rainy asphalt meeting',
      visualPrompt: `talking to an expensive shadowy business figure beneath glowing magenta and cyan backstreet signs, steam rising from grates`,
      text: `At 11:30 PM, an old contact texts you an address in the lower district. In the rain between two dumpsters, an immaculate black sedan idles. A driver rolls down the glass and slides an envelope across the wet leather.`,
    },
    {
      chapterTitle: 'The 48th Floor',
      expression: 'neutral',
      bg: 'penthouse-glass',
      camera: 'zoom-in',
      characterMotion: 'enter-right',
      mood: 'dramatic',
      transition: 'panel-wipe',
      cameraNote: 'Sweeping push-in overlooking glittering penthouse skyline',
      visualPrompt: `standing on polished marble floor inside a floor-to-ceiling glass penthouse suite overlooking dazzling city lights at midnight`,
      text: `Next afternoon, an elevator whisks you straight to the 48th floor. Floor-to-ceiling glass, marble desks, and a private equity contract worth more money than your entire extended family has ever seen in one room.`,
    },
    {
      chapterTitle: 'Paragraph Four',
      expression: 'shocked',
      bg: 'penthouse-glass',
      camera: 'crash-zoom',
      characterMotion: 'close-up-step-in',
      mood: 'dramatic',
      transition: 'flash-white',
      cameraNote: 'Punch-in on clause demanding surrender of rights',
      visualPrompt: `tight close-up pointing finger at fine print contract clause, jaw clenched, cold amber ambient lighting reflecting off glass`,
      propOrCallout: 'WAIT WHAT?!',
      sfxCue: 'boom',
      text: `Then you flip to page seven and read paragraph four. The payout clears your debts forever—but in exchange, you sign away ownership of the community clinic where your grandmother gets treatment.`,
    },
    {
      chapterTitle: 'The Pressure Cutoff',
      expression: 'talking',
      bg: 'suburban-street',
      camera: 'pan-left',
      characterMotion: 'walk-right-left',
      mood: 'dramatic',
      transition: 'panel-wipe',
      cameraNote: 'Tracking pan outside quiet evening street corner',
      visualPrompt: `pacing outside beneath warm amber streetlamps, gripping phone while rain mist begins falling in background`,
      sfxCue: 'whoosh',
      text: `Minutes before the wire cutoff, their fixer corners you outside with a silver pen. Sign before noon, or the deal collapses forever. Every second ticks louder in your chest.`,
    },
    {
      chapterTitle: 'The Hidden Audit',
      expression: 'angry',
      bg: 'holo-command',
      camera: 'shake',
      characterMotion: 'dash-run',
      mood: 'dramatic',
      transition: 'flash-red',
      cameraNote: 'Furious typing on glowing audit monitor screens',
      visualPrompt: `hunched over glowing cyan ledger screens inside a server basement, determined fierce expression, fingers flying across keys`,
      propOrCallout: 'CAUGHT THEM!',
      sfxCue: 'spark',
      text: `Instead of taking the bribe, you spend all night combing public land registries. At 3:42 AM, you find it: their entire redevelopment permit was forged using fraudulent offshore shell filings.`,
    },
    {
      chapterTitle: 'Boardroom Checkmate',
      expression: 'pointing',
      bg: 'penthouse-glass',
      camera: 'crash-zoom',
      characterMotion: 'close-up-step-in',
      mood: 'dramatic',
      transition: 'flash-white',
      cameraNote: 'Crash-Zoom slamming proof down on marble table',
      visualPrompt: `slamming a thick printed manila dossier onto the high-rise conference table, pointing firmly at nervous executives in tailored suits`,
      propOrCallout: 'READ THIS',
      sfxCue: 'boom',
      text: `At 9 AM sharp, you walk straight past security and drop seventy pages of state auditor stamps onto their mahogany desk. The CEO's confident smile melts into sheer panic in less than one second.`,
    },
    {
      chapterTitle: 'The Public Expose',
      expression: 'talking',
      bg: 'bridge-highway',
      camera: 'pan-right',
      characterMotion: 'enter-left',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Sunrise pan across bridge as news alerts trend',
      visualPrompt: `walking across the suspension bridge in crisp morning sunlight, phone glowing with viral investigative news notifications`,
      sfxCue: 'spark',
      text: `By noon, every major financial outlet picks up the story. The predatory acquisitions freeze instantly, the city launches a formal inquiry, and the eviction notices are declared legally void.`,
    },
    {
      chapterTitle: 'True Capital',
      expression: 'talking',
      bg: 'suburban-street',
      camera: 'pull-out',
      characterMotion: 'walk-left-right',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Gentle pull-out returning to family porch in golden dusk',
      visualPrompt: `walking back up the family porch steps at sunset, head held high, keys in hand, peaceful triumphant half-smile`,
      text: `Because you finally figured out what wealthy predators never understand. Money can buy contracts and luxury glass, but it can never purchase someone who knows what their dignity is worth.`,
    },
    {
      chapterTitle: 'The Community Shield',
      expression: 'neutral',
      bg: 'highschool-hallway',
      camera: 'pan-left',
      characterMotion: 'stand-idle',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Neighbors and classmates greeting hero warmly',
      visualPrompt: `standing with friends in the sunny hallway, bright warm lighting, smiles and high-fives all around`,
      text: `Word travels fast in a neighborhood that looks out for its own. People who used to keep their heads down now look you straight in the eye with quiet gratitude.`,
    },
    {
      chapterTitle: 'A Counter Offer',
      expression: 'talking',
      bg: 'penthouse-glass',
      camera: 'zoom-in',
      characterMotion: 'close-up-step-in',
      mood: 'dramatic',
      transition: 'panel-wipe',
      cameraNote: 'Meeting legitimate cooperative investors',
      visualPrompt: `sitting opposite ethical community trust directors reviewing mutual fund charter documents`,
      text: `Three weeks later, an ethical development trust offers to purchase the land and deed it permanently to the neighborhood council. You negotiate the entire agreement yourself.`,
    },
    {
      chapterTitle: 'The Pressure Test',
      expression: 'angry',
      bg: 'stormy-sky',
      camera: 'shake',
      characterMotion: 'step-back',
      mood: 'storm',
      transition: 'flash-red',
      cameraNote: 'Thunder storm as old investors try intimidation',
      visualPrompt: `standing firm on wet street corner beneath torrential storm rain, unyielding posture against headlights`,
      propOrCallout: 'NOT BACKING DOWN',
      sfxCue: 'boom',
      text: `The old cartel tries private threats one final time before the trial. They corner you outside your building in the pouring rain. You look their security chief dead in the eye and don't flinch once.`,
    },
    {
      chapterTitle: 'The Final Hearing',
      expression: 'pointing',
      bg: 'throne-cathedral',
      camera: 'zoom-in',
      characterMotion: 'close-up-step-in',
      mood: 'dramatic',
      transition: 'crossfade',
      cameraNote: 'Gavel strikes in historic municipal council hall',
      visualPrompt: `testifying before the city board under towering stained glass arched hall, calm measured confidence`,
      propOrCallout: 'ORDER IN COURT',
      text: `In the historic municipal chamber, the committee votes unanimously to revoke their corporate operating charter. The room erupts in applause from two hundred local residents.`,
    },
    {
      chapterTitle: 'Sunrise Over the Valley',
      expression: 'neutral',
      bg: 'cliff-overlook',
      camera: 'pan-right',
      characterMotion: 'enter-right',
      mood: 'calm',
      transition: 'panel-wipe',
      cameraNote: 'Epic golden morning panorama above the valley',
      visualPrompt: `standing at scenic cliff overlook looking out over the waking city below, crisp golden morning mist`,
      text: `Standing on the ridge at dawn, looking over the roofs of three thousand homes that get to keep their lights on, you take the first deep breath you've had in six months.`,
    },
    {
      chapterTitle: 'The Next Generation',
      expression: 'talking',
      bg: 'bridge-highway',
      camera: 'pull-out',
      characterMotion: 'walk-left-right',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Warm golden sunset finale across the harbor',
      visualPrompt: `walking beside friends across the suspension bridge at sunset, laughing together, warm cinematic anime outro`,
      text: `Because changing your destiny doesn't take a winning lottery ticket. It takes the courage to stand your ground when everyone else is telling you to fold.`,
    },
  ];

  const horrorMysteryBeats: BlueprintBeat[] = [
    {
      chapterTitle: 'The Wrong Shadow',
      expression: 'neutral',
      bg: 'suburban-street',
      camera: 'zoom-in',
      characterMotion: 'walk-left-right',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Creeping push-in down a foggy midnight avenue',
      visualPrompt: `walking down a desolate foggy street under flickering amber streetlamps, shadow on the pavement stretching toward the wrong angle`,
      text: `It starts with a shadow that moves three seconds after you do. You walk down your street at midnight, stop under the buzzing streetlight, and watch your silhouette on the asphalt take one more slow step forward.`,
    },
    {
      chapterTitle: 'The Cold Archive',
      expression: 'sad',
      bg: 'abandoned-classroom',
      camera: 'pan-right',
      characterMotion: 'stand-idle',
      mood: 'dramatic',
      transition: 'crossfade',
      cameraNote: 'Slow pan across empty desks with cold breath',
      visualPrompt: `standing in an abandoned dusk classroom, breath visible in freezing air, chalkboard covered in faded clawed tally marks`,
      text: `You find a room on the third floor of the east wing that wasn't on the architect's blueprints. The air inside smells like ozone and stagnant iron, and every desk is turned toward the chalkboard like students who never left.`,
    },
    {
      chapterTitle: 'The Echoing Footsteps',
      expression: 'shocked',
      bg: 'hospital-corridor',
      camera: 'crash-zoom',
      characterMotion: 'step-back',
      mood: 'dramatic',
      transition: 'flash-white',
      cameraNote: 'Crash-Zoom down pale cyan flickering ward corridor',
      visualPrompt: `extreme close-up eyes wide in terror looking down a dim flickering cyan hospital corridor, distant tall dark silhouette at far end`,
      propOrCallout: 'BEHIND YOU!',
      sfxCue: 'boom',
      text: `At 1:14 AM in the clinic basement, you hear wet shoes slapping against linoleum twenty paces behind you. You freeze dead in your tracks. The footsteps behind you don't stop.`,
    },
    {
      chapterTitle: 'The Polarized Warning',
      expression: 'talking',
      bg: 'cyber-alley',
      camera: 'pull-out',
      characterMotion: 'enter-left',
      mood: 'rain',
      transition: 'panel-wipe',
      cameraNote: 'Pull-Out revealing taped photograph on rain-slicked wall',
      visualPrompt: `peeling a wet polaroid photo off a brick wall in a rainy neon alley, photo shows the back of his own head sleeping`,
      sfxCue: 'rain',
      text: `Taped to the telephone pole in the wet alley is a fresh Polaroid photo. It shows you sleeping in your own bed, taken from the ceiling angle—stamped with tomorrow's date.`,
    },
    {
      chapterTitle: 'The Security Loop',
      expression: 'shocked',
      bg: 'holo-command',
      camera: 'zoom-in',
      characterMotion: 'close-up-step-in',
      mood: 'dramatic',
      transition: 'crossfade',
      cameraNote: 'Push-in on security terminal showing empty chair',
      visualPrompt: `staring at multi-screen surveillance wall where camera monitor 04 shows him standing, but the chair in room 04 is currently empty`,
      propOrCallout: 'LOOK AT SCREEN 4',
      sfxCue: 'spark',
      text: `You force open the security archive and replay the footage from midnight. Every camera confirms the corridor was empty—except every motion sensor logged ninety kilograms of weight tracking your exact movements.`,
    },
    {
      chapterTitle: 'The Fog Platform',
      expression: 'shocked',
      bg: 'train-station',
      camera: 'crash-zoom',
      characterMotion: 'step-back',
      mood: 'rain',
      transition: 'panel-wipe',
      cameraNote: 'Crash-Zoom on figure standing across train tracks',
      visualPrompt: `standing on rain-soaked train platform looking across the tracks where a tall figure with unnaturally tilted neck stares through thick fog`,
      propOrCallout: 'DON\'T LOOK AWAY',
      sfxCue: 'boom',
      text: `A midnight train glides into the station with zero passengers aboard. Between the foggy yellow pillars on Platform 3, someone stands motionless in the headlight glare, wearing the exact same jacket you put on this morning.`,
    },
    {
      chapterTitle: 'The Stolen Reflection',
      expression: 'sad',
      bg: 'penthouse-glass',
      camera: 'pull-out',
      characterMotion: 'stand-idle',
      mood: 'dramatic',
      transition: 'crossfade',
      cameraNote: 'Pull-Out from glass window where reflection refuses to turn',
      visualPrompt: `hand pressed against high-rise glass window overlooking thunderstorm, reflection in the glass is still facing forward and grinning`,
      text: `High above the city, you lean against the penthouse window to catch your breath. Outside, lightning illuminates the clouds. But in the glass reflection, your double is already smiling back at you.`,
    },
    {
      chapterTitle: 'The Forgotten Torii',
      expression: 'neutral',
      bg: 'ancient-shrine',
      camera: 'zoom-in',
      characterMotion: 'enter-right',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Slow Push-In beneath overgrown midnight torii gates',
      visualPrompt: `kneeling beside ancient crumbling stone shrine lantern in dense midnight bamboo forest, pale blue spiritual wisps circling`,
      sfxCue: 'spark',
      text: `Deep in the mountain forest where town maps go blank, an ancient mossy torii marks the boundary. The inscription carved in stone warns: "Whatever enters uninvited cannot leave until its name is spoken backward."`,
    },
    {
      chapterTitle: 'The Flicker In the Ward',
      expression: 'angry',
      bg: 'hospital-corridor',
      camera: 'shake',
      characterMotion: 'dash-run',
      mood: 'dramatic',
      transition: 'flash-red',
      cameraNote: 'Violent camera shake as fluorescent lamps shatter',
      visualPrompt: `sprinting down dark hospital corridor as ceiling lights explode in sequence behind him, sparks showering off walls`,
      propOrCallout: 'RUN NOW!',
      sfxCue: 'boom',
      text: `Fluorescent tubes pop like gunshots down the hallway, plunging section after section into pitch black. You stop running, turn your flashlight beam directly into the dark, and refuse to close your eyes.`,
    },
    {
      chapterTitle: 'Rooftop Confrontation',
      expression: 'angry',
      bg: 'night-rooftop',
      camera: 'shake',
      characterMotion: 'close-up-step-in',
      mood: 'storm',
      transition: 'flash-white',
      cameraNote: 'Impact shake on rain-slicked rooftop edge under lightning',
      visualPrompt: `shouting defiantly into the swirling storm clouds on wet school rooftop, rain streaming down face, lightning illuminating towering shadow`,
      propOrCallout: 'I AM NOT AFRAID',
      sfxCue: 'boom',
      text: `On the highest roof in town with gale-force rain whipping your jacket, you shout the truth into the tempest: "You don't own this town, and you don't get to feed on anyone else!"`,
    },
    {
      chapterTitle: 'Breaking the Veil',
      expression: 'god-mode',
      bg: 'throne-cathedral',
      camera: 'zoom-in',
      characterMotion: 'close-up-step-in',
      mood: 'power',
      transition: 'zoom-through',
      cameraNote: 'Blinding light beam shattering obsidian gothic shadows',
      visualPrompt: `raising a glowing talisman inside ruined gothic cathedral as dark entity dissolves into ash and violet god-rays`,
      powerAura: true,
      propOrCallout: 'BANISHED!',
      sfxCue: 'spark',
      text: `When you speak the ancient counter-name, the cathedral of shadows fractures like brittle glass. The towering entity shrieks as dawn light bursts through the shattered stained-glass rose window.`,
    },
    {
      chapterTitle: 'First Light on the Bridge',
      expression: 'talking',
      bg: 'bridge-highway',
      camera: 'pull-out',
      characterMotion: 'walk-left-right',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Gentle sunrise pull-out revealing clear blue sky',
      visualPrompt: `walking across suspension bridge in pure golden morning sunlight, fog completely burned away, peaceful anime resolution`,
      text: `By sunrise, the mist is gone. You walk across the bridge feeling the warmth of real sun on your face, knowing that the thing beneath the floorboards was finally put to rest for good.`,
    },
    {
      chapterTitle: 'The Unlocked Door',
      expression: 'neutral',
      bg: 'suburban-street',
      camera: 'zoom-in',
      characterMotion: 'enter-left',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Returning to front porch in warm morning sun',
      visualPrompt: `unlocking the front door of a suburban house in morning golden light, bird singing on telephone wire`,
      text: `You turn the key in your front door. The porch light clicks off automatically. Your shadow on the living room floor matches every step you take, exactly as it should.`,
    },
    {
      chapterTitle: 'The Town Newspaper',
      expression: 'talking',
      bg: 'abandoned-classroom',
      camera: 'pan-left',
      characterMotion: 'stand-idle',
      mood: 'calm',
      transition: 'panel-wipe',
      cameraNote: 'Morning sunlight streaming through clean classroom windows',
      visualPrompt: `reading microfiche archives showing a cold case mystery from 1954 officially marked solved`,
      text: `In the local morning paper, a cold case disappearance from seventy years ago is quietly closed by the county historical society. The town breathes easier without ever knowing why.`,
    },
    {
      chapterTitle: 'The Cold Spring',
      expression: 'neutral',
      bg: 'ancient-shrine',
      camera: 'zoom-in',
      characterMotion: 'stand-idle',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Pure clear spring water flowing over mossy stones',
      visualPrompt: `cupping clear mountain spring water at the restored shrine, morning fireflies vanishing into sunlight`,
      text: `Up at the bamboo shrine, the water in the stone basin flows crystal clear once more. The heavy spiritual cold that hung over the valley has evaporated like morning dew.`,
    },
    {
      chapterTitle: 'The Safe Horizon',
      expression: 'neutral',
      bg: 'cliff-overlook',
      camera: 'pan-right',
      characterMotion: 'close-up-step-in',
      mood: 'calm',
      transition: 'panel-wipe',
      cameraNote: 'Panoramic pan across peaceful sun-drenched valley',
      visualPrompt: `standing at cliff overlook smiling into the gentle morning breeze, coat open, crisp natural color palette`,
      text: `From the high ridge, you watch the school buses and delivery trucks begin their morning routes across the peaceful valley. The darkness wanted you to feel small; instead, it made you brave.`,
    },
    {
      chapterTitle: 'The Ward Reopens',
      expression: 'neutral',
      bg: 'hospital-corridor',
      camera: 'pull-out',
      characterMotion: 'walk-left-right',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Doctors and nurses working in bright warm morning clinic',
      visualPrompt: `walking past bright sunlit hospital windows where families are talking and smiling in normal daylight`,
      text: `Down in the clinic, the flickering fluorescent fixtures have been replaced with warm amber LED panels. The dread that seeped into the walls has been scrubbed clean.`,
    },
    {
      chapterTitle: 'Keeping Watch',
      expression: 'talking',
      bg: 'bridge-highway',
      camera: 'pull-out',
      characterMotion: 'walk-left-right',
      mood: 'calm',
      transition: 'crossfade',
      cameraNote: 'Hopeful anime finale shot walking into a bright future',
      visualPrompt: `walking calmly across suspension bridge with hands in pockets, warm golden rim light, anime closing credits framing`,
      text: `Because once you know what's waiting in the dark, you don't live in fear. You keep your eyes wide open, you keep your promises, and you never look away.`,
    },
  ];

  const beats = isMoneyDrama ? dramaMoneyBeats : isHorrorMystery ? horrorMysteryBeats : scifiBeats;

  const actLabels = [
    'Act I · Spark',
    'Act II · Fracture',
    'Act III · Hunted',
    'Act IV · Crucible',
    'Act V · Ascension',
    'Act VI · Reckoning',
  ];

  const scenes: TimelineScene[] = [];
  let runningSec = 0;

  const hookCore = (promptFlavor || cleanTitle)
    .replace(/^what if\s+/i, '')
    .replace(/\s+/g, ' ')
    .replace(/[?.!]+$/, '')
    .trim();
  const beatOffset = Math.abs(seed) % beats.length;
  const beatUsageCount = new Map<number, number>();
  const safeTitleQuote = `${(cleanTitle.length > 72 ? hookCore.slice(-64).replace(/^\S*\s+/, '') : cleanTitle).replace(/[?.!]+$/, '')}?`;

  const sanitizeExpressionBySentiment = (text: string, fallback: ExpressionId): ExpressionId => {
    const lower = text.toLowerCase();
    const isTenseOrSad = /\b(cry|cried|tears|sorry|alone|quiet|broken|hurt|lost|dead|die|death|blood|threat|betray|fear|afraid|scared|panic|shaking|trembl|warning|danger|cold|empty|stare|silence|ruin|trap|lie|lied|stole|fired|evict|debt|broke|humiliat|mock|judge|laughed at|whisper|wrong|dark)\b/.test(lower);
    const isShock = /\b(wait what|impossible|freeze|froze|gasped|shatter|exploded|sudden|shock|revealed|turned out|secret|nobody knew|billionaire|god|truth)\b/.test(lower);
    const isAngry = /\b(furious|rage|yell|shout|scream|enough|never again|slammed|punched|smashed|destroy|pay for|demand)\b/.test(lower);
    const isJoy = /\b(smiled|smile|grinned|grin|laughed together|relief|peaceful|warm|finally free|celebrat|victory|proud)\b/.test(lower);

    if (fallback === 'god-mode') return fallback;
    if (isAngry) return 'angry';
    if (isShock && (fallback === 'laughing' || fallback === 'neutral')) return 'shocked';
    if (isTenseOrSad && fallback === 'laughing') return isShock ? 'shocked' : 'sad';
    if (isTenseOrSad && fallback === 'pointing') return 'shocked';
    if (!isJoy && fallback === 'laughing') return 'talking';
    return fallback;
  };

  const matchDayNightBackground = (text: string, currentBg: string): string => {
    const lower = text.toLowerCase();
    const wantsDay = /\b(morning|sunrise|noon|afternoon|sunlight|sunlit|bright sky|daylight|golden hour|bell rings|school hallway|classroom)\b/.test(lower);
    const wantsNight = /\b(midnight|3\s*a\.?m|moonlight|stars|pitch black|neon|dark alley|night air|sleepless|at night|tonight)\b/.test(lower);
    const darkBgs = new Set(['night-rooftop', 'stormy-sky', 'cyber-alley', 'cosmic-void', 'holo-command']);
    const dayBgs = new Set(['highschool-hallway', 'suburban-street', 'abandoned-classroom', 'hospital-corridor']);

    if (wantsDay && darkBgs.has(currentBg)) {
      return isMoneyDrama ? 'suburban-street' : 'highschool-hallway';
    }
    if (wantsNight && dayBgs.has(currentBg)) {
      return isHorrorMystery ? 'cyber-alley' : 'night-rooftop';
    }
    return currentBg;
  };

  // Cycle continuation lines so long 10-20m offline stories never repeat verbatim text
  const cycleContinuations = [
    `Hours later, the ripple effect hits even harder—and ${name} notices everyone watching closely.`,
    `Still, the story isn't over yet. Every small reaction adds up to a much bigger turning point.`,
    `Behind closed doors, whispers start turning into real decisions nobody can undo.`,
    `Taking a slow breath, ${name} weighs the risk of staying silent against telling the whole truth.`,
    `What felt like a simple moment minutes ago now changes who can actually be trusted.`,
    `Just when things seem settled, one more unexpected detail flips the entire room upside down.`,
  ];

  const pickedIndices = new Set<number>();
  let prevTemplateIdx = -1;

  for (let idx = 0; idx < targetScenes; idx++) {
    let templateIdx: number;
    if (idx === 0) {
      templateIdx = 0;
    } else if (idx === targetScenes - 1) {
      templateIdx = beats.length - 1;
    } else if (targetScenes <= beats.length) {
      const middleRatio = idx / Math.max(1, targetScenes - 1);
      let candidate = Math.min(beats.length - 2, Math.max(1, Math.round(middleRatio * (beats.length - 1))));
      while (pickedIndices.has(candidate) && candidate < beats.length - 2) {
        candidate += 1;
      }
      while (pickedIndices.has(candidate) && candidate > 1) {
        candidate -= 1;
      }
      templateIdx = candidate;
    } else {
      // Never produce consecutive duplicate scenes when targetScenes > beats.length
      const middlePool = Math.max(1, beats.length - 2);
      const pass = Math.floor((idx - 1) / middlePool);
      const offsetInPass = (idx - 1) % middlePool;
      templateIdx = 1 + ((offsetInPass + (beatOffset + pass * 3)) % middlePool);
      if (templateIdx === prevTemplateIdx) {
        templateIdx = 1 + ((templateIdx) % middlePool);
      }
    }
    prevTemplateIdx = templateIdx;
    pickedIndices.add(templateIdx);

    const beat = beats[templateIdx];
    const actIdx = Math.min(actLabels.length - 1, Math.floor((idx / targetScenes) * actLabels.length));
    const actNumber = actIdx + 1;

    const usedSoFar = (beatUsageCount.get(templateIdx) ?? 0) + 1;
    beatUsageCount.set(templateIdx, usedSoFar);
    const chapterSuffix = usedSoFar > 1 ? ` · Escalation ${usedSoFar}` : '';
    const isGod = beat.expression === 'god-mode' || Boolean(beat.powerAura);

    // Dynamically personalize narration around the chosen Video Title & Hero Name
    // Keep 1m offline builds tight (~150-165 words across 12 unique beats / ~60s) and never slice prompts mid-phrase
    const firstSentence = (beat.text.split(/(?<=[.!?])\s+/)[0] || beat.text).trim();
    const compactBeat = clampedMin <= 1 ? firstSentence : beat.text;
    let customNarration = compactBeat;
    const fullHook = hookCore.trim() || cleanTitle.replace(/[?.!]+$/, '').trim();
    if (idx === 0) {
      customNarration = /sunrise/i.test(fullHook)
        ? `Imagine this: ${fullHook}. Everyone overlooked ${name}—until right now.`
        : `Imagine this: ${fullHook}. Everything felt completely ordinary to ${name}—until right now.`;
    } else if (idx === 2 && clampedMin > 1) {
      customNarration = `${compactBeat} One question hangs in the air: "${safeTitleQuote}"`;
    } else if (idx === Math.floor(targetScenes * 0.55) && clampedMin > 1) {
      customNarration = `${compactBeat} And "${fullHook}" changes everything from here.`;
    } else if (usedSoFar > 1) {
      const ext = cycleContinuations[(idx + usedSoFar) % cycleContinuations.length];
      customNarration = `${ext} ${compactBeat}`;
    } else if (targetScenes > beats.length && idx % 3 === 1 && fullHook) {
      customNarration = `${compactBeat} Every second pushes ${name} deeper into "${fullHook}".`;
    }

    // Pace narration naturally (~155 words per minute) instead of stretching sparse lines across minutes
    const wordCount = customNarration.trim().split(/\s+/).filter(Boolean).length;
    const naturalDur = Math.max(3.6, Math.round(((wordCount / 155) * 60) * 10) / 10);
    const sceneDur =
      clampedMin <= 1
        ? naturalDur
        : targetTotalSec <= targetScenes * 16
        ? idx === targetScenes - 1
          ? Math.max(4.2, Math.round((naturalDur * 1.08) * 10) / 10)
          : Math.min(22, Math.max(4.0, Math.round(((naturalDur + Math.min(avgSecPerScene, naturalDur * 1.25)) / 2) * 10) / 10))
        : Math.min(24, naturalDur);
    runningSec += sceneDur;

    const isEnding = idx === targetScenes - 1;
    let matchedBg = matchDayNightBackground(customNarration, beat.bg);
    const hasStormWords = /\b(storm|thunder|lightning|rain|hurricane|flood|pouring)\b/i.test(customNarration);
    if ((isEnding || !hasStormWords) && matchedBg === 'stormy-sky' && beat.expression !== 'angry') {
      matchedBg = isMoneyDrama ? 'suburban-street' : 'bridge-highway';
    }
    let matchedExpr = sanitizeExpressionBySentiment(customNarration, beat.expression);
    if (isEnding && matchedExpr === 'laughing') {
      matchedExpr = 'talking';
    }
    const matchedMood: SceneMoodId =
      isEnding && beat.mood === 'storm' && !hasStormWords ? 'calm' : beat.mood;

    // Exact matching background artwork per scene location (instant SVG or starter image)
    const imageUrl = resolveBackgroundUrl(matchedBg);

    scenes.push({
      id: `scene-${Date.now()}-${idx}-${seed % 1000}`,
      chapterNumber: idx + 1,
      actNumber,
      chapterTitle: `${beat.chapterTitle}${chapterSuffix}`,
      narration: customNarration,
      expression: matchedExpr,
      backgroundPreset: matchedBg,
      backgroundUrl: imageUrl,
      spriteUrl: imageUrl,
      spriteOpenUrl: imageUrl,
      durationSec: sceneDur,
      cameraMotion: beat.camera,
      characterMotion: beat.characterMotion || 'stand-idle',
      characterX: 0,
      characterScale: 1,
      flipHorizontal: idx % 5 === 2,
      lipSync: false,
      cameraNote: `${actLabels[actIdx]} · ${beat.cameraNote}`,
      powerAura: isGod,
      visualPrompt: `${beat.visualPrompt}, story theme: ${fullHook}`,
      mood: matchedMood,
      transitionType: beat.transition,
      propOrCallout: beat.propOrCallout,
      sfxCue: beat.sfxCue || 'whoosh',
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
