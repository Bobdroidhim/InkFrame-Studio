import { AlertTriangle, Check, ExternalLink, Info, KeyRound, ShieldCheck } from 'lucide-react';
import type { VideoProvider } from '../types/studio';
import type { KeyProviderId, VaultApiKey } from '../types/vault';

export interface VideoGeneratorEntry {
  id: string;
  name: string;
  modelLabel: string;
  provider: VideoProvider;
  keyProvider: KeyProviderId | null;
  isFree: boolean;
  pricingNote: string;
  addKeyLabel: string;
  dashboardLabel: string;
  billingLabel: string;
  dashboardUrl: string;
  billingUrl: string;
  defaultModelId?: string;
}

export const FREE_LOCAL_VIDEO_ENTRY: VideoGeneratorEntry = {
  id: 'local-60fps',
  name: 'None (60fps Local Motion Engine)',
  modelLabel: 'Built-in browser compositor · PNG, ZIP, SRT & MP4 exports',
  provider: 'none',
  keyProvider: null,
  isFree: true,
  pricingNote: 'FREE (Default) · Runs locally in your browser with zero billing',
  addKeyLabel: '',
  dashboardLabel: '',
  billingLabel: '',
  dashboardUrl: '',
  billingUrl: '',
};

export const PAID_VIDEO_GENERATORS: VideoGeneratorEntry[] = [
  {
    id: 'google-veo',
    name: 'Google Veo',
    modelLabel: 'veo-2.0-generate-001 · Image-to-video & cinematic clips (auto-syncs via Gemini key)',
    provider: 'gemini-veo',
    keyProvider: 'gemini',
    isFree: false,
    pricingNote: 'Charged per second / per clip — separate billing',
    addKeyLabel: 'Add Gemini Key',
    dashboardLabel: 'API & Billing',
    billingLabel: 'Open Google Billing',
    dashboardUrl: 'https://aistudio.google.com/apikey',
    billingUrl: 'https://ai.dev/rate-limit',
    defaultModelId: 'veo-2.0-generate-001',
  },
  {
    id: 'runway',
    name: 'Runway',
    modelLabel: 'gen4_turbo · High-speed motion clips',
    provider: 'runway',
    keyProvider: 'runway',
    isFree: false,
    pricingNote: 'Charged per second / per clip — separate billing',
    addKeyLabel: 'Add Runway Key',
    dashboardLabel: 'API & Billing',
    billingLabel: 'Open Runway Billing',
    dashboardUrl: 'https://app.runwayml.com/settings/billing',
    billingUrl: 'https://app.runwayml.com/settings/billing',
    defaultModelId: 'gen4_turbo',
  },
  {
    id: 'kling',
    name: 'Kling',
    modelLabel: 'fal-ai/kling-video/v2/master/text-to-video · Routed via Fal.ai',
    provider: 'fal',
    keyProvider: 'fal',
    isFree: false,
    pricingNote: 'Charged per second / per clip — separate billing',
    addKeyLabel: 'Add Fal.ai Key',
    dashboardLabel: 'API & Billing',
    billingLabel: 'Open Kling / Fal.ai Billing',
    dashboardUrl: 'https://fal.ai/dashboard/billing',
    billingUrl: 'https://fal.ai/dashboard/billing',
    defaultModelId: 'fal-ai/kling-video/v2/master/text-to-video',
  },
  {
    id: 'luma',
    name: 'Luma',
    modelLabel: 'ray-2 · Smooth camera motion & atmosphere',
    provider: 'luma',
    keyProvider: 'luma',
    isFree: false,
    pricingNote: 'Charged per second / per clip — separate billing',
    addKeyLabel: 'Add Luma Key',
    dashboardLabel: 'API & Billing',
    billingLabel: 'Open Luma Billing',
    dashboardUrl: 'https://lumalabs.ai/dream-machine/api/keys',
    billingUrl: 'https://lumalabs.ai/dream-machine/api/keys',
    defaultModelId: 'ray-2',
  },
  {
    id: 'fal',
    name: 'Fal.ai',
    modelLabel: 'Custom Fal.ai video model endpoints',
    provider: 'fal',
    keyProvider: 'fal',
    isFree: false,
    pricingNote: 'Charged per second / per clip — separate billing',
    addKeyLabel: 'Add Fal.ai Key',
    dashboardLabel: 'API & Billing',
    billingLabel: 'Open Fal.ai Billing',
    dashboardUrl: 'https://fal.ai/dashboard/billing',
    billingUrl: 'https://fal.ai/dashboard/billing',
  },
];

export interface FriendlyVideoError {
  reason: string;
  billingLabel: string;
  billingUrl: string;
}

export function describeVideoApiError(
  rawError: string,
  videoProvider: VideoProvider
): FriendlyVideoError {
  const entry =
    PAID_VIDEO_GENERATORS.find((g) => g.provider === videoProvider) ??
    PAID_VIDEO_GENERATORS[0];
  const msg = (rawError || '').trim();
  const lower = msg.toLowerCase();

  let reason = `${entry.name} could not generate this video clip. Check your API credits or switch back to the free local engine.`;
  if (/402|insufficient|credit|billing|balance|payment|quota|limit: 0|subscription/.test(lower)) {
    reason = `${entry.name} requires active billing credits or a paid subscription before generating clips.`;
  } else if (/429|rate limit|too many requests|resource_exhausted/.test(lower)) {
    reason = `${entry.name} rate limit or quota was reached. Wait a moment or switch back to the free local engine.`;
  } else if (/401|403|unauthorized|invalid key|api key|permission denied/.test(lower)) {
    reason = `Your ${entry.name} API key was rejected or lacks video access. Check your key permissions or switch back to the free local engine.`;
  } else if (/network|failed to fetch|cors|timeout/.test(lower)) {
    reason = `Could not reach ${entry.name} from the browser. Check your connection or switch back to the free local engine.`;
  } else if (msg && msg.length <= 160 && !msg.includes('\n')) {
    reason = msg;
  }

  return {
    reason,
    billingLabel: entry.billingLabel,
    billingUrl: entry.billingUrl,
  };
}

interface VideoGeneratorsPanelProps {
  activeVideoProvider: VideoProvider;
  activeVeoModel: string;
  activeRunwayModel: string;
  activeFalVideoModel: string;
  activeLumaModel: string;
  liveVeoModels: string[];
  apiKeys: VaultApiKey[];
  savedKeyFlags: Record<'gemini' | 'runway' | 'fal' | 'luma', boolean>;
  onSelectLocalFree: () => void;
  onSelectPaidProvider: (entry: VideoGeneratorEntry) => void;
  onChangeVideoModel: (entryId: string, modelId: string) => void;
  onRequestAddKey: (provider: KeyProviderId) => void;
}

export function VideoGeneratorsPanel({
  activeVideoProvider,
  activeVeoModel,
  activeRunwayModel,
  activeFalVideoModel,
  activeLumaModel,
  liveVeoModels,
  apiKeys,
  savedKeyFlags,
  onSelectLocalFree,
  onSelectPaidProvider,
  onChangeVideoModel,
  onRequestAddKey,
}: VideoGeneratorsPanelProps) {
  const isLocalActive = activeVideoProvider === 'none';

  const getActiveModelForEntry = (entryId: string): string => {
    if (entryId === 'google-veo') return activeVeoModel || 'veo-2.0-generate-001';
    if (entryId === 'runway') return activeRunwayModel || 'gen4_turbo';
    if (entryId === 'luma') return activeLumaModel || 'ray-2';
    return activeFalVideoModel || 'fal-ai/kling-video/v2/master/text-to-video';
  };

  return (
    <div className="space-y-4">
      {/* Calm Overview Header */}
      <div className="rounded-2xl border border-white/[0.12] bg-[#0B0B0D] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <h3 className="apple-display text-sm font-semibold text-[#F5F5F7]">
              Video Generators
            </h3>
            <p className="text-[11px] leading-relaxed text-[#86868B]">
              Keep the built-in 60fps Local Motion Engine for free story videos, or connect a separate paid video provider for individual motion clips.
            </p>
          </div>
          <span className="rounded-full border border-white/[0.12] bg-[#111114] px-2.5 py-0.5 text-[10px] font-medium text-[#F5F5F7]">
            {isLocalActive ? 'Free Local Active' : `Paid: ${activeVideoProvider.toUpperCase()}`}
          </span>
        </div>
      </div>

      {/* Pinned FREE Local Motion Engine Card */}
      <div
        className={`rounded-2xl border p-4 transition-colors ${
          isLocalActive
            ? 'border-[#0071E3] bg-[#0071E3]/[0.1]'
            : 'border-white/[0.14] bg-[#0B0B0D]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold text-[#F5F5F7]">
                {FREE_LOCAL_VIDEO_ENTRY.name}
              </p>
              <span className="inline-flex rounded-full bg-[#0071E3]/20 px-2.5 py-0.5 text-[10px] font-medium text-[#2997ff]">
                FREE (Default)
              </span>
            </div>
            <p className="text-[11px] text-[#86868B]">
              {FREE_LOCAL_VIDEO_ENTRY.modelLabel}
            </p>
            <p className="flex items-center gap-1.5 text-[11px] text-[#F5F5F7]/85">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#0071E3]" strokeWidth={1.5} />
              {FREE_LOCAL_VIDEO_ENTRY.pricingNote}
            </p>
          </div>

          <button
            type="button"
            onClick={onSelectLocalFree}
            className={`studio-btn inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-medium ${
              isLocalActive
                ? 'bg-[#F5F5F7] text-[#000000]'
                : 'bg-[#0071E3] text-white hover:bg-[#0077ED]'
            }`}
          >
            {isLocalActive && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
            {isLocalActive ? 'Active' : 'Switch Back to Free Local Engine'}
          </button>
        </div>
      </div>

      {/* Subtle Separate-Billing & Caution Note */}
      <div className="space-y-2 rounded-xl border border-white/[0.12] bg-[#111114] px-3.5 py-3 text-[11px] text-[#86868B]">
        <div className="flex items-start gap-2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0071E3]" strokeWidth={1.5} />
          <span>
            Paid video APIs are billed separately per second or per clip and stay manual per clip so Auto-Build never triggers unexpected charges.
          </span>
        </div>
        <div className="flex items-start gap-2 border-t border-white/[0.08] pt-2 text-[#a1a1aa]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.5} />
          <span>
            <strong className="font-semibold text-[#F5F5F7]">Caution:</strong> Runway, Kling, Luma, and Fal.ai do not expose a live browser model catalog, so their default model IDs listed here may not reflect the latest released models. Save your key to enter a newer model ID directly below—Google Veo also checks live models automatically when your Gemini key is saved.
          </span>
        </div>
      </div>

      {/* Paid Video Providers List */}
      <div className="overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0B0B0D]">
        <div className="hidden grid-cols-12 gap-3 border-b border-white/[0.1] bg-[#111114] px-4 py-2 text-[10px] font-medium uppercase tracking-wider text-[#86868B] sm:grid">
          <span className="col-span-5">Provider</span>
          <span className="col-span-2">Status</span>
          <span className="col-span-2">Dashboard</span>
          <span className="col-span-3 text-right">Action</span>
        </div>

        <div className="divide-y divide-white/[0.08]">
          {PAID_VIDEO_GENERATORS.map((entry) => {
            const kp = entry.keyProvider as 'gemini' | 'runway' | 'fal' | 'luma';
            const hasKey = Boolean(savedKeyFlags[kp]);
            const keyRecord =
              apiKeys.find((k) => k.provider === kp && k.isDefault) ||
              apiKeys.find((k) => k.provider === kp) ||
              null;

            const isKlingModel = activeFalVideoModel.toLowerCase().includes('kling');
            const isSelected =
              hasKey &&
              activeVideoProvider === entry.provider &&
              (entry.id === 'kling'
                ? isKlingModel
                : entry.id === 'fal'
                ? !isKlingModel
                : true);

            const hasKeyError =
              hasKey &&
              (keyRecord?.status === 'invalid' || keyRecord?.status === 'quota');

            const currentModelId = getActiveModelForEntry(entry.id);

            return (
              <div
                key={entry.id}
                className={`space-y-2.5 px-4 py-3.5 transition-colors ${
                  isSelected ? 'bg-[#0071E3]/[0.1]' : 'hover:bg-white/[0.03]'
                }`}
              >
                <div className="grid grid-cols-1 items-center gap-2.5 sm:grid-cols-12 sm:gap-3">
                  <div className="min-w-0 space-y-0.5 sm:col-span-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-semibold text-[#F5F5F7]">{entry.name}</p>
                      <span className="inline-flex rounded-full border border-white/[0.14] bg-[#111114] px-2 py-0.5 text-[10px] font-medium text-[#86868B]">
                        PAID
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-[#86868B]">{entry.modelLabel}</p>
                    <p className="text-[10.5px] text-[#86868B]">{entry.pricingNote}</p>
                  </div>

                  <div className="flex items-center justify-between sm:col-span-2 sm:justify-start">
                    <span className="text-[11px] text-[#86868B] sm:hidden">Status</span>
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${
                        hasKey
                          ? 'border-[#0071E3]/40 bg-[#0071E3]/15 text-[#2997ff]'
                          : 'border-white/[0.12] bg-[#111114] text-[#86868B]'
                      }`}
                    >
                      {hasKey ? 'Key Saved' : 'Add Key'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between sm:col-span-2 sm:justify-start">
                    <span className="text-[11px] text-[#86868B] sm:hidden">Dashboard</span>
                    <a
                      href={entry.dashboardUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0071E3] hover:text-[#2997ff]"
                    >
                      {entry.dashboardLabel}
                      <ExternalLink className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                    </a>
                  </div>

                  <div className="flex justify-end sm:col-span-3">
                    {hasKey ? (
                      <button
                        type="button"
                        onClick={() => onSelectPaidProvider(entry)}
                        className={`studio-btn inline-flex h-7 items-center gap-1 rounded-full px-3 text-[11px] font-medium whitespace-nowrap ${
                          isSelected
                            ? 'bg-[#F5F5F7] text-[#000000]'
                            : 'bg-[#0071E3] text-white hover:bg-[#0077ED]'
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3" strokeWidth={2} />}
                        {isSelected ? 'Active' : `Use ${entry.name}`}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRequestAddKey(kp)}
                        className="studio-btn inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.16] bg-[#111114] px-2.5 text-[10.5px] font-medium text-[#F5F5F7] whitespace-nowrap transition-colors hover:border-white/[0.32] hover:bg-white/[0.08]"
                      >
                        <KeyRound className="h-3 w-3 shrink-0 text-[#86868B]" strokeWidth={1.5} />
                        {entry.addKeyLabel}
                      </button>
                    )}
                  </div>
                </div>

                {hasKey && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.08] bg-[#111114] px-3 py-2">
                    <label
                      htmlFor={`video-model-${entry.id}`}
                      className="text-[10.5px] font-medium text-[#86868B]"
                    >
                      Video Model ID:
                    </label>
                    <input
                      id={`video-model-${entry.id}`}
                      type="text"
                      value={currentModelId}
                      onChange={(e) => onChangeVideoModel(entry.id, e.target.value)}
                      placeholder={entry.defaultModelId || 'Custom video endpoint'}
                      className="h-7 min-w-[200px] flex-1 rounded-md border border-white/[0.12] bg-[#000000] px-2.5 font-mono text-[11px] text-[#F5F5F7] placeholder-[#86868B] focus:border-[#0071E3] focus:outline-none"
                    />
                    {entry.id === 'google-veo' && liveVeoModels.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {liveVeoModels.slice(0, 4).map((vm) => (
                          <button
                            key={vm}
                            type="button"
                            onClick={() => onChangeVideoModel(entry.id, vm)}
                            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                              currentModelId === vm
                                ? 'border-[#0071E3] bg-[#0071E3]/20 text-[#2997ff]'
                                : 'border-white/[0.12] bg-[#0B0B0D] text-[#86868B] hover:text-[#F5F5F7]'
                            }`}
                          >
                            {vm}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Plain-English Recovery Strip if Provider Key Failed / Lacks Credits */}
                {hasKeyError && (() => {
                  const friendly = describeVideoApiError(
                    keyRecord?.statusMessage || '',
                    entry.provider
                  );
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.12] bg-[#000000] px-3 py-2.5">
                      <p className="w-full text-[11px] leading-snug text-[#F5F5F7]">
                        {friendly.reason}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={onSelectLocalFree}
                          className="inline-flex h-7 items-center rounded-full bg-[#0071E3] px-3 text-[11px] font-medium text-white hover:bg-[#0077ED]"
                        >
                          Switch Back to Free Local Engine
                        </button>
                        <a
                          href={friendly.billingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.14] bg-[#111114] px-3 text-[11px] font-medium text-[#F5F5F7] hover:border-white/[0.28]"
                        >
                          {friendly.billingLabel}
                          <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                        </a>
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
