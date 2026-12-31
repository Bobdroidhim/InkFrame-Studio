import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  Mic,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ApiSettings,
  ImageProvider,
  OpenRouterModel,
  TextProvider,
  VideoProvider,
} from '../types/studio';
import {
  CreatorProfile,
  KeyProviderId,
  ProfileAvatarId,
  VaultApiKey,
} from '../types/vault';
import {
  PROFILE_AVATAR_OPTIONS,
  exportAccountBackupJson,
  hashPin,
  importAccountBackupJson,
} from '../lib/indexedDb';
import { maskApiKey, testProviderApiKey } from '../lib/keyTester';
import { fetchOpenRouterModels } from '../lib/providers';
import { FEATURED_OPENROUTER_FREE_MODELS } from '../lib/constants';
import { User } from 'firebase/auth';
import { ProfileAvatarIcon } from './ProfileAvatarIcon';
import { FirebaseAuthTab } from './FirebaseAuthTab';
import { useModalAccessibility } from '../hooks/useModalAccessibility';
import { ToastVariant } from './ToastHost';

interface AccountVaultModalProps {
  isOpen: boolean;
  initialTab: 'cloud' | 'keys' | 'profile';
  onClose: () => void;
  profiles: CreatorProfile[];
  activeProfile: CreatorProfile;
  settings: ApiSettings;
  onUpdateProfile: (next: CreatorProfile) => void;
  onCreateProfile: (username: string, avatarId: ProfileAvatarId, pin?: string) => Promise<void>;
  onSwitchProfile: (profileId: string) => void;
  onDeleteProfile: (profileId: string) => Promise<void>;
  onSettingsChange: (next: ApiSettings) => void;
  onBackupImported: () => Promise<void>;
  onOpenProjects: () => void;
  authUser: User | null;
  authReady: boolean;
  localProjectCount: number;
  cloudProjectCount: number | null;
  cloudSyncing: boolean;
  cloudSyncMessage: string | null;
  onCloudSyncNow: () => Promise<void>;
  onCloudPull: () => Promise<void>;
  onAuthUserRefreshed: (user: User | null) => void;
  onToast?: (message: string, variant?: ToastVariant) => void;
}

const PROVIDER_META: Record<
  KeyProviderId,
  { name: string; placeholder: string; defaultText: string; defaultImage?: string; defaultVideo?: string }
> = {
  gemini: {
    name: 'Google AI Studio (Gemini + Veo 4K)',
    placeholder: 'AIza...',
    defaultText: 'gemini-2.5-flash',
    defaultImage: 'gemini-nano-banana-3',
    defaultVideo: 'veo-2.0-generate-001',
  },
  openrouter: {
    name: 'OpenRouter',
    placeholder: 'sk-or-v1-...',
    defaultText: 'z-ai/glm-5.3:free',
  },
  openai: {
    name: 'OpenAI (GPT + 4K Image + TTS)',
    placeholder: 'sk-...',
    defaultText: 'gpt-4o-mini',
    defaultImage: 'gpt-image-1',
  },
  anthropic: {
    name: 'Anthropic Claude',
    placeholder: 'sk-ant-...',
    defaultText: 'claude-3-5-sonnet-20241022',
  },
  fal: {
    name: 'Fal.ai (Flux Ultra 4K + Kling v2 Video)',
    placeholder: 'fal_key_...',
    defaultText: '',
    defaultImage: 'fal-ai/flux-pro/v1.1-ultra',
    defaultVideo: 'fal-ai/kling-video/v2/master/text-to-video',
  },
  runway: {
    name: 'Runway ML (Gen-4 Turbo Video)',
    placeholder: 'key_...',
    defaultText: '',
    defaultVideo: 'gen4_turbo',
  },
  luma: {
    name: 'Luma Dream Machine (Ray-2 Video)',
    placeholder: 'luma-...',
    defaultText: '',
    defaultVideo: 'ray-2',
  },
};

export function AccountVaultModal({
  isOpen,
  initialTab,
  onClose,
  profiles,
  activeProfile,
  settings,
  onUpdateProfile,
  onCreateProfile,
  onSwitchProfile,
  onDeleteProfile,
  onSettingsChange,
  onBackupImported,
  onOpenProjects,
  authUser,
  authReady,
  localProjectCount,
  cloudProjectCount,
  cloudSyncing,
  cloudSyncMessage,
  onCloudSyncNow,
  onCloudPull,
  onAuthUserRefreshed,
  onToast,
}: AccountVaultModalProps) {
  const [tab, setTab] = useState<'cloud' | 'keys' | 'profile'>(initialTab);
  useEffect(() => {
    if (isOpen) setTab(initialTab);
  }, [isOpen, initialTab]);

  // Add Key Form State
  const [newProvider, setNewProvider] = useState<KeyProviderId>('gemini');
  const [newLabel, setNewLabel] = useState('');
  const [newKeyValue, setNewKeyValue] = useState('');
  const [newTextModel, setNewTextModel] = useState(PROVIDER_META.gemini.defaultText);

  // Per-key UI state
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editKeyValue, setEditKeyValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // OpenRouter Live Model Auto-Discovery
  const [orModels, setOrModels] = useState<OpenRouterModel[]>([]);
  const [orLoading, setOrLoading] = useState(false);
  const [orSearch, setOrSearch] = useState('');
  const [orFilter, setOrFilter] = useState<'free' | 'image' | 'all'>('free');
  const [orDropdownOpen, setOrDropdownOpen] = useState(false);
  const [freeGuideOpen, setFreeGuideOpen] = useState(true);

  // Profile creation & PIN unlock state
  const [creatingProfile, setCreatingProfile] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newAvatarId, setNewAvatarId] = useState<ProfileAvatarId>('cobalt-hero');
  const [newPin, setNewPin] = useState('');
  const [unlockTarget, setUnlockTarget] = useState<CreatorProfile | null>(null);
  const [unlockPin, setUnlockPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [confirmDeleteProfileId, setConfirmDeleteProfileId] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const keyInputRef = useRef<HTMLInputElement | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);

  useModalAccessibility(
    isOpen,
    () => {
      if (unlockTarget) {
        setUnlockTarget(null);
      } else {
        onClose();
      }
    },
    modalRef
  );

  const filteredOrModels = useMemo(() => {
    const q = orSearch.trim().toLowerCase();
    return orModels
      .filter((m) => {
        if (orFilter === 'free' && !m.isFree) return false;
        if (orFilter === 'image' && !m.supportsImage) return false;
        if (!q) return true;
        return m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q);
      })
      .slice(0, 80);
  }, [orModels, orSearch, orFilter]);

  if (!isOpen) return null;

  const handleFetchOpenRouter = async () => {
    setOrLoading(true);
    try {
      const key =
        activeProfile.apiKeys.find((k) => k.provider === 'openrouter' && k.isDefault)?.key ||
        newKeyValue;
      const list = await fetchOpenRouterModels(key);
      setOrModels(list);
    } catch {
      // Keep featured defaults silently if fetch blocked
    } finally {
      setOrLoading(false);
    }
  };

  const handleAddKey = () => {
    const cleanKey = newKeyValue.trim();
    if (!cleanKey) return;
    const existingForProvider = activeProfile.apiKeys.filter((k) => k.provider === newProvider);
    const shouldDefault = existingForProvider.length === 0;
    const entry: VaultApiKey = {
      id: `key-${Date.now()}`,
      provider: newProvider,
      label: newLabel.trim() || `${PROVIDER_META[newProvider].name} Key`,
      key: cleanKey,
      textModel: newTextModel.trim() || PROVIDER_META[newProvider].defaultText,
      imageModel: PROVIDER_META[newProvider].defaultImage,
      videoModel: PROVIDER_META[newProvider].defaultVideo,
      isDefault: shouldDefault,
      status: 'untested',
      createdAt: Date.now(),
    };
    const nextKeys = [entry, ...activeProfile.apiKeys];
    const isTextCapable =
      newProvider === 'gemini' ||
      newProvider === 'openrouter' ||
      newProvider === 'openai' ||
      newProvider === 'anthropic';
    const isImageCapable =
      newProvider === 'gemini' ||
      newProvider === 'openrouter' ||
      newProvider === 'openai' ||
      newProvider === 'fal';
    const nextVideo: VideoProvider =
      newProvider === 'fal'
        ? 'fal'
        : newProvider === 'runway'
        ? 'runway'
        : newProvider === 'luma'
        ? 'luma'
        : activeProfile.activeVideoProvider ?? 'none';

    onUpdateProfile({
      ...activeProfile,
      apiKeys: nextKeys,
      freeBrowserMode: false,
      activeTextProvider:
        activeProfile.freeBrowserMode && isTextCapable
          ? newProvider
          : activeProfile.activeTextProvider,
      activeImageProvider:
        activeProfile.freeBrowserMode && isImageCapable
          ? newProvider
          : activeProfile.activeImageProvider,
      activeVideoProvider: nextVideo,
    });
    setNewLabel('');
    setNewKeyValue('');
  };

  const handleSetDefault = (keyItem: VaultApiKey) => {
    const nextKeys = activeProfile.apiKeys.map((k) =>
      k.provider === keyItem.provider ? { ...k, isDefault: k.id === keyItem.id } : k
    );
    onUpdateProfile({
      ...activeProfile,
      apiKeys: nextKeys,
    });
  };

  const handleTestKey = async (keyItem: VaultApiKey) => {
    setTestingId(keyItem.id);
    const result = await testProviderApiKey(keyItem.provider, keyItem.key);
    const nextKeys = activeProfile.apiKeys.map((k) =>
      k.id === keyItem.id
        ? {
            ...k,
            status: result.status,
            statusMessage: result.message,
            lastTestedAt: Date.now(),
          }
        : k
    );
    onUpdateProfile({ ...activeProfile, apiKeys: nextKeys });
    setTestingId(null);
  };

  const handleSaveEditKey = (id: string) => {
    if (!editKeyValue.trim()) return;
    const nextKeys = activeProfile.apiKeys.map((k) =>
      k.id === id
        ? {
            ...k,
            label: editLabel.trim() || k.label,
            key: editKeyValue.trim(),
            status: 'untested' as const,
            statusMessage: undefined,
          }
        : k
    );
    onUpdateProfile({ ...activeProfile, apiKeys: nextKeys });
    setEditingId(null);
  };

  const handleDeleteKey = (id: string) => {
    const target = activeProfile.apiKeys.find((k) => k.id === id);
    let nextKeys = activeProfile.apiKeys.filter((k) => k.id !== id);
    // Promote next key of same provider if default was removed
    if (target?.isDefault) {
      const fallbackIdx = nextKeys.findIndex((k) => k.provider === target.provider);
      if (fallbackIdx !== -1) {
        nextKeys = nextKeys.map((k, i) => (i === fallbackIdx ? { ...k, isDefault: true } : k));
      }
    }
    onUpdateProfile({ ...activeProfile, apiKeys: nextKeys });
    setConfirmDeleteId(null);
  };

  const handleToggleMode = (useOffline: boolean) => {
    if (useOffline) {
      onUpdateProfile({
        ...activeProfile,
        freeBrowserMode: true,
        activeTextProvider: 'browser',
        activeImageProvider: 'browser',
        activeVideoProvider: 'none',
      });
      onToast?.('Switched to Free Offline Mode', 'success');
    } else {
      const textCapable = activeProfile.apiKeys.find(
        (k) =>
          k.isDefault &&
          (k.provider === 'gemini' ||
            k.provider === 'openrouter' ||
            k.provider === 'openai' ||
            k.provider === 'anthropic')
      );
      const imgCapable = activeProfile.apiKeys.find(
        (k) =>
          k.isDefault &&
          (k.provider === 'gemini' ||
            k.provider === 'openrouter' ||
            k.provider === 'openai' ||
            k.provider === 'fal')
      );
      const firstText: TextProvider =
        textCapable &&
        (textCapable.provider === 'gemini' ||
          textCapable.provider === 'openrouter' ||
          textCapable.provider === 'openai' ||
          textCapable.provider === 'anthropic')
          ? textCapable.provider
          : 'gemini';
      const firstImg: ImageProvider =
        imgCapable &&
        (imgCapable.provider === 'gemini' ||
          imgCapable.provider === 'openrouter' ||
          imgCapable.provider === 'openai' ||
          imgCapable.provider === 'fal')
          ? imgCapable.provider
          : 'gemini';
      onUpdateProfile({
        ...activeProfile,
        freeBrowserMode: false,
        activeTextProvider: firstText,
        activeImageProvider: firstImg,
      });
      onToast?.(
        activeProfile.apiKeys.length === 0
          ? 'API Key Mode enabled — add a key below or switch back to Free Offline Mode'
          : 'Switched to API Key Mode',
        activeProfile.apiKeys.length === 0 ? 'warning' : 'success'
      );
    }
  };

  const hasGeminiKey = activeProfile.apiKeys.some((k) => k.provider === 'gemini');
  const hasOpenRouterKey = activeProfile.apiKeys.some((k) => k.provider === 'openrouter');
  const hasAnyFreeTextKey = hasGeminiKey || hasOpenRouterKey;

  const handleApplyFreeStack = () => {
    const nextText: TextProvider = hasGeminiKey
      ? 'gemini'
      : hasOpenRouterKey
      ? 'openrouter'
      : 'browser';
    const nextImage: ImageProvider = hasGeminiKey ? 'gemini' : 'browser';
    const cleanOrModel =
      !settings.openrouterTextModel ||
      settings.openrouterTextModel.includes('llama-3.3') ||
      settings.openrouterTextModel.includes('deepseek-r1')
        ? 'z-ai/glm-5.3:free'
        : settings.openrouterTextModel;

    onUpdateProfile({
      ...activeProfile,
      freeBrowserMode: nextText === 'browser' && nextImage === 'browser',
      activeTextProvider: nextText,
      activeImageProvider: nextImage,
      activeVideoProvider: 'none',
    });
    if (cleanOrModel !== settings.openrouterTextModel) {
      onSettingsChange({ ...settings, openrouterTextModel: cleanOrModel });
    }
    onToast?.(
      nextText === 'browser'
        ? 'Free Stack applied (Offline Blueprints + Pollinations + 60fps Engine)'
        : `Free Stack applied (${nextText === 'gemini' ? 'Gemini Free Tier' : 'OpenRouter :free'} + 60fps Engine)`,
      'success'
    );
  };

  const focusAddKeyFor = (provider: KeyProviderId) => {
    setNewProvider(provider);
    setNewTextModel(PROVIDER_META[provider].defaultText);
    window.setTimeout(() => {
      keyInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      keyInputRef.current?.focus();
    }, 60);
  };

  const handleCreateProfileSubmit = async () => {
    if (!newUsername.trim()) return;
    await onCreateProfile(newUsername.trim(), newAvatarId, newPin.trim() || undefined);
    setNewUsername('');
    setNewPin('');
    setCreatingProfile(false);
  };

  const handleAttemptSwitch = (profile: CreatorProfile) => {
    if (profile.id === activeProfile.id) return;
    if (profile.pinHash) {
      setUnlockTarget(profile);
      setUnlockPin('');
      setPinError(null);
    } else {
      onSwitchProfile(profile.id);
    }
  };

  const handleUnlockSubmit = async () => {
    if (!unlockTarget?.pinHash) return;
    const h = await hashPin(unlockPin);
    if (h === unlockTarget.pinHash) {
      onSwitchProfile(unlockTarget.id);
      setUnlockTarget(null);
      setUnlockPin('');
      setPinError(null);
    } else {
      setPinError('Incorrect PIN. Try again.');
    }
  };

  const handleExportBackup = async () => {
    const json = await exportAccountBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `inkframe-account-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setBackupNotice('Exported full account backup (.json)');
    setTimeout(() => setBackupNotice(null), 2600);
  };

  const handleImportBackupFile = async (file?: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const { profileCount, projectCount } = await importAccountBackupJson(text);
      await onBackupImported();
      setBackupNotice(`Restored ${profileCount} profile(s) & ${projectCount} project(s).`);
      setTimeout(() => setBackupNotice(null), 3200);
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : 'Invalid backup file.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="vault-modal-title"
        tabIndex={-1}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#2a2f3c] bg-[#111318] shadow-2xl focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#222630] px-6 py-4">
          <div className="flex items-center gap-3">
            <ProfileAvatarIcon avatarId={activeProfile.avatarId} size={36} />
            <div>
              <h2 id="vault-modal-title" className="font-display text-base font-bold text-[#f1f3f5]">
                {authUser?.displayName || activeProfile.username} — Account &amp; API Vault
              </h2>
              <p className="flex items-center gap-1.5 text-xs text-[#8d95a6]">
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-400" />
                {authUser
                  ? `Signed in (${authUser.email}) · API keys stay local`
                  : 'Sign in for cloud project sync or use local IndexedDB'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProjects();
              }}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-[#2d3240] bg-[#171a22] px-3 text-xs font-medium text-[#dce1ea] hover:border-indigo-400"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              My Projects
            </button>
            <button
              type="button"
              aria-label="Close vault modal"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2a2f3c] bg-[#171a21] text-[#9098a9] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div
          role="tablist"
          aria-label="Account and API vault tabs"
          className="flex items-center gap-6 overflow-x-auto border-b border-[#20242e] bg-[#0e1015] px-6"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'cloud'}
            onClick={() => setTab('cloud')}
            className={`relative flex shrink-0 items-center gap-1.5 py-3 text-xs font-semibold ${
              tab === 'cloud' ? 'text-[#f1f3f5]' : 'text-[#8891a2] hover:text-white'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" />
            Cloud Account
            {authUser && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
            {tab === 'cloud' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#6366f1]" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'keys'}
            onClick={() => setTab('keys')}
            className={`relative flex shrink-0 items-center gap-1.5 py-3 text-xs font-semibold ${
              tab === 'keys' ? 'text-[#f1f3f5]' : 'text-[#8891a2] hover:text-white'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            My API Keys ({activeProfile.apiKeys.length})
            {tab === 'keys' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#6366f1]" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'profile'}
            onClick={() => setTab('profile')}
            className={`relative flex shrink-0 items-center gap-1.5 py-3 text-xs font-semibold ${
              tab === 'profile' ? 'text-[#f1f3f5]' : 'text-[#8891a2] hover:text-white'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Profiles &amp; Backup ({profiles.length})
            {tab === 'profile' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#6366f1]" />
            )}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {tab === 'cloud' ? (
            <FirebaseAuthTab
              user={authUser}
              authReady={authReady}
              activeProfile={activeProfile}
              localProjectCount={localProjectCount}
              cloudProjectCount={cloudProjectCount}
              syncing={cloudSyncing}
              syncMessage={cloudSyncMessage}
              onSyncNow={onCloudSyncNow}
              onPullFromCloud={onCloudPull}
              onOpenProjects={() => {
                onClose();
                onOpenProjects();
              }}
              onUserRefreshed={onAuthUserRefreshed}
            />
          ) : tab === 'keys' ? (
            <>
              {/* Prominent Seamless Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2a2f3c] bg-[#151820] p-4">
                <div>
                  <p className="text-xs font-bold text-[#f1f3f5]">Studio Mode Switcher</p>
                  <p className="mt-0.5 text-[11px] text-[#8d95a6]">
                    Switch freely anytime—none of your saved keys or projects are lost.
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-[#0b0d11] p-1">
                  <button
                    type="button"
                    aria-pressed={activeProfile.freeBrowserMode}
                    onClick={() => handleToggleMode(true)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                      activeProfile.freeBrowserMode
                        ? 'bg-[#6366f1] text-white'
                        : 'text-[#8d95a6] hover:text-white'
                    }`}
                  >
                    100% Free Offline Mode
                  </button>
                  <button
                    type="button"
                    aria-pressed={!activeProfile.freeBrowserMode}
                    onClick={() => handleToggleMode(false)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                      !activeProfile.freeBrowserMode
                        ? 'bg-emerald-400 text-[#041d12]'
                        : 'text-[#8d95a6] hover:text-white'
                    }`}
                  >
                    API Key Mode
                  </button>
                </div>
              </div>

              {/* Zero-Key Notice Banner inside API Keys Tab */}
              {!activeProfile.freeBrowserMode && activeProfile.apiKeys.length === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-500/45 bg-indigo-950/35 px-4 py-3 text-xs text-indigo-100">
                  <div className="min-w-0">
                    <p className="font-semibold text-indigo-300">
                      API Key Mode is active with 0 saved keys
                    </p>
                    <p className="mt-0.5 text-[11px] text-indigo-200/85">
                      Paste a free Gemini or OpenRouter key below, or switch right back to 100% Free Offline Mode.
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => keyInputRef.current?.focus()}
                      className="rounded-lg border border-indigo-400/50 bg-[#161922] px-3 py-1.5 text-[11px] font-semibold text-indigo-300 hover:bg-[#1f2431]"
                    >
                      Add Key Below
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleMode(true)}
                      className="rounded-lg bg-[#6366f1] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#818cf8]"
                    >
                      Switch to Free Offline Mode
                    </button>
                  </div>
                </div>
              )}

              {/* 5-Step Free IFNation-Style Setup Blueprint */}
              <div className="overflow-hidden rounded-xl border border-[#252a36] bg-[#12151c]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252a36] bg-[#151922] px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setFreeGuideOpen((v) => !v)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Sparkles className="h-4 w-4 shrink-0 text-indigo-400" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#f1f5f9]">
                        Free Setup Guide: IFNation-Style Videos (Step by Step)
                      </p>
                      <p className="truncate text-[11px] text-[#94a3b8]">
                        Every step works for $0 — no paid video APIs or credit card required.
                      </p>
                    </div>
                    {freeGuideOpen ? (
                      <ChevronUp className="ml-auto h-4 w-4 shrink-0 text-[#94a3b8]" />
                    ) : (
                      <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-[#94a3b8]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyFreeStack}
                    className="studio-btn shrink-0 rounded-lg bg-[#6366f1] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#818cf8]"
                  >
                    Apply Free Stack
                  </button>
                </div>

                {freeGuideOpen && (
                  <div className="divide-y divide-[#252a36]/80 px-4 py-1 text-xs">
                    {/* Step 1: Free Script & Director AI */}
                    <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex gap-2.5">
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                            hasAnyFreeTextKey
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-indigo-500/20 text-indigo-300'
                          }`}
                        >
                          {hasAnyFreeTextKey ? <CheckCircle2 className="h-3.5 w-3.5" /> : '1'}
                        </span>
                        <div className="space-y-1">
                          <p className="font-semibold text-[#f1f5f9]">
                            Get a Free Script &amp; Director Key (Better Stories)
                          </p>
                          <p className="text-[11px] leading-relaxed text-[#94a3b8]">
                            Grab a free <strong className="text-[#e2e8f0]">Gemini API key</strong> at Google AI Studio or a free <strong className="text-[#e2e8f0]">OpenRouter key</strong> (uses <span className="font-mono text-emerald-300">z-ai/glm-5.3:free</span> with auto-fallback to <span className="font-mono text-emerald-300">openrouter/free</span>). Paste it below and click <strong className="text-[#e2e8f0]">Save Key</strong>. Skip this anytime to use Offline Story Blueprints free.
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <a
                              href="https://aistudio.google.com/apikey"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-[#3a4254] bg-[#181c25] px-2 py-1 text-[10px] font-medium text-indigo-300 hover:border-indigo-400"
                            >
                              Google AI Studio Key
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                            <a
                              href="https://openrouter.ai/keys"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-[#3a4254] bg-[#181c25] px-2 py-1 text-[10px] font-medium text-emerald-300 hover:border-emerald-400"
                            >
                              OpenRouter Free Key
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1.5 pl-7 sm:pl-0">
                        <button
                          type="button"
                          onClick={() => focusAddKeyFor('gemini')}
                          className="studio-btn rounded-md border border-[#3a4254] bg-[#181c25] px-2.5 py-1 text-[10px] font-semibold text-[#f1f5f9] hover:border-indigo-400"
                        >
                          Add Gemini
                        </button>
                        <button
                          type="button"
                          onClick={() => focusAddKeyFor('openrouter')}
                          className="studio-btn rounded-md border border-[#3a4254] bg-[#181c25] px-2.5 py-1 text-[10px] font-semibold text-[#f1f5f9] hover:border-emerald-400"
                        >
                          Add OpenRouter
                        </button>
                      </div>
                    </div>

                    {/* Step 2: Free Character & Scene Artwork */}
                    <div className="flex items-start gap-2.5 py-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                        <ImageIcon className="h-3 w-3" />
                      </span>
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[#f1f5f9]">
                          2. Free Custom Anime Art &amp; Cutout Characters
                        </p>
                        <p className="text-[11px] leading-relaxed text-[#94a3b8]">
                          Keep <strong className="text-[#e2e8f0]">Active 4K Image AI</strong> on <span className="text-emerald-300">Pollinations [Free]</span> (no key needed) or <span className="text-indigo-300">Nano Banana 3 [Free Tier]</span> if you added a Gemini key. In the right Inspector, use the <strong className="text-[#e2e8f0]">Green-Screen (#00FF00) Cutout</strong> slider so your character stands cleanly over every scene background.
                        </p>
                      </div>
                    </div>

                    {/* Step 3: Free Natural Voiceover & Baked Lip-Flap */}
                    <div className="flex items-start gap-2.5 py-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-300">
                        <Mic className="h-3 w-3" />
                      </span>
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[#f1f5f9]">
                          3. Free Voiceover With Auto Lip-Sync &amp; Clean Audio
                        </p>
                        <p className="text-[11px] leading-relaxed text-[#94a3b8]">
                          Use the Timeline Stage&apos;s <strong className="text-[#e2e8f0]">Voice picker</strong> for ranked Natural/Neural browser voices (with automatic punctuation pauses + Speed/Warmth sliders). To bake spoken audio straight into your downloaded MP4/WebM, record or upload your own free MP3 on each scene — the studio runs 85Hz rumble cut, gentle vocal compression, normalization, and automatic lip-flap bounce on export.
                        </p>
                      </div>
                    </div>

                    {/* Step 4: Free 60fps Motion-Comic Animation */}
                    <div className="flex items-start gap-2.5 py-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                        <Film className="h-3 w-3" />
                      </span>
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[#f1f5f9]">
                          4. Free 60fps Motion-Comic Engine (Skip Paid Video APIs)
                        </p>
                        <p className="text-[11px] leading-relaxed text-[#94a3b8]">
                          Leave <strong className="text-[#e2e8f0]">AI Video Engine</strong> on <span className="text-emerald-300">60fps Motion Comic [Free]</span>. Then open <strong className="text-[#e2e8f0]">Auto-Studio</strong> and click <strong className="text-[#e2e8f0]">Generate &amp; Direct Whole Video</strong> to auto-wire walk/dash paths, character flips, camera shakes/zooms, speed lines, impact flashes, rain/embers, SFX, auto-ducked BGM, and bold captions.
                        </p>
                      </div>
                    </div>

                    {/* Step 5: Free Export & YouTube Kit */}
                    <div className="flex items-start gap-2.5 py-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-300">
                        <Download className="h-3 w-3" />
                      </span>
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[#f1f5f9]">
                          5. Free Full HD/4K Export &amp; YouTube Thumbnail Kit
                        </p>
                        <p className="text-[11px] leading-relaxed text-[#94a3b8]">
                          Click <strong className="text-[#e2e8f0]">Export Video</strong> to download 16:9 HD/4K or 9:16 Shorts right from your browser, plus an auto-rendered 1280×720 Thumbnail PNG, Asset Pack ZIP, and timestamped YouTube chapters &amp; tags. You can also back up projects anytime as <span className="font-mono text-[#e2e8f0]">.json</span> in My Projects.
                        </p>
                      </div>
                    </div>

                    {/* Honest note */}
                    <div className="py-2.5 text-[10.5px] leading-relaxed text-[#94a3b8]">
                      <strong className="text-[#cbd5e1]">Honest limit:</strong> Free browser mode creates crisp <strong className="text-[#e2e8f0]">2D motion-comic storytelling</strong> (not hand-drawn 24fps anime fights) and uses standard voices or your own recordings (it never clones a real YouTuber&apos;s exact voice).
                    </div>
                  </div>
                )}
              </div>

              {/* Active Routing */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1.5">
                  <span className="flex items-center justify-between text-xs font-medium text-[#b5bcc9]">
                    <span>Active Script AI</span>
                    <span className="rounded bg-[#1a1f29] px-1.5 py-0.5 font-mono text-[10px] text-indigo-300">
                      {activeProfile.freeBrowserMode || activeProfile.activeTextProvider === 'browser'
                        ? 'Free'
                        : activeProfile.activeTextProvider === 'gemini' ||
                          activeProfile.activeTextProvider === 'openrouter'
                        ? 'Free Tier'
                        : 'Paid API'}
                    </span>
                  </span>
                  <select
                    value={activeProfile.freeBrowserMode ? 'browser' : activeProfile.activeTextProvider}
                    onChange={(e) => {
                      const val = e.target.value as TextProvider;
                      onUpdateProfile({
                        ...activeProfile,
                        activeTextProvider: val,
                        freeBrowserMode:
                          val === 'browser' &&
                          activeProfile.activeImageProvider === 'browser' &&
                          (activeProfile.activeVideoProvider ?? 'none') === 'none',
                      });
                    }}
                    className="h-9 rounded-lg border border-[#2b303c] bg-[#0c0e13] px-3 text-xs text-[#f1f3f5]"
                  >
                    <option value="browser">Story Blueprints [Free]</option>
                    <option value="gemini">Gemini Flash [Free Tier]</option>
                    <option value="openrouter">
                      {`OpenRouter · ${
                        !settings.openrouterTextModel ||
                        settings.openrouterTextModel.includes('llama-3.3') ||
                        settings.openrouterTextModel.includes('deepseek-r1')
                          ? 'z-ai/glm-5.3:free'
                          : settings.openrouterTextModel
                      }`}
                    </option>
                    <option value="openai">OpenAI GPT [Paid]</option>
                    <option value="anthropic">Claude [Paid]</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                    <span className="flex items-center justify-between text-xs font-medium text-[#b5bcc9]">
                    <span>Active 4K Image AI</span>
                    <span className="rounded bg-[#1a1f29] px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                      {activeProfile.freeBrowserMode || activeProfile.activeImageProvider === 'browser'
                        ? 'Free'
                        : activeProfile.activeImageProvider === 'gemini' ||
                          activeProfile.activeImageProvider === 'openrouter'
                        ? 'Free Tier'
                        : 'Paid API'}
                    </span>
                  </span>
                  <select
                    value={activeProfile.freeBrowserMode ? 'browser' : activeProfile.activeImageProvider}
                    onChange={(e) => {
                      const val = e.target.value as ImageProvider;
                      onUpdateProfile({
                        ...activeProfile,
                        activeImageProvider: val,
                        freeBrowserMode:
                          val === 'browser' &&
                          activeProfile.activeTextProvider === 'browser' &&
                          (activeProfile.activeVideoProvider ?? 'none') === 'none',
                      });
                    }}
                    className="h-9 rounded-lg border border-[#2b303c] bg-[#0c0e13] px-3 text-xs text-[#f1f3f5]"
                  >
                    <option value="browser">Pollinations [Free]</option>
                    <option value="gemini">Nano Banana 3 [Free Tier]</option>
                    <option value="openrouter">OpenRouter Image [Tier]</option>
                    <option value="fal">Fal Flux Ultra [Paid]</option>
                    <option value="openai">OpenAI Image [Paid]</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="flex items-center justify-between text-xs font-medium text-[#b5bcc9]">
                    <span>AI Video Engine</span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                        activeProfile.freeBrowserMode ||
                        (activeProfile.activeVideoProvider ?? 'none') === 'none'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-indigo-500/15 text-indigo-300'
                      }`}
                    >
                      {activeProfile.freeBrowserMode ||
                      (activeProfile.activeVideoProvider ?? 'none') === 'none'
                        ? 'Free Default'
                        : 'Paid API'}
                    </span>
                  </span>
                  <select
                    value={
                      activeProfile.freeBrowserMode
                        ? 'none'
                        : activeProfile.activeVideoProvider || 'none'
                    }
                    onChange={(e) => {
                      const val = e.target.value as VideoProvider;
                      onUpdateProfile({
                        ...activeProfile,
                        activeVideoProvider: val,
                        freeBrowserMode:
                          val === 'none' &&
                          activeProfile.activeTextProvider === 'browser' &&
                          activeProfile.activeImageProvider === 'browser',
                      });
                    }}
                    className="h-9 rounded-lg border border-[#2b303c] bg-[#0c0e13] px-3 text-xs text-[#f1f3f5]"
                  >
                    <option value="none">60fps Motion Comic [Free]</option>
                    <option value="fal">Fal Kling v2 [Paid]</option>
                    <option value="gemini-veo">Google Veo 2 [Paid]</option>
                    <option value="runway">Runway Gen-4 [Paid]</option>
                    <option value="luma">Luma Ray-2 [Paid]</option>
                  </select>
                </label>
              </div>

              {/* Add New API Key Form */}
              <div className="space-y-3 rounded-xl border border-[#272b38] bg-[#14171f] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-[#f1f3f5]">Add API Key to Vault</h3>
                  {newProvider === 'openrouter' && (
                    <button
                      type="button"
                      onClick={() => void handleFetchOpenRouter()}
                      disabled={orLoading}
                      className="flex items-center gap-1 rounded-md border border-[#2f3543] bg-[#1b1f29] px-2.5 py-1 text-[11px] font-medium text-[#d4dae4] transition-colors hover:border-indigo-400"
                    >
                      {orLoading ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                      Auto-Fetch :free Models
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <select
                    value={newProvider}
                    onChange={(e) => {
                      const p = e.target.value as KeyProviderId;
                      setNewProvider(p);
                      setNewTextModel(PROVIDER_META[p].defaultText);
                    }}
                    className="h-9 rounded-lg border border-[#2b303c] bg-[#0c0e13] px-2.5 text-xs text-[#f1f3f5] sm:col-span-3"
                  >
                    <option value="gemini">Gemini + Veo 4K [Free Tier]</option>
                    <option value="openrouter">OpenRouter (:free) [Free Tier]</option>
                    <option value="fal">Fal.ai Flux/Kling v2 [Paid API]</option>
                    <option value="runway">Runway Gen-4 Video [Paid API]</option>
                    <option value="luma">Luma Dream Ray-2 [Paid API]</option>
                    <option value="openai">OpenAI GPT + TTS [Paid API]</option>
                    <option value="anthropic">Claude Anthropic [Paid API]</option>
                  </select>

                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Label (e.g. My Free Key)"
                    className="h-9 rounded-lg border border-[#2b303c] bg-[#0c0e13] px-3 text-xs text-[#f1f3f5] placeholder-[#525a6b] sm:col-span-3"
                  />

                  <input
                    ref={keyInputRef}
                    type="password"
                    value={newKeyValue}
                    onChange={(e) => setNewKeyValue(e.target.value)}
                    placeholder={PROVIDER_META[newProvider].placeholder}
                    className="h-9 rounded-lg border border-[#2b303c] bg-[#0c0e13] px-3 font-mono text-xs text-[#f1f3f5] placeholder-[#525a6b] sm:col-span-4"
                  />

                  <button
                    type="button"
                    disabled={!newKeyValue.trim()}
                    onClick={handleAddKey}
                    className="flex h-9 items-center justify-center gap-1 rounded-lg bg-[#6366f1] px-3 text-xs font-semibold text-white transition-all hover:bg-[#818cf8] active:scale-[0.97] disabled:opacity-40 sm:col-span-2"
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                    Save Key
                  </button>
                </div>

                {/* Optional OpenRouter searchable picker + custom model ID */}
                {newProvider === 'openrouter' && (
                  <div className="space-y-2">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setOrDropdownOpen((v) => !v)}
                        className="flex h-8 w-full items-center justify-between rounded-md border border-[#2b303c] bg-[#0c0e13] px-2.5 font-mono text-[11px] text-[#dce1ea] transition-colors hover:border-[#3a4254]"
                      >
                        <span className="truncate">Default model: {newTextModel}</span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#767f91]" />
                      </button>
                      {orDropdownOpen && (
                        <div className="absolute left-0 right-0 top-9 z-40 rounded-lg border border-[#323846] bg-[#14171e] p-2 shadow-2xl">
                          <div className="mb-1.5 flex items-center gap-1.5 rounded border border-[#2b303c] bg-[#0c0e13] px-2">
                            <Search className="h-3 w-3 text-[#767f91]" />
                            <input
                              type="text"
                              value={orSearch}
                              onChange={(e) => setOrSearch(e.target.value)}
                              placeholder="Search OpenRouter models..."
                              className="h-7 w-full bg-transparent text-[11px] text-white focus:outline-none"
                            />
                          </div>
                          <div className="mb-1.5 flex gap-1 rounded bg-[#0c0e13] p-0.5">
                            {(['free', 'image', 'all'] as const).map((f) => (
                              <button
                                key={f}
                                type="button"
                                aria-pressed={orFilter === f}
                                onClick={() => setOrFilter(f)}
                                className={`flex-1 rounded py-0.5 text-[10px] font-medium transition-colors ${
                                  orFilter === f ? 'bg-[#252a36] text-indigo-300' : 'text-[#8891a2]'
                                }`}
                              >
                                {f === 'free' ? 'Free only' : f === 'image' ? 'Image' : 'All'}
                              </button>
                            ))}
                          </div>
                          <div className="max-h-36 space-y-0.5 overflow-y-auto">
                            {(orModels.length === 0
                              ? FEATURED_OPENROUTER_FREE_MODELS.map((id) => ({
                                  id,
                                  name: id,
                                  isFree: true,
                                  supportsImage: false,
                                }))
                              : filteredOrModels
                            ).map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  setNewTextModel(m.id);
                                  onSettingsChange({ ...settings, openrouterTextModel: m.id });
                                  setOrDropdownOpen(false);
                                }}
                                className="flex w-full items-center justify-between rounded px-2 py-1 text-left font-mono text-[10px] text-[#dce1ea] hover:bg-[#202531]"
                              >
                                <span className="truncate">{m.id}</span>
                                {m.isFree && (
                                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                                    FREE
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-medium text-[#94a3b8]">
                        Custom OpenRouter Model ID (optional — paste any new :free model)
                      </label>
                      <input
                        type="text"
                        value={newTextModel}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewTextModel(val);
                          onSettingsChange({ ...settings, openrouterTextModel: val });
                        }}
                        placeholder="e.g. z-ai/glm-5.3:free (falls back to openrouter/free)"
                        className="h-8 rounded-md border border-[#2b303c] bg-[#0c0e13] px-2.5 font-mono text-[11px] text-[#f1f5f9] placeholder-[#525a6b] focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Saved Key Cards */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-[#c5cbd6]">
                  Saved API Keys ({activeProfile.apiKeys.length})
                </h3>

                {activeProfile.apiKeys.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#2b3140] bg-[#13161d] py-8 text-center">
                    <p className="text-xs font-medium text-[#d4dae4]">No API keys added yet</p>
                    <p className="mt-1 text-[11px] text-[#7e8799]">
                      Stay in 100% Free Offline Mode above, or add a free Gemini / OpenRouter key to unlock AI generation.
                    </p>
                  </div>
                ) : (
                  activeProfile.apiKeys.map((k) => {
                    const revealed = Boolean(revealedIds[k.id]);
                    const isEditing = editingId === k.id;
                    const isDeleting = confirmDeleteId === k.id;
                    const statusBadge =
                      k.status === 'valid'
                        ? { text: 'Active', cls: 'text-emerald-300' }
                        : k.status === 'quota'
                        ? { text: 'Quota Exceeded', cls: 'text-red-300' }
                        : k.status === 'invalid'
                        ? { text: 'Invalid', cls: 'text-red-300' }
                        : { text: 'Untested', cls: 'text-[#8d95a6]' };

                    return (
                      <div
                        key={k.id}
                        className={`space-y-2.5 rounded-xl border p-3.5 ${
                          k.isDefault
                            ? 'border-indigo-400/60 bg-[#171a22]'
                            : 'border-[#252a36] bg-[#13161d]'
                        }`}
                      >
                        {isEditing ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={editLabel}
                              onChange={(e) => setEditLabel(e.target.value)}
                              className="h-8 flex-1 rounded-md border border-[#2f3545] bg-[#0c0e13] px-2.5 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={editKeyValue}
                              onChange={(e) => setEditKeyValue(e.target.value)}
                              className="h-8 flex-[1.4] rounded-md border border-[#2f3545] bg-[#0c0e13] px-2.5 font-mono text-xs text-white"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEditKey(k.id)}
                              className="h-8 rounded-md bg-[#6366f1] px-3 text-xs font-bold text-white"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="h-8 rounded-md border border-[#2f3545] px-2.5 text-xs text-[#9098a9]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-[#f1f3f5]">{k.label}</span>
                                <span className="text-[11px] text-[#8d95a6]">
                                  {PROVIDER_META[k.provider].name}
                                </span>
                                {k.isDefault && (
                                  <span className="text-[11px] font-semibold text-indigo-300">
                                    · Default
                                  </span>
                                )}
                                <span className={`text-[11px] font-semibold ${statusBadge.cls}`}>
                                  · {statusBadge.text}
                                </span>
                              </div>
                              <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-[#a5aebf]">
                                <span>{revealed ? k.key : maskApiKey(k.key)}</span>
                                <button
                                  type="button"
                                  aria-label={revealed ? 'Hide key' : 'Reveal key'}
                                  onClick={() =>
                                    setRevealedIds((prev) => ({ ...prev, [k.id]: !prev[k.id] }))
                                  }
                                  className="text-[#767f91] hover:text-white"
                                >
                                  {revealed ? (
                                    <EyeOff className="h-3.5 w-3.5" />
                                  ) : (
                                    <Eye className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                              {k.statusMessage && (
                                <p className="mt-0.5 text-[10px] text-[#8d95a6]">{k.statusMessage}</p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={testingId === k.id}
                                onClick={() => void handleTestKey(k)}
                                className="flex h-8 items-center gap-1 rounded-md border border-[#2f3545] bg-[#1b1f29] px-2.5 text-[11px] font-medium text-[#e2e6ed] hover:border-indigo-400"
                              >
                                {testingId === k.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Check className="h-3 w-3 text-indigo-400" />
                                )}
                                Test
                              </button>

                              {!k.isDefault && (
                                <button
                                  type="button"
                                  onClick={() => handleSetDefault(k)}
                                  className="flex h-8 items-center gap-1 rounded-md border border-[#2f3545] bg-[#1b1f29] px-2.5 text-[11px] font-medium text-[#d4dae4] hover:border-indigo-400"
                                >
                                  <Star className="h-3 w-3" />
                                  Set Default
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(k.id);
                                  setEditLabel(k.label);
                                  setEditKeyValue(k.key);
                                }}
                                aria-label="Edit key"
                                className="flex h-8 w-8 items-center justify-center rounded-md border border-[#2f3545] bg-[#1b1f29] text-[#b0b7c4] hover:text-white"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>

                              {isDeleting ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteKey(k.id)}
                                  className="h-8 rounded-md bg-red-600 px-2.5 text-[11px] font-semibold text-white hover:bg-red-500"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(k.id)}
                                  aria-label="Delete key"
                                  className="flex h-8 w-8 items-center justify-center rounded-md border border-[#2f3545] bg-[#1b1f29] text-[#9098a9] hover:border-red-500/50 hover:text-red-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            /* Profiles & Backup Tab */
            <div className="space-y-5">
              {/* Backup Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#272b38] bg-[#14171f] p-4">
                <div>
                  <h3 className="text-xs font-bold text-[#f1f3f5]">
                    Move Your Account Anywhere (.json Backup)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[#8d95a6]">
                    Download all profiles, saved API keys, and animation projects to restore on any other computer.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExportBackup()}
                    className="flex h-9 items-center gap-1.5 rounded-lg bg-[#6366f1] px-3.5 text-xs font-bold text-white hover:bg-[#818cf8]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Backup
                  </button>
                  <button
                    type="button"
                    onClick={() => backupInputRef.current?.click()}
                    className="flex h-9 items-center gap-1.5 rounded-lg border border-[#323846] bg-[#1b1f29] px-3.5 text-xs font-medium text-[#e2e6ed] hover:border-indigo-400"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import Backup
                  </button>
                  <input
                    ref={backupInputRef}
                    type="file"
                    accept="application/json"
                    onChange={(e) => void handleImportBackupFile(e.target.files?.[0])}
                    className="hidden"
                  />
                </div>
              </div>

              {backupNotice && (
                <p className="rounded-lg border border-indigo-400/40 bg-indigo-500/10 px-3.5 py-2 text-xs font-medium text-indigo-300">
                  {backupNotice}
                </p>
              )}

              {/* PIN Unlock Dialog */}
              {unlockTarget && (
                <div className="space-y-2.5 rounded-xl border border-indigo-400/60 bg-[#181c26] p-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-indigo-300">
                    <Lock className="h-4 w-4" />
                    Enter PIN for {unlockTarget.username}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      value={unlockPin}
                      onChange={(e) => setUnlockPin(e.target.value)}
                      placeholder="4-digit PIN"
                      className="h-9 w-40 rounded-md border border-[#323846] bg-[#0c0e13] px-3 font-mono text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handleUnlockSubmit()}
                      className="h-9 rounded-md bg-[#6366f1] px-4 text-xs font-bold text-white"
                    >
                      Unlock
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnlockTarget(null)}
                      className="h-9 rounded-md border border-[#323846] px-3 text-xs text-[#9098a9]"
                    >
                      Cancel
                    </button>
                  </div>
                  {pinError && <p className="text-xs text-red-400">{pinError}</p>}
                </div>
              )}

              {/* Profile Switcher Grid */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#c5cbd6]">Local Creator Profiles</h3>
                  <button
                    type="button"
                    onClick={() => setCreatingProfile((v) => !v)}
                    className="flex items-center gap-1 rounded-md border border-[#2f3545] bg-[#181c25] px-2.5 py-1.5 text-xs font-medium text-indigo-300 hover:border-indigo-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Profile
                  </button>
                </div>

                {creatingProfile && (
                  <div className="space-y-3 rounded-xl border border-[#2d3342] bg-[#151822] p-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-[#a5aebf]">Display Name</span>
                        <input
                          type="text"
                          value={newUsername}
                          onChange={(e) => setNewUsername(e.target.value)}
                          placeholder="e.g. Alex Studio"
                          className="h-9 rounded-md border border-[#2f3545] bg-[#0c0e13] px-3 text-xs text-white"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-[#a5aebf]">Optional PIN Lock</span>
                        <input
                          type="password"
                          value={newPin}
                          onChange={(e) => setNewPin(e.target.value)}
                          placeholder="Leave empty for no PIN"
                          className="h-9 rounded-md border border-[#2f3545] bg-[#0c0e13] px-3 font-mono text-xs text-white"
                        />
                      </label>
                    </div>
                    <div className="space-y-1.5">
                      <span className="text-[11px] text-[#a5aebf]">Choose 2D Avatar</span>
                      <div className="flex flex-wrap gap-2">
                        {PROFILE_AVATAR_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setNewAvatarId(opt.id)}
                            className={`rounded-full p-0.5 transition-transform ${
                              newAvatarId === opt.id
                                ? 'scale-105 ring-2 ring-indigo-500'
                                : 'opacity-75 hover:opacity-100'
                            }`}
                          >
                            <ProfileAvatarIcon avatarId={opt.id} size={36} />
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setCreatingProfile(false)}
                        className="rounded-md border border-[#2f3545] px-3 py-1.5 text-xs text-[#9098a9]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={!newUsername.trim()}
                        onClick={() => void handleCreateProfileSubmit()}
                        className="rounded-md bg-[#6366f1] px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                      >
                        Create Profile
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {profiles.map((p) => {
                    const isActive = p.id === activeProfile.id;
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
                          isActive
                            ? 'border-indigo-400/70 bg-indigo-500/10'
                            : 'border-[#252a36] bg-[#13161d]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleAttemptSwitch(p)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <ProfileAvatarIcon avatarId={p.avatarId} size={36} />
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate text-xs font-bold text-[#f1f3f5]">
                              {p.username}
                              {p.pinHash && <Lock className="h-3 w-3 text-[#8d95a6]" />}
                            </p>
                            <p className="text-[11px] text-[#8d95a6]">
                              {p.apiKeys.length} keys ·{' '}
                              {p.freeBrowserMode ? 'Offline Mode' : 'API Key Mode'}
                            </p>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {isActive && (
                            <span className="text-[10px] font-bold text-indigo-300">ACTIVE</span>
                          )}
                          {profiles.length > 1 && !isActive && (
                            confirmDeleteProfileId === p.id ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteProfile(p.id);
                                  setConfirmDeleteProfileId(null);
                                }}
                                className="rounded bg-red-600 px-2 py-1 text-[10px] font-semibold text-white"
                              >
                                Delete
                              </button>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Delete ${p.username}`}
                                onClick={() => setConfirmDeleteProfileId(p.id)}
                                className="flex h-7 w-7 items-center justify-center rounded border border-[#2f3545] text-[#8d95a6] hover:text-red-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
