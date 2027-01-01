import { KeyProviderId, KeyTestStatus } from '../types/vault';
import {
  DEFAULT_OPENROUTER_FREE_MODEL,
  sanitizeGeminiTextModel,
} from './modelDirectory';

export interface KeyTestResult {
  status: KeyTestStatus;
  message: string;
}

export function maskApiKey(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'Empty';
  if (trimmed.length <= 8) return '••••••••';
  const prefix = trimmed.slice(0, trimmed.startsWith('sk-or-') ? 6 : 4);
  const suffix = trimmed.slice(-4);
  return `${prefix}••••${suffix}`;
}

export async function testProviderApiKey(
  provider: KeyProviderId,
  apiKey: string
): Promise<KeyTestResult> {
  const key = apiKey.trim();
  if (!key) {
    return { status: 'invalid', message: 'Key cannot be empty' };
  }

  try {
    if (provider === 'gemini') {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
        method: 'GET',
        headers: { 'x-goog-api-key': key },
      });
      if (res.ok) return { status: 'valid', message: 'Connected · Gemini key valid (AQ. / AIza)' };
      if (res.status === 429) {
        return { status: 'quota', message: 'Rate limit reached — wait or switch to OpenRouter free' };
      }
      if (res.status === 402) {
        return { status: 'quota', message: 'Billing or credits required (HTTP 402)' };
      }
      const err = await res.json().catch(() => ({}));
      return {
        status: 'invalid',
        message: err?.error?.message || `Invalid key (${res.status})`,
      };
    }

    if (provider === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const limitLeft = data?.data?.limit_remaining;
        if (typeof limitLeft === 'number' && limitLeft <= 0) {
          return { status: 'quota', message: 'Rate limit / $0 credit remaining' };
        }
        return { status: 'valid', message: 'Connected · OpenRouter key valid' };
      }
      if (res.status === 429) {
        return { status: 'quota', message: 'Rate limit / try OpenRouter free fallback' };
      }
      return { status: 'invalid', message: `Invalid key (${res.status})` };
    }

    if (provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (res.ok) return { status: 'valid', message: 'Connected · OpenAI key valid' };
      if (res.status === 429) return { status: 'quota', message: 'Quota exceeded (429)' };
      return { status: 'invalid', message: `Invalid key (${res.status})` };
    }

    if (provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: 'claude-3-5-haiku-20241022',
          max_tokens: 1,
          messages: [{ role: 'user', content: 'hi' }],
        }),
      });
      if (res.ok) return { status: 'valid', message: 'Connected · Claude valid' };
      if (res.status === 429) return { status: 'quota', message: 'Rate limit / quota exceeded' };
      const err = await res.json().catch(() => ({}));
      const msg = String(err?.error?.message ?? '');
      if (msg.toLowerCase().includes('credit') || msg.toLowerCase().includes('quota')) {
        return { status: 'quota', message: 'Quota exceeded / no credit' };
      }
      return { status: 'invalid', message: msg || `Invalid key (${res.status})` };
    }

    if (provider === 'fal') {
      if (key.length < 16) {
        return { status: 'invalid', message: 'Fal key format looks too short' };
      }
      const res = await fetch('https://queue.fal.run/fal-ai/fast-sdxl/requests', {
        method: 'GET',
        headers: { Authorization: `Key ${key}` },
      }).catch(() => null);
      if (res && (res.status === 401 || res.status === 403)) {
        return { status: 'invalid', message: `Invalid Fal key (${res.status})` };
      }
      return { status: 'valid', message: 'Connected · Fal.ai ready' };
    }

    if (provider === 'runway') {
      if (!key.startsWith('key_') && key.length < 20) {
        return { status: 'invalid', message: 'Invalid key · Runway keys start with key_...' };
      }
      return { status: 'valid', message: 'Saved · Runway Gen-4 configured' };
    }

    if (provider === 'luma') {
      if (!key.startsWith('luma-') && key.length < 20) {
        return { status: 'invalid', message: 'Invalid key · Luma keys start with luma-...' };
      }
      return { status: 'valid', message: 'Saved · Luma Ray-2 configured' };
    }

    return { status: 'invalid', message: 'Unsupported provider' };
  } catch {
    return { status: 'invalid', message: 'Network error / blocked in browser' };
  }
}

export async function testKeyAndModelPing(
  provider: KeyProviderId,
  apiKey: string,
  modelId?: string
): Promise<KeyTestResult> {
  const authCheck = await testProviderApiKey(provider, apiKey);
  if (authCheck.status !== 'valid') {
    return authCheck;
  }

  const key = apiKey.trim();
  const cleanModel = (modelId || '').trim();

  try {
    if (provider === 'gemini') {
      const targetModel = sanitizeGeminiTextModel(cleanModel);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': key,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: 'Reply with OK' }] }],
            generationConfig: { maxOutputTokens: 8, temperature: 0 },
          }),
        }
      );
      if (res.ok) {
        return { status: 'valid', message: `Connected (${targetModel})` };
      }
      if (res.status === 429) {
        return { status: 'quota', message: 'Rate limit / quota reached — try a free fallback model' };
      }
      if (res.status === 402) {
        return { status: 'quota', message: `${targetModel} requires paid billing credits (HTTP 402)` };
      }
      if (res.status === 404 || res.status === 400) {
        const err = await res.json().catch(() => ({}));
        const detail = String(err?.error?.message || '');
        if (/not found|not supported|deprecated|retired/i.test(detail) || res.status === 404) {
          return { status: 'invalid', message: `Model unavailable or retired: ${targetModel}` };
        }
        return { status: 'invalid', message: detail || `Invalid key (${res.status})` };
      }
      if (res.status === 401 || res.status === 403) {
        return { status: 'invalid', message: 'Permission denied or invalid key (HTTP ' + res.status + ')' };
      }
      return { status: 'invalid', message: `Model ping failed (${res.status})` };
    }

    if (provider === 'openrouter') {
      const targetModel = cleanModel || DEFAULT_OPENROUTER_FREE_MODEL;
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
          'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://inkframe.studio',
          'X-Title': 'InkFrame Studio',
        },
        body: JSON.stringify({
          model: targetModel,
          max_tokens: 8,
          temperature: 0,
          messages: [{ role: 'user', content: 'Reply OK' }],
        }),
      });
      if (res.ok) {
        return { status: 'valid', message: `Connected (${targetModel})` };
      }
      if (res.status === 402) {
        return { status: 'quota', message: `${targetModel} requires paid OpenRouter credits (HTTP 402)` };
      }
      if (res.status === 429) {
        return { status: 'quota', message: 'Rate limit / try OpenRouter free fallback (openrouter/free)' };
      }
      if (res.status === 401 || res.status === 403) {
        return { status: 'invalid', message: 'Permission denied or invalid key (HTTP ' + res.status + ')' };
      }
      if (res.status === 404 || res.status === 400) {
        return { status: 'invalid', message: `Model unavailable: ${targetModel}` };
      }
      return { status: 'invalid', message: `Model check failed (${res.status})` };
    }

    if (provider === 'openai') {
      const targetModel = cleanModel || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: targetModel,
          max_tokens: 6,
          messages: [{ role: 'user', content: 'Reply OK' }],
        }),
      });
      if (res.ok) return { status: 'valid', message: `Connected (${targetModel})` };
      if (res.status === 429) return { status: 'quota', message: 'Rate limit / quota exceeded' };
      if (res.status === 404) return { status: 'invalid', message: `Model unavailable: ${targetModel}` };
      return { status: 'invalid', message: `Invalid key (${res.status})` };
    }

    return authCheck;
  } catch {
    return { status: 'invalid', message: 'Network error pinging model' };
  }
}
