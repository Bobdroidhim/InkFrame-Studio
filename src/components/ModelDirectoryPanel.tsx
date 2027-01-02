import { useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  Info,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  ModelDirectoryCache,
  ModelDirectoryProvider,
  PINNED_OPENROUTER_FREE_IDS,
  PROVIDER_DASHBOARD_LINKS,
  UnifiedModelEntry,
  formatContextWindow,
  formatPricePerM,
} from '../lib/modelDirectory';

export type ModelFilterId =
  | 'all'
  | 'free'
  | 'paid'
  | 'openrouter'
  | 'google'
  | 'groq'
  | 'requesty'
  | 'nvidia'
  | 'openai'
  | 'anthropic'
  | 'large-context';

export type ModelSortId =
  | 'free-first'
  | 'lowest-price'
  | 'largest-context'
  | 'newest';

interface ModelDirectoryPanelProps {
  directory: ModelDirectoryCache;
  refreshing: boolean;
  onRefresh: () => void;
  activeTextProvider: string;
  activeGeminiModel: string;
  activeOpenRouterModel: string;
  activeOpenAIModel: string;
  activeAnthropicModel: string;
  activeGroqModel: string;
  activeRequestyModel: string;
  activeNvidiaModel: string;
  savedProviders: Record<ModelDirectoryProvider, boolean>;
  onSelectModel: (model: UnifiedModelEntry) => void;
  onRequestAddKey: (provider: ModelDirectoryProvider, modelId?: string) => void;
}

const FILTER_PILLS: Array<{ id: ModelFilterId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'free', label: 'Free' },
  { id: 'paid', label: 'Paid' },
  { id: 'openrouter', label: 'OpenRouter' },
  { id: 'google', label: 'Google' },
  { id: 'groq', label: 'Groq' },
  { id: 'requesty', label: 'Requesty' },
  { id: 'nvidia', label: 'NVIDIA' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'large-context', label: '128K+' },
];

const SORT_OPTIONS: Array<{ id: ModelSortId; label: string }> = [
  { id: 'free-first', label: 'Free First' },
  { id: 'lowest-price', label: 'Lowest Price' },
  { id: 'largest-context', label: 'Largest Context' },
  { id: 'newest', label: 'Newest' },
];

const PROVIDER_DISPLAY_NAME: Record<ModelDirectoryProvider, string> = {
  openrouter: 'OpenRouter',
  gemini: 'Google',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  groq: 'Groq',
  requesty: 'Requesty',
  nvidia: 'NVIDIA NIM',
};

const ADD_KEY_LABEL: Record<ModelDirectoryProvider, string> = {
  openrouter: 'Add OpenRouter Key',
  gemini: 'Add Gemini Key',
  openai: 'Add OpenAI Key',
  anthropic: 'Add Anthropic Key',
  groq: 'Add Groq Key',
  requesty: 'Add Requesty Key',
  nvidia: 'Add NVIDIA Key',
};

const FREE_TIER_CAP_NOTE: Partial<Record<ModelDirectoryProvider, string>> = {
  groq: 'Free tier (daily/minute hard caps). No credit card required.',
  requesty: 'Free tier (200 free daily requests on free models). No credit card required.',
  nvidia: 'Free tier (40 req/min cap, free trial tier). Keys start with nvapi-.',
};

function formatRelativeAge(ts: number | null): string {
  if (!ts) return 'Default list';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Updated just now';
  if (diffMin < 60) return `Updated ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Updated ${diffHr}h ago`;
  return `Updated ${Math.floor(diffHr / 24)}d ago`;
}

function sourceLabel(
  status: 'live' | 'cached' | 'default',
  hasKey: boolean,
  emptyLabel: string
): string {
  if (status === 'live') return 'Live';
  if (status === 'cached') return 'Cached';
  return hasKey ? 'Ready to sync' : emptyLabel;
}

export function ModelDirectoryPanel({
  directory,
  refreshing,
  onRefresh,
  activeTextProvider,
  activeGeminiModel,
  activeOpenRouterModel,
  activeOpenAIModel,
  activeAnthropicModel,
  activeGroqModel,
  activeRequestyModel,
  activeNvidiaModel,
  savedProviders,
  onSelectModel,
  onRequestAddKey,
}: ModelDirectoryPanelProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ModelFilterId>('free');
  const [sort, setSort] = useState<ModelSortId>('free-first');

  const hasAnySavedKey =
    savedProviders.openrouter ||
    savedProviders.gemini ||
    savedProviders.openai ||
    savedProviders.anthropic ||
    savedProviders.groq ||
    savedProviders.requesty ||
    savedProviders.nvidia;

  const activeModelId =
    activeTextProvider === 'gemini'
      ? activeGeminiModel
      : activeTextProvider === 'openrouter'
      ? activeOpenRouterModel
      : activeTextProvider === 'openai'
      ? activeOpenAIModel
      : activeTextProvider === 'anthropic'
      ? activeAnthropicModel
      : activeTextProvider === 'groq'
      ? activeGroqModel
      : activeTextProvider === 'requesty'
      ? activeRequestyModel
      : activeTextProvider === 'nvidia'
      ? activeNvidiaModel
      : '';

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = directory.models.filter((m) => {
      if (filter === 'free' && !m.isFree) return false;
      if (filter === 'paid' && (m.isFree || m.tierStatus === 'unknown')) return false;
      if (filter === 'google' && m.provider !== 'gemini') return false;
      if (filter === 'openrouter' && m.provider !== 'openrouter') return false;
      if (filter === 'groq' && m.provider !== 'groq') return false;
      if (filter === 'requesty' && m.provider !== 'requesty') return false;
      if (filter === 'nvidia' && m.provider !== 'nvidia') return false;
      if (filter === 'openai' && m.provider !== 'openai') return false;
      if (filter === 'anthropic' && m.provider !== 'anthropic') return false;
      if (filter === 'large-context' && m.contextLength < 128_000) return false;
      if (!q) return true;
      return (
        m.id.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q) ||
        PROVIDER_DISPLAY_NAME[m.provider].toLowerCase().includes(q)
      );
    });

    const pinRank = (m: UnifiedModelEntry): number => {
      if (m.provider === 'openrouter') {
        const idx = PINNED_OPENROUTER_FREE_IDS.indexOf(m.id);
        if (idx !== -1) return idx;
      }
      if (m.provider === 'gemini' && m.pinned) return 10;
      if (m.provider === 'groq' && m.pinned) return 12;
      if (m.provider === 'requesty' && m.pinned) return 14;
      if (m.provider === 'nvidia' && m.pinned) return 16;
      if (m.provider === 'openai' && m.pinned) return 20;
      if (m.provider === 'anthropic' && m.pinned) return 30;
      return 999;
    };

    const sorted = [...list].sort((a, b) => {
      if (sort === 'free-first') {
        if (filter === 'free') {
          const ap = pinRank(a);
          const bp = pinRank(b);
          if (ap !== bp) return ap - bp;
        }
        if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
        const ap = pinRank(a);
        const bp = pinRank(b);
        if (ap !== bp) return ap - bp;
        return a.name.localeCompare(b.name);
      }
      if (sort === 'lowest-price') {
        const aCost = a.isFree
          ? 0
          : (a.promptPricePerM ?? 999) + (a.completionPricePerM ?? 999);
        const bCost = b.isFree
          ? 0
          : (b.promptPricePerM ?? 999) + (b.completionPricePerM ?? 999);
        if (aCost !== bCost) return aCost - bCost;
        return a.name.localeCompare(b.name);
      }
      if (sort === 'largest-context') {
        if (b.contextLength !== a.contextLength) return b.contextLength - a.contextLength;
        return a.name.localeCompare(b.name);
      }
      const aTime = a.createdAt ?? 0;
      const bTime = b.createdAt ?? 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.name.localeCompare(b.name);
    });

    return sorted.slice(0, 150);
  }, [directory.models, filter, search, sort]);

  const activeEntry = useMemo(
    () =>
      directory.models.find(
        (m) => m.provider === activeTextProvider && m.id === activeModelId
      ),
    [directory.models, activeTextProvider, activeModelId]
  );

  const selectedIsPaid = Boolean(
    activeTextProvider === 'openai' ||
      activeTextProvider === 'anthropic' ||
      (activeEntry && !activeEntry.isFree && activeEntry.tierStatus !== 'unknown')
  );

  const latestFetchTs = Math.max(
    directory.openRouterFetchedAt ?? 0,
    directory.geminiFetchedAt ?? 0,
    directory.openAiFetchedAt ?? 0,
    directory.anthropicFetchedAt ?? 0,
    directory.groqFetchedAt ?? 0,
    directory.requestyFetchedAt ?? 0,
    directory.nvidiaFetchedAt ?? 0
  );

  return (
    <div className="space-y-4">
      {/* Header & Live Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.12] bg-[#0B0B0D] p-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="apple-display text-sm font-semibold text-[#F5F5F7]">
              Live Model Directory
            </h3>
            <span className="rounded-full border border-white/[0.12] bg-[#111114] px-2.5 py-0.5 text-[10px] font-medium text-[#86868B] tabular-nums">
              {directory.models.length} models · {formatRelativeAge(latestFetchTs || null)}
            </span>
          </div>
          <p className="text-[11px] leading-relaxed text-[#86868B]">
            OpenRouter loads live with zero API key. Add a Gemini, Groq, Requesty, NVIDIA NIM, OpenAI, or Anthropic key to sync live catalogs every 24 hours.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="studio-btn flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#0071E3] px-3.5 text-xs font-medium text-white hover:bg-[#0077ED] disabled:opacity-50"
        >
          {refreshing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
          )}
          Refresh Live Models
        </button>
      </div>

      {/* Zero-Key Calm Browsing Notice */}
      {!hasAnySavedKey && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.12] bg-[#111114] px-3.5 py-2.5 text-[11px] text-[#86868B]">
          <span className="flex items-start gap-2">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0071E3]" strokeWidth={1.5} />
            <span>
              Browsing live catalog. Add a free Gemini or OpenRouter key (or a paid OpenAI/Anthropic key) above to activate a model, or keep using Offline Mode free.
            </span>
          </span>
        </div>
      )}

      {/* Paid Model Subtle Guardrail */}
      {selectedIsPaid && hasAnySavedKey && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.12] bg-[#111114] px-3.5 py-2.5 text-[11px] text-[#86868B]">
          <span className="flex items-center gap-2">
            <Info className="h-3.5 w-3.5 shrink-0 text-[#0071E3]" strokeWidth={1.5} />
            <span>Paid model: uses your API billing credits.</span>
          </span>
          <a
            href={
              PROVIDER_DASHBOARD_LINKS[
                activeTextProvider === 'gemini' ||
                activeTextProvider === 'openrouter' ||
                activeTextProvider === 'openai' ||
                activeTextProvider === 'anthropic'
                  ? activeTextProvider
                  : 'openrouter'
              ].billingOrLimitsUrl
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#0071E3] hover:text-[#2997ff]"
          >
            Check Billing &amp; Credits
            <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
          </a>
        </div>
      )}

      {/* Provider-Specific Notes */}
      {filter === 'google' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.12] bg-[#0B0B0D] px-3.5 py-2.5 text-[11px] text-[#86868B]">
          <span>
            Google AI Studio returns all <span className="font-mono text-[#F5F5F7]">/v1beta/models</span> on your key (Google&apos;s list endpoint does not return per-key free vs. paid quota). Known free-tier models including <strong className="font-medium text-[#F5F5F7]">Gemini Helium</strong> &amp; <strong className="font-medium text-[#F5F5F7]">Hydrogen</strong> are marked FREE; other new releases show Check Tier.
          </span>
          <div className="flex items-center gap-2">
            <a
              href={PROVIDER_DASHBOARD_LINKS.gemini.keysUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.12] bg-[#111114] px-2.5 text-[11px] font-medium text-[#86868B] hover:border-white/[0.24] hover:text-[#F5F5F7]"
            >
              AI Studio Tier &amp; Keys
              <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
            </a>
            {!savedProviders.gemini && (
              <button
                type="button"
                onClick={() => onRequestAddKey('gemini')}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.16] bg-[#111114] px-3 text-[11px] font-medium text-[#F5F5F7] hover:border-white/[0.3]"
              >
                <KeyRound className="h-3 w-3" strokeWidth={1.5} />
                Add Gemini Key
              </button>
            )}
          </div>
        </div>
      )}
      {(filter === 'groq' || filter === 'requesty' || filter === 'nvidia') && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.12] bg-[#0B0B0D] px-3.5 py-2.5 text-[11px] text-[#86868B]">
          <span>
            {FREE_TIER_CAP_NOTE[filter]}{' '}
            {!savedProviders[filter] && 'Add a key to fetch the live model list.'}
          </span>
          <div className="flex items-center gap-2">
            <a
              href={PROVIDER_DASHBOARD_LINKS[filter].keysUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.12] bg-[#111114] px-2.5 text-[11px] font-medium text-[#86868B] hover:border-white/[0.24] hover:text-[#F5F5F7]"
            >
              Get Key
              <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
            </a>
            {!savedProviders[filter] && (
              <button
                type="button"
                onClick={() => onRequestAddKey(filter)}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.16] bg-[#111114] px-3 text-[11px] font-medium text-[#F5F5F7] hover:border-white/[0.3]"
              >
                <KeyRound className="h-3 w-3" strokeWidth={1.5} />
                {ADD_KEY_LABEL[filter]}
              </button>
            )}
          </div>
        </div>
      )}
      {filter === 'openai' && !savedProviders.openai && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.12] bg-[#0B0B0D] px-3.5 py-2.5 text-[11px] text-[#86868B]">
          <span>Add an OpenAI key to unlock live model list &amp; pricing.</span>
          <button
            type="button"
            onClick={() => onRequestAddKey('openai')}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.16] bg-[#111114] px-3 text-[11px] font-medium text-[#F5F5F7] hover:border-white/[0.3]"
          >
            <KeyRound className="h-3 w-3" strokeWidth={1.5} />
            Add OpenAI Key
          </button>
        </div>
      )}
      {filter === 'anthropic' && !savedProviders.anthropic && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.12] bg-[#0B0B0D] px-3.5 py-2.5 text-[11px] text-[#86868B]">
          <span>Add an Anthropic key to activate.</span>
          <button
            type="button"
            onClick={() => onRequestAddKey('anthropic')}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.16] bg-[#111114] px-3 text-[11px] font-medium text-[#F5F5F7] hover:border-white/[0.3]"
          >
            <KeyRound className="h-3 w-3" strokeWidth={1.5} />
            Add Anthropic Key
          </button>
        </div>
      )}

      {/* Search & Sort Row */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]"
            strokeWidth={1.5}
          />
          <input
            type="text"
            aria-label="Search models by name, ID, or provider"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search models (openrouter/free, gemini-helium, gemini-4-hydrogen, gpt-4.1)..."
            className="h-9 w-full rounded-full border border-white/[0.12] bg-[#000000] pl-9 pr-4 text-xs text-[#F5F5F7] placeholder-[#86868B] focus:border-[#0071E3] focus:outline-none"
          />
        </div>

        <label className="flex shrink-0 items-center gap-2 text-[11px] font-medium text-[#86868B]">
          <span>Sort</span>
          <select
            aria-label="Sort models"
            value={sort}
            onChange={(e) => setSort(e.target.value as ModelSortId)}
            className="h-9 rounded-full border border-white/[0.12] bg-[#000000] px-3 text-xs font-medium text-[#F5F5F7] focus:border-[#0071E3] focus:outline-none"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Filter Pills */}
      <div
        role="tablist"
        aria-label="Filter models"
        className="flex flex-wrap items-center gap-1.5"
      >
        {FILTER_PILLS.map((pill) => {
          const active = filter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(pill.id)}
              className={`rounded-full border px-3 py-1 text-[11px] font-medium transition-colors ${
                active
                  ? 'border-[#F5F5F7] bg-[#F5F5F7] text-[#000000]'
                  : 'border-white/[0.12] bg-[#111114] text-[#86868B] hover:border-white/[0.24] hover:text-[#F5F5F7]'
              }`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* Source Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#86868B]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            OpenRouter:{' '}
            <span className="font-medium text-[#F5F5F7]">
              {sourceLabel(directory.sourceStatus.openrouter, savedProviders.openrouter, 'Defaults')}
            </span>
          </span>
          <span>
            Google:{' '}
            <span className="font-medium text-[#F5F5F7]">
              {sourceLabel(directory.sourceStatus.gemini, savedProviders.gemini, 'Active defaults')}
            </span>
          </span>
          <span>
            Groq:{' '}
            <span className="font-medium text-[#F5F5F7]">
              {sourceLabel(directory.sourceStatus.groq, savedProviders.groq, 'Preview')}
            </span>
          </span>
          <span>
            Requesty:{' '}
            <span className="font-medium text-[#F5F5F7]">
              {sourceLabel(directory.sourceStatus.requesty, savedProviders.requesty, 'Preview')}
            </span>
          </span>
          <span>
            NVIDIA:{' '}
            <span className="font-medium text-[#F5F5F7]">
              {sourceLabel(directory.sourceStatus.nvidia, savedProviders.nvidia, 'Preview')}
            </span>
          </span>
          <span>
            OpenAI:{' '}
            <span className="font-medium text-[#F5F5F7]">
              {sourceLabel(directory.sourceStatus.openai, savedProviders.openai, 'Preview')}
            </span>
          </span>
          <span>
            Anthropic:{' '}
            <span className="font-medium text-[#F5F5F7]">
              {sourceLabel(directory.sourceStatus.anthropic, savedProviders.anthropic, 'Preview')}
            </span>
          </span>
        </div>
        <span className="tabular-nums">Showing {filteredModels.length}</span>
      </div>

      {/* Clean Model Rows */}
      <div className="overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0B0B0D]">
        <div className="hidden items-center gap-3 border-b border-white/[0.1] bg-[#111114] px-4 py-2 text-[10px] font-medium uppercase tracking-wider text-[#86868B] md:grid md:grid-cols-[minmax(0,1fr)_96px_92px_124px_68px_168px]">
          <span>Model</span>
          <span>Provider</span>
          <span>Tier</span>
          <span className="text-right">Price / 1M</span>
          <span className="text-right">Context</span>
          <span className="text-right">Action</span>
        </div>

        <div className="divide-y divide-white/[0.08]">
          {filteredModels.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-[#86868B]">
              No models match your search or filter. Try clearing the search or switching to All.
            </div>
          ) : (
            filteredModels.map((model) => {
              const hasProviderKey = Boolean(savedProviders[model.provider]);
              const isSelected =
                hasProviderKey &&
                activeTextProvider === model.provider &&
                activeModelId === model.id;
              const isFreeTierProvider =
                model.provider === 'groq' ||
                model.provider === 'requesty' ||
                model.provider === 'nvidia';
              return (
                <div
                  key={`${model.provider}:${model.id}`}
                  className={`grid grid-cols-1 items-center gap-2 px-4 py-3 transition-colors md:grid-cols-[minmax(0,1fr)_96px_92px_124px_68px_168px] md:gap-3 ${
                    isSelected ? 'bg-[#0071E3]/[0.12]' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#F5F5F7]">
                      {model.name}
                    </p>
                    <p className="truncate font-mono text-[10px] text-[#86868B]">
                      {model.id}
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-[11px] md:justify-start">
                    <span className="text-[#86868B] md:hidden">Provider</span>
                    <span className="truncate font-medium text-[#F5F5F7]">
                      {PROVIDER_DISPLAY_NAME[model.provider]}
                    </span>
                  </div>

                  <div className="flex items-center justify-between md:justify-start">
                    <span className="text-[11px] text-[#86868B] md:hidden">Tier</span>
                    <span
                      className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        model.isFree
                          ? 'bg-[#0071E3]/15 text-[#2997ff]'
                          : model.tierStatus === 'unknown'
                          ? 'border border-white/[0.14] bg-[#111114] text-[#a1a1aa]'
                          : 'border border-white/[0.14] bg-[#111114] text-[#86868B]'
                      }`}
                    >
                      {isFreeTierProvider
                        ? 'FREE TIER'
                        : model.isFree
                        ? 'FREE'
                        : model.tierStatus === 'unknown'
                        ? 'Check Tier'
                        : 'PAID'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between font-mono text-[11px] tabular-nums md:justify-end">
                    <span className="font-sans text-[#86868B] md:hidden">Price / 1M</span>
                    <span className={`whitespace-nowrap ${model.isFree ? 'text-[#F5F5F7]' : 'text-[#86868B]'}`}>
                      {formatPricePerM(
                        model.promptPricePerM,
                        model.completionPricePerM,
                        model.isFree
                      )}
                    </span>
                  </div>

                  <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[#86868B] md:justify-end">
                    <span className="font-sans md:hidden">Context</span>
                    <span className="whitespace-nowrap">{formatContextWindow(model.contextLength)}</span>
                  </div>

                  <div className="flex justify-end">
                    {hasProviderKey ? (
                      <button
                        type="button"
                        onClick={() => onSelectModel(model)}
                        className={`studio-btn inline-flex h-7 items-center gap-1 rounded-full px-3 text-[11px] font-medium whitespace-nowrap ${
                          isSelected
                            ? 'bg-[#F5F5F7] text-[#000000]'
                            : 'bg-[#0071E3] text-white hover:bg-[#0077ED]'
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3" strokeWidth={2} />}
                        {isSelected ? 'Active' : 'Use Model'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRequestAddKey(model.provider, model.id)}
                        className="studio-btn inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-white/[0.16] bg-[#111114] px-3 text-[11px] font-medium text-[#F5F5F7] whitespace-nowrap transition-colors hover:border-white/[0.32] hover:bg-white/[0.08]"
                      >
                        <KeyRound className="h-3 w-3 shrink-0 text-[#86868B]" strokeWidth={1.5} />
                        {ADD_KEY_LABEL[model.provider]}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
