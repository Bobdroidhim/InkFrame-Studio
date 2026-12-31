import { KeyProviderId, KeyTestStatus } from '../types/vault';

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
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`
      );
      if (res.ok) return { status: 'valid', message: 'Active · Gemini connected' };
      if (res.status === 429) return { status: 'quota', message: 'Quota exceeded' };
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
          return { status: 'quota', message: 'Quota exceeded / $0 left' };
        }
        return { status: 'valid', message: 'Active · OpenRouter connected' };
      }
      if (res.status === 429) return { status: 'quota', message: 'Quota exceeded' };
      return { status: 'invalid', message: `Invalid key (${res.status})` };
    }

    if (provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (res.ok) return { status: 'valid', message: 'Active · OpenAI connected' };
      if (res.status === 429) return { status: 'quota', message: 'Quota exceeded' };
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
      if (res.ok) return { status: 'valid', message: 'Active · Claude connected' };
      if (res.status === 429) return { status: 'quota', message: 'Quota exceeded' };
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
      return { status: 'valid', message: 'Active · Fal.ai 4K / Kling / Veo ready' };
    }

    if (provider === 'runway') {
      if (!key.startsWith('key_') && key.length < 20) {
        return { status: 'invalid', message: 'Runway API keys start with key_...' };
      }
      return { status: 'valid', message: 'Saved · Runway Gen-4 Turbo configured' };
    }

    if (provider === 'luma') {
      if (!key.startsWith('luma-') && key.length < 20) {
        return { status: 'invalid', message: 'Luma API keys start with luma-...' };
      }
      return { status: 'valid', message: 'Saved · Luma Ray-2 Video configured' };
    }

    return { status: 'invalid', message: 'Unsupported provider' };
  } catch {
    return { status: 'invalid', message: 'Network error / blocked in browser' };
  }
}
