import { TextProvider } from '../types/studio';
import { KeyProviderId } from '../types/vault';

export type ModelDirectoryProvider = 'openrouter' | 'gemini' | 'openai' | 'anthropic';

export interface UnifiedModelEntry {
  id: string;
  name: string;
  provider: ModelDirectoryProvider;
  contextLength: number;
  promptPricePerM: number | null;
  completionPricePerM: number | null;
  isFree: boolean;
  supportsImage: boolean;
  createdAt?: number;
  pinned?: boolean;
  description?: string;
}

export interface ModelDirectoryCache {
  models: UnifiedModelEntry[];
  openRouterFetchedAt: number | null;
  geminiFetchedAt: number | null;
  openAiFetchedAt: number | null;
  anthropicFetchedAt: number | null;
  sourceStatus: {
    openrouter: 'live' | 'cached' | 'default';
    gemini: 'live' | 'cached' | 'default';
    openai: 'live' | 'cached' | 'default';
    anthropic: 'live' | 'cached' | 'default';
  };
}

export const MODEL_DIRECTORY_CACHE_KEY = 'inkframe_model_directory_v1';
export const MODEL_DIRECTORY_TTL_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_OPENROUTER_FREE_MODEL = 'openrouter/free';

export const PINNED_OPENROUTER_FREE_IDS = [
  'openrouter/free',
  'z-ai/glm-5.3:free',
  'google/gemma-4-31b-it:free',
];

export const RETIRED_GEMINI_PATTERNS: RegExp[] = [
  /^gemini-2\.5-flash$/i,
  /^gemini-2\.5-flash-preview/i,
  /^gemini-2\.5-flash-lite$/i,
  /^gemini-2\.5-pro/i,
  /^gemini-2\.0-flash/i,
  /^gemini-1\.5-/i,
  /^gemini-1\.0-/i,
  /^gemini-pro$/i,
];

export function isRetiredGeminiModel(modelId?: string): boolean {
  const clean = (modelId || '').trim().replace(/^models\//i, '');
  if (!clean) return false;
  return RETIRED_GEMINI_PATTERNS.some((rx) => rx.test(clean));
}

export function sanitizeGeminiTextModel(modelId?: string): string {
  const clean = (modelId || '').trim().replace(/^models\//i, '');
  if (!clean || isRetiredGeminiModel(clean)) {
    return DEFAULT_GEMINI_TEXT_MODEL;
  }
  return clean;
}

export const ACTIVE_GEMINI_DEFAULTS: UnifiedModelEntry[] = [
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash-Lite',
    provider: 'gemini',
    contextLength: 1_000_000,
    promptPricePerM: 0,
    completionPricePerM: 0,
    isFree: true,
    supportsImage: false,
    pinned: true,
    createdAt: 1767225600,
    description: 'Recommended free-tier default for fast script & scene direction.',
  },
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    provider: 'gemini',
    contextLength: 1_000_000,
    promptPricePerM: 0,
    completionPricePerM: 0,
    isFree: true,
    supportsImage: false,
    pinned: true,
    createdAt: 1767312000,
    description: 'Balanced reasoning and creative writing model for Google AI Studio.',
  },
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    provider: 'gemini',
    contextLength: 1_000_000,
    promptPricePerM: 0,
    completionPricePerM: 0,
    isFree: true,
    supportsImage: false,
    pinned: true,
    createdAt: 1767398400,
    description: 'High-capability Gemini model for complex multi-character scripts.',
  },
];

export const DEFAULT_OPENROUTER_MODELS: UnifiedModelEntry[] = [
  {
    id: 'openrouter/free',
    name: 'OpenRouter Free Auto-Router',
    provider: 'openrouter',
    contextLength: 128_000,
    promptPricePerM: 0,
    completionPricePerM: 0,
    isFree: true,
    supportsImage: false,
    pinned: true,
    createdAt: 1767225600,
    description: 'Automatically routes to the fastest available free model with zero billing.',
  },
  {
    id: 'z-ai/glm-5.3:free',
    name: 'Z.ai GLM 5.3 (Free)',
    provider: 'openrouter',
    contextLength: 128_000,
    promptPricePerM: 0,
    completionPricePerM: 0,
    isFree: true,
    supportsImage: false,
    pinned: true,
    createdAt: 1767139200,
    description: 'Structured JSON storyteller with strong dialogue continuity.',
  },
  {
    id: 'google/gemma-4-31b-it:free',
    name: 'Gemma 4 31B Instruct (Free)',
    provider: 'openrouter',
    contextLength: 128_000,
    promptPricePerM: 0,
    completionPricePerM: 0,
    isFree: true,
    supportsImage: false,
    pinned: true,
    createdAt: 1767052800,
    description: 'Strong open-weight fallback for story beats and narration.',
  },
];

export const DEFAULT_OPENAI_MODELS: UnifiedModelEntry[] = [
  {
    id: 'gpt-4.1',
    name: 'GPT-4.1',
    provider: 'openai',
    contextLength: 1_047_576,
    promptPricePerM: 2.0,
    completionPricePerM: 8.0,
    isFree: false,
    supportsImage: false,
    pinned: true,
    createdAt: 1767139200,
    description: 'Flagship OpenAI model for structured dialogue and long scripts.',
  },
  {
    id: 'gpt-4.1-mini',
    name: 'GPT-4.1 Mini',
    provider: 'openai',
    contextLength: 1_047_576,
    promptPricePerM: 0.4,
    completionPricePerM: 1.6,
    isFree: false,
    supportsImage: false,
    pinned: true,
    createdAt: 1767139100,
    description: 'Low-cost fast GPT model for rapid scene breakdowns.',
  },
  {
    id: 'gpt-4o',
    name: 'GPT-4o',
    provider: 'openai',
    contextLength: 128_000,
    promptPricePerM: 2.5,
    completionPricePerM: 10.0,
    isFree: false,
    supportsImage: false,
    pinned: true,
    createdAt: 1767052800,
    description: 'Versatile multimodal OpenAI flagship.',
  },
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'openai',
    contextLength: 128_000,
    promptPricePerM: 0.15,
    completionPricePerM: 0.6,
    isFree: false,
    supportsImage: false,
    pinned: true,
    createdAt: 1767052700,
    description: 'Compact budget GPT model for fast drafts.',
  },
  {
    id: 'o3-mini',
    name: 'o3-mini',
    provider: 'openai',
    contextLength: 200_000,
    promptPricePerM: 1.1,
    completionPricePerM: 4.4,
    isFree: false,
    supportsImage: false,
    pinned: false,
    createdAt: 1767000000,
    description: 'Reasoning model for complex plot pacing and continuity.',
  },
];

export const DEFAULT_ANTHROPIC_MODELS: UnifiedModelEntry[] = [
  {
    id: 'claude-sonnet-4-20250514',
    name: 'Claude Sonnet 4',
    provider: 'anthropic',
    contextLength: 200_000,
    promptPricePerM: 3.0,
    completionPricePerM: 15.0,
    isFree: false,
    supportsImage: false,
    pinned: true,
    createdAt: 1767225600,
    description: 'Balanced Claude model ideal for natural storytelling and pacing.',
  },
  {
    id: 'claude-3-7-sonnet-20250219',
    name: 'Claude 3.7 Sonnet',
    provider: 'anthropic',
    contextLength: 200_000,
    promptPricePerM: 3.0,
    completionPricePerM: 15.0,
    isFree: false,
    supportsImage: false,
    pinned: true,
    createdAt: 1767139200,
    description: 'Strong narrative writing and JSON scene direction.',
  },
  {
    id: 'claude-3-5-sonnet-20241022',
    name: 'Claude 3.5 Sonnet',
    provider: 'anthropic',
    contextLength: 200_000,
    promptPricePerM: 3.0,
    completionPricePerM: 15.0,
    isFree: false,
    supportsImage: false,
    pinned: true,
    createdAt: 1767052800,
    description: 'Proven creative scriptwriting default.',
  },
  {
    id: 'claude-3-5-haiku-20241022',
    name: 'Claude 3.5 Haiku',
    provider: 'anthropic',
    contextLength: 200_000,
    promptPricePerM: 0.8,
    completionPricePerM: 4.0,
    isFree: false,
    supportsImage: false,
    pinned: true,
    createdAt: 1767052700,
    description: 'Fast, lower-cost Claude option for snappy beats.',
  },
];

export interface ProviderDashboardInfo {
  name: string;
  dashboardLabel: string;
  keysUrl: string;
  billingOrLimitsUrl: string;
}

export const PROVIDER_DASHBOARD_LINKS: Record<
  KeyProviderId | Exclude<TextProvider, 'browser'>,
  ProviderDashboardInfo
> = {
  openrouter: {
    name: 'OpenRouter',
    dashboardLabel: 'Open OpenRouter Dashboard',
    keysUrl: 'https://openrouter.ai/settings/keys',
    billingOrLimitsUrl: 'https://openrouter.ai/models',
  },
  gemini: {
    name: 'Google Gemini',
    dashboardLabel: 'Open Google Gemini Dashboard',
    keysUrl: 'https://aistudio.google.com/apikey',
    billingOrLimitsUrl: 'https://ai.dev/rate-limit',
  },
  openai: {
    name: 'OpenAI',
    dashboardLabel: 'Open OpenAI Dashboard',
    keysUrl: 'https://platform.openai.com/account/billing',
    billingOrLimitsUrl: 'https://platform.openai.com/account/billing',
  },
  anthropic: {
    name: 'Anthropic',
    dashboardLabel: 'Open Anthropic Dashboard',
    keysUrl: 'https://console.anthropic.com/settings/billing',
    billingOrLimitsUrl: 'https://console.anthropic.com/settings/billing',
  },
  fal: {
    name: 'Fal.ai',
    dashboardLabel: 'Open Fal.ai Dashboard',
    keysUrl: 'https://fal.ai/dashboard/keys',
    billingOrLimitsUrl: 'https://fal.ai/dashboard/billing',
  },
  runway: {
    name: 'Runway',
    dashboardLabel: 'Open Runway Dashboard',
    keysUrl: 'https://app.runwayml.com/settings/api-keys',
    billingOrLimitsUrl: 'https://app.runwayml.com/settings/billing',
  },
  luma: {
    name: 'Luma',
    dashboardLabel: 'Open Luma Dashboard',
    keysUrl: 'https://lumalabs.ai/dream-machine/api/keys',
    billingOrLimitsUrl: 'https://lumalabs.ai/dream-machine/api/keys',
  },
};

function parsePricePerM(raw?: string | number | null): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return n * 1_000_000;
}

export function formatContextWindow(tokens?: number): string {
  if (!tokens || !Number.isFinite(tokens) || tokens <= 0) return 'N/A';
  if (tokens >= 1_000_000) {
    const m = tokens / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (tokens >= 1000) {
    return `${Math.round(tokens / 1000)}K`;
  }
  return String(tokens);
}

export function formatPricePerM(
  promptPerM: number | null,
  completionPerM: number | null,
  isFree: boolean
): string {
  if (isFree) return '$0.00 Free';
  const fmt = (val: number | null) => {
    if (val === null || !Number.isFinite(val)) return '—';
    if (val === 0) return '$0.00';
    if (val < 0.01) return `<$0.01`;
    if (val < 1) return `$${val.toFixed(2)}`;
    return `$${val.toFixed(2)}`;
  };
  return `${fmt(promptPerM)} / ${fmt(completionPerM)}`;
}

export function loadCachedModelDirectory(): ModelDirectoryCache {
  const defaults: ModelDirectoryCache = {
    models: [
      ...ACTIVE_GEMINI_DEFAULTS,
      ...DEFAULT_OPENROUTER_MODELS,
      ...DEFAULT_OPENAI_MODELS,
      ...DEFAULT_ANTHROPIC_MODELS,
    ],
    openRouterFetchedAt: null,
    geminiFetchedAt: null,
    openAiFetchedAt: null,
    anthropicFetchedAt: null,
    sourceStatus: {
      openrouter: 'default',
      gemini: 'default',
      openai: 'default',
      anthropic: 'default',
    },
  };
  try {
    const raw = localStorage.getItem(MODEL_DIRECTORY_CACHE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ModelDirectoryCache>;
    if (!Array.isArray(parsed.models) || parsed.models.length === 0) return defaults;
    const valid = parsed.models.filter(
      (m) =>
        m &&
        typeof m.id === 'string' &&
        (m.provider !== 'gemini' || !isRetiredGeminiModel(m.id))
    );
    const merged = mergePinnedDefaults(valid);
    return {
      models: merged,
      openRouterFetchedAt:
        typeof parsed.openRouterFetchedAt === 'number' ? parsed.openRouterFetchedAt : null,
      geminiFetchedAt:
        typeof parsed.geminiFetchedAt === 'number' ? parsed.geminiFetchedAt : null,
      openAiFetchedAt:
        typeof parsed.openAiFetchedAt === 'number' ? parsed.openAiFetchedAt : null,
      anthropicFetchedAt:
        typeof parsed.anthropicFetchedAt === 'number' ? parsed.anthropicFetchedAt : null,
      sourceStatus: {
        openrouter: parsed.openRouterFetchedAt ? 'cached' : 'default',
        gemini: parsed.geminiFetchedAt ? 'cached' : 'default',
        openai: parsed.openAiFetchedAt ? 'cached' : 'default',
        anthropic: parsed.anthropicFetchedAt ? 'cached' : 'default',
      },
    };
  } catch {
    return defaults;
  }
}

export function saveCachedModelDirectory(cache: ModelDirectoryCache): void {
  try {
    localStorage.setItem(MODEL_DIRECTORY_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore quota errors
  }
}

function mergePinnedDefaults(models: UnifiedModelEntry[]): UnifiedModelEntry[] {
  const byKey = new Map<string, UnifiedModelEntry>();
  for (const m of models) {
    byKey.set(`${m.provider}:${m.id}`, m);
  }
  for (const def of ACTIVE_GEMINI_DEFAULTS) {
    const k = `gemini:${def.id}`;
    const existing = byKey.get(k);
    byKey.set(k, existing ? { ...existing, pinned: true } : def);
  }
  for (const def of DEFAULT_OPENROUTER_MODELS) {
    const k = `openrouter:${def.id}`;
    const existing = byKey.get(k);
    byKey.set(k, existing ? { ...existing, pinned: true, isFree: true } : def);
  }
  for (const def of DEFAULT_OPENAI_MODELS) {
    const k = `openai:${def.id}`;
    const existing = byKey.get(k);
    byKey.set(
      k,
      existing
        ? {
            ...existing,
            promptPricePerM: existing.promptPricePerM ?? def.promptPricePerM,
            completionPricePerM: existing.completionPricePerM ?? def.completionPricePerM,
            contextLength: existing.contextLength || def.contextLength,
            isFree: false,
            pinned: def.pinned,
          }
        : def
    );
  }
  for (const def of DEFAULT_ANTHROPIC_MODELS) {
    const k = `anthropic:${def.id}`;
    const existing = byKey.get(k);
    byKey.set(
      k,
      existing
        ? {
            ...existing,
            promptPricePerM: existing.promptPricePerM ?? def.promptPricePerM,
            completionPricePerM: existing.completionPricePerM ?? def.completionPricePerM,
            contextLength: existing.contextLength || def.contextLength,
            isFree: false,
            pinned: def.pinned,
          }
        : def
    );
  }
  return Array.from(byKey.values());
}

interface RawOpenRouterModel {
  id: string;
  name?: string;
  description?: string;
  context_length?: number;
  created?: number;
  pricing?: { prompt?: string; completion?: string };
  architecture?: { modality?: string; output_modalities?: string[] };
}

export async function fetchLiveOpenRouterDirectory(
  apiKey?: string
): Promise<UnifiedModelEntry[]> {
  const headers: Record<string, string> = {};
  if (apiKey && apiKey.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  const res = await fetch('https://openrouter.ai/api/v1/models', {
    method: 'GET',
    headers,
  });
  if (!res.ok) {
    throw new Error(`OpenRouter model catalog request failed (${res.status}).`);
  }
  const json = (await res.json()) as { data?: RawOpenRouterModel[] };
  const rawList = Array.isArray(json.data) ? json.data : [];

  return rawList
    .filter((m) => Boolean(m?.id))
    .map((m) => {
      const promptRaw = String(m.pricing?.prompt ?? '').trim();
      const completionRaw = String(m.pricing?.completion ?? '').trim();
      const isZeroPrompt = promptRaw === '0' || promptRaw === '0.0' || Number(promptRaw) === 0 && promptRaw !== '';
      const isZeroCompletion =
        completionRaw === '0' ||
        completionRaw === '0.0' ||
        (Number(completionRaw) === 0 && completionRaw !== '');
      const isFree =
        m.id === 'openrouter/free' ||
        m.id.endsWith(':free') ||
        (isZeroPrompt && isZeroCompletion);

      const modality = (m.architecture?.modality ?? '').toLowerCase();
      const outMods = (m.architecture?.output_modalities ?? []).map((x) => x.toLowerCase());
      const idLower = m.id.toLowerCase();
      const supportsImage =
        outMods.includes('image') ||
        modality.includes('->image') ||
        idLower.includes('flux') ||
        idLower.includes('imagen') ||
        idLower.includes('image-gen') ||
        idLower.includes('gpt-image');

      return {
        id: m.id,
        name: m.name || m.id,
        provider: 'openrouter' as const,
        contextLength: typeof m.context_length === 'number' ? m.context_length : 0,
        promptPricePerM: isFree ? 0 : parsePricePerM(m.pricing?.prompt),
        completionPricePerM: isFree ? 0 : parsePricePerM(m.pricing?.completion),
        isFree,
        supportsImage,
        createdAt: typeof m.created === 'number' ? m.created : undefined,
        pinned: PINNED_OPENROUTER_FREE_IDS.includes(m.id),
        description: m.description,
      };
    });
}

interface RawGeminiModel {
  name?: string;
  displayName?: string;
  description?: string;
  inputTokenLimit?: number;
  supportedGenerationMethods?: string[];
}

export async function fetchLiveGeminiDirectory(apiKey: string): Promise<UnifiedModelEntry[]> {
  const key = apiKey.trim();
  if (!key) {
    return [...ACTIVE_GEMINI_DEFAULTS];
  }
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
    method: 'GET',
    headers: {
      'x-goog-api-key': key,
    },
  });
  if (!res.ok) {
    throw new Error(`Gemini model list request failed (${res.status}).`);
  }
  const json = (await res.json()) as { models?: RawGeminiModel[] };
  const rawList = Array.isArray(json.models) ? json.models : [];

  const filtered: UnifiedModelEntry[] = rawList
    .filter((m) => {
      const methods = m.supportedGenerationMethods ?? [];
      if (!methods.includes('generateContent')) return false;
      const cleanId = (m.name || '').replace(/^models\//i, '').trim();
      if (!cleanId) return false;
      if (isRetiredGeminiModel(cleanId)) return false;
      if (/embedding|aqa|tts|audio|live/i.test(cleanId)) return false;
      return true;
    })
    .map((m) => {
      const cleanId = (m.name || '').replace(/^models\//i, '').trim();
      const isFlashFreeTier = /flash|lite|hydrogen/i.test(cleanId) && !/pro-paid|ultra/i.test(cleanId);
      const isPinned = ACTIVE_GEMINI_DEFAULTS.some((d) => d.id === cleanId);
      return {
        id: cleanId,
        name: m.displayName || cleanId,
        provider: 'gemini' as const,
        contextLength: typeof m.inputTokenLimit === 'number' ? m.inputTokenLimit : 1_000_000,
        promptPricePerM: isFlashFreeTier ? 0 : null,
        completionPricePerM: isFlashFreeTier ? 0 : null,
        isFree: isFlashFreeTier,
        supportsImage: /image|nano-banana/i.test(cleanId),
        pinned: isPinned,
        description: m.description,
      };
    });

  // Always keep safe active Gemini defaults pinned at the top
  const existingIds = new Set(filtered.map((x) => x.id));
  const combined = [...ACTIVE_GEMINI_DEFAULTS.filter((d) => !existingIds.has(d.id)), ...filtered];
  return combined;
}

interface RawOpenAIModel {
  id?: string;
  created?: number;
}

export async function fetchLiveOpenAIDirectory(apiKey: string): Promise<UnifiedModelEntry[]> {
  const key = apiKey.trim();
  if (!key) return [...DEFAULT_OPENAI_MODELS];

  const res = await fetch('https://api.openai.com/v1/models', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${key}`,
    },
  });
  if (!res.ok) {
    throw new Error(`OpenAI model list request failed (${res.status}).`);
  }
  const json = (await res.json()) as { data?: RawOpenAIModel[] };
  const rawList = Array.isArray(json.data) ? json.data : [];

  const filtered: UnifiedModelEntry[] = rawList
    .filter((m) => {
      const id = (m.id || '').toLowerCase();
      if (!id) return false;
      if (!/^(gpt-|o1|o3|o4|chatgpt-4o)/.test(id)) return false;
      if (/audio|realtime|transcribe|tts|whisper|embedding|moderation|dall-e|sora|image|search-preview/.test(id)) {
        return false;
      }
      return true;
    })
    .map((m) => {
      const id = String(m.id);
      const known = DEFAULT_OPENAI_MODELS.find((d) => d.id === id);
      return {
        id,
        name: known?.name || id,
        provider: 'openai' as const,
        contextLength: known?.contextLength ?? 128_000,
        promptPricePerM: known?.promptPricePerM ?? null,
        completionPricePerM: known?.completionPricePerM ?? null,
        isFree: false,
        supportsImage: false,
        createdAt: typeof m.created === 'number' ? m.created : undefined,
        pinned: Boolean(known?.pinned),
      };
    });

  const existingIds = new Set(filtered.map((x) => x.id));
  return [...DEFAULT_OPENAI_MODELS.filter((d) => !existingIds.has(d.id)), ...filtered];
}

interface RawAnthropicModel {
  id?: string;
  display_name?: string;
  created_at?: string;
}

export async function fetchLiveAnthropicDirectory(apiKey: string): Promise<UnifiedModelEntry[]> {
  const key = apiKey.trim();
  if (!key) return [...DEFAULT_ANTHROPIC_MODELS];

  const res = await fetch('https://api.anthropic.com/v1/models', {
    method: 'GET',
    headers: {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
  });
  if (!res.ok) {
    throw new Error(`Anthropic model list request failed (${res.status}).`);
  }
  const json = (await res.json()) as { data?: RawAnthropicModel[] };
  const rawList = Array.isArray(json.data) ? json.data : [];

  const filtered: UnifiedModelEntry[] = rawList
    .filter((m) => Boolean(m?.id))
    .map((m) => {
      const id = String(m.id);
      const known = DEFAULT_ANTHROPIC_MODELS.find((d) => d.id === id);
      const parsedCreated = m.created_at ? Math.floor(Date.parse(m.created_at) / 1000) : undefined;
      return {
        id,
        name: m.display_name || known?.name || id,
        provider: 'anthropic' as const,
        contextLength: known?.contextLength ?? 200_000,
        promptPricePerM: known?.promptPricePerM ?? null,
        completionPricePerM: known?.completionPricePerM ?? null,
        isFree: false,
        supportsImage: false,
        createdAt: Number.isFinite(parsedCreated) ? parsedCreated : known?.createdAt,
        pinned: Boolean(known?.pinned),
      };
    });

  const existingIds = new Set(filtered.map((x) => x.id));
  return [...DEFAULT_ANTHROPIC_MODELS.filter((d) => !existingIds.has(d.id)), ...filtered];
}

export async function refreshModelDirectory(options: {
  force?: boolean;
  geminiKey?: string;
  openrouterKey?: string;
  openaiKey?: string;
  anthropicKey?: string;
}): Promise<ModelDirectoryCache> {
  const cached = loadCachedModelDirectory();
  const now = Date.now();
  const openRouterStale =
    Boolean(options.force) ||
    !cached.openRouterFetchedAt ||
    now - cached.openRouterFetchedAt > MODEL_DIRECTORY_TTL_MS;
  const geminiStale =
    Boolean(options.force) ||
    !cached.geminiFetchedAt ||
    now - cached.geminiFetchedAt > MODEL_DIRECTORY_TTL_MS;
  const openAiStale =
    Boolean(options.force) ||
    !cached.openAiFetchedAt ||
    now - cached.openAiFetchedAt > MODEL_DIRECTORY_TTL_MS;
  const anthropicStale =
    Boolean(options.force) ||
    !cached.anthropicFetchedAt ||
    now - cached.anthropicFetchedAt > MODEL_DIRECTORY_TTL_MS;

  let nextOpenRouterModels = cached.models.filter((m) => m.provider === 'openrouter');
  let nextOpenRouterFetchedAt = cached.openRouterFetchedAt;
  let orStatus: 'live' | 'cached' | 'default' = cached.openRouterFetchedAt ? 'cached' : 'default';

  let nextGeminiModels = cached.models.filter((m) => m.provider === 'gemini');
  let nextGeminiFetchedAt = cached.geminiFetchedAt;
  let geminiStatus: 'live' | 'cached' | 'default' = cached.geminiFetchedAt ? 'cached' : 'default';

  let nextOpenAiModels = cached.models.filter((m) => m.provider === 'openai');
  let nextOpenAiFetchedAt = cached.openAiFetchedAt;
  let openAiStatus: 'live' | 'cached' | 'default' = cached.openAiFetchedAt ? 'cached' : 'default';

  let nextAnthropicModels = cached.models.filter((m) => m.provider === 'anthropic');
  let nextAnthropicFetchedAt = cached.anthropicFetchedAt;
  let anthropicStatus: 'live' | 'cached' | 'default' = cached.anthropicFetchedAt
    ? 'cached'
    : 'default';

  const tasks: Array<Promise<void>> = [];

  if (openRouterStale) {
    tasks.push(
      fetchLiveOpenRouterDirectory(options.openrouterKey)
        .then((list) => {
          if (list.length > 0) {
            nextOpenRouterModels = list;
            nextOpenRouterFetchedAt = Date.now();
            orStatus = 'live';
          }
        })
        .catch(() => {
          // Gracefully fall back to cached or default list
        })
    );
  }

  if (options.geminiKey?.trim() && geminiStale) {
    tasks.push(
      fetchLiveGeminiDirectory(options.geminiKey)
        .then((list) => {
          if (list.length > 0) {
            nextGeminiModels = list;
            nextGeminiFetchedAt = Date.now();
            geminiStatus = 'live';
          }
        })
        .catch(() => {
          // Keep safe active Gemini defaults if offline or rejected
        })
    );
  }

  if (options.openaiKey?.trim() && openAiStale) {
    tasks.push(
      fetchLiveOpenAIDirectory(options.openaiKey)
        .then((list) => {
          if (list.length > 0) {
            nextOpenAiModels = list;
            nextOpenAiFetchedAt = Date.now();
            openAiStatus = 'live';
          }
        })
        .catch(() => {
          // Keep clean preview list if CORS/network/key fails
        })
    );
  }

  if (options.anthropicKey?.trim() && anthropicStale) {
    tasks.push(
      fetchLiveAnthropicDirectory(options.anthropicKey)
        .then((list) => {
          if (list.length > 0) {
            nextAnthropicModels = list;
            nextAnthropicFetchedAt = Date.now();
            anthropicStatus = 'live';
          }
        })
        .catch(() => {
          // Keep clean preview list if CORS/network/key fails
        })
    );
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }

  const nextCache: ModelDirectoryCache = {
    models: mergePinnedDefaults([
      ...nextGeminiModels,
      ...nextOpenRouterModels,
      ...nextOpenAiModels,
      ...nextAnthropicModels,
    ]),
    openRouterFetchedAt: nextOpenRouterFetchedAt,
    geminiFetchedAt: nextGeminiFetchedAt,
    openAiFetchedAt: nextOpenAiFetchedAt,
    anthropicFetchedAt: nextAnthropicFetchedAt,
    sourceStatus: {
      openrouter: orStatus,
      gemini: geminiStatus,
      openai: openAiStatus,
      anthropic: anthropicStatus,
    },
  };
  saveCachedModelDirectory(nextCache);
  return nextCache;
}

export function isModelPaidInDirectory(
  provider: string,
  modelId: string | undefined,
  models: UnifiedModelEntry[]
): boolean {
  if (!provider || provider === 'browser') return false;
  if (provider === 'openai' || provider === 'anthropic') return true;
  const clean = (modelId || '').trim();
  if (!clean) return false;
  if (provider === 'openrouter') {
    if (clean === 'openrouter/free' || clean.endsWith(':free')) return false;
    const found = models.find((m) => m.provider === 'openrouter' && m.id === clean);
    return found ? !found.isFree : true;
  }
  if (provider === 'gemini') {
    const found = models.find((m) => m.provider === 'gemini' && m.id === clean);
    return found ? !found.isFree : false;
  }
  return false;
}

export interface FriendlyApiError {
  reason: string;
  isPaidOrBilling: boolean;
  freeFallbackProvider: 'openrouter' | 'gemini';
  freeFallbackModel: string;
  freeButtonLabel: string;
  dashboardLabel: string;
  dashboardUrl: string;
}

export function describeApiError(
  rawError: string,
  provider: KeyProviderId | TextProvider,
  modelId?: string
): FriendlyApiError {
  const msg = (rawError || '').trim();
  const lower = msg.toLowerCase();
  const safeProvider =
    provider === 'browser' ? 'openrouter' : provider;
  const dash = PROVIDER_DASHBOARD_LINKS[safeProvider] ?? PROVIDER_DASHBOARD_LINKS.openrouter;

  const useGeminiFallback = safeProvider === 'gemini';
  const freeFallbackProvider: 'openrouter' | 'gemini' = useGeminiFallback ? 'gemini' : 'openrouter';
  const freeFallbackModel = useGeminiFallback ? DEFAULT_GEMINI_TEXT_MODEL : DEFAULT_OPENROUTER_FREE_MODEL;
  const freeButtonLabel = 'Switch to Free Model';

  let reason = 'This request could not be completed by the selected provider.';
  let isPaidOrBilling = false;
  let dashboardUrl = dash.keysUrl;

  if (/402|insufficient credits|requires? credits|billing|payment required|add credits|no credit/.test(lower)) {
    reason = `${modelId ? `${modelId} requires` : 'This model requires'} paid API credits or an active billing balance.`;
    isPaidOrBilling = true;
    dashboardUrl = dash.billingOrLimitsUrl;
  } else if (/403|permission denied|access denied|subscription|not enabled|restricted/.test(lower)) {
    reason = `${dash.name} blocked this key or model (check key permissions, region, or paid subscription tier).`;
    isPaidOrBilling = true;
    dashboardUrl = dash.keysUrl;
  } else if (/401|api key not valid|invalid key|unauthorized|invalid_api_key/.test(lower)) {
    reason = `Your ${dash.name} API key was rejected. Paste an active key (Gemini accepts both AQ. and AIza keys).`;
    dashboardUrl = dash.keysUrl;
  } else if (/429|rate limit|quota|resource_exhausted|too many requests|limit: 0/.test(lower)) {
    reason = `${dash.name} rate limit or free quota was reached. Wait a moment or switch to a free fallback model.`;
    dashboardUrl = dash.billingOrLimitsUrl;
  } else if (/404|not found|deprecated|retired|unavailable|no longer available|not supported/.test(lower)) {
    reason = `${modelId || 'The selected model'} is retired or unavailable on ${dash.name}. Switch to an active free model.`;
    dashboardUrl = dash.billingOrLimitsUrl;
  } else if (/network|failed to fetch|cors|blocked/.test(lower)) {
    reason = `Could not reach ${dash.name} from the browser. Check your connection or try Offline Mode.`;
    dashboardUrl = dash.keysUrl;
  } else if (msg && msg.length <= 160 && !msg.includes('\n')) {
    reason = msg;
  }

  return {
    reason,
    isPaidOrBilling,
    freeFallbackProvider,
    freeFallbackModel,
    freeButtonLabel,
    dashboardLabel: dash.dashboardLabel,
    dashboardUrl,
  };
}
