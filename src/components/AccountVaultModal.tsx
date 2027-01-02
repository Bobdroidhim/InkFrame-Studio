import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Cloud,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Info,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Mic,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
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
import { maskApiKey, testKeyAndModelPing } from '../lib/keyTester';
import { fetchOpenRouterModels } from '../lib/providers';
import { FEATURED_OPENROUTER_FREE_MODELS } from '../lib/constants';
import {
  ACTIVE_GEMINI_DEFAULTS,
  DEFAULT_GEMINI_TEXT_MODEL,
  DEFAULT_OPENROUTER_FREE_MODEL,
  ModelDirectoryCache,
  UnifiedModelEntry,
  describeApiError,
  isModelPaidInDirectory,
  loadCachedModelDirectory,
  refreshModelDirectory,
} from '../lib/modelDirectory';
import { User } from 'firebase/auth';
import { ProfileAvatarIcon } from './ProfileAvatarIcon';
import { FirebaseAuthTab } from './FirebaseAuthTab';
import { ModelDirectoryPanel } from './ModelDirectoryPanel';
import { VideoGeneratorEntry, VideoGeneratorsPanel } from './VideoGeneratorsPanel';
import { useModalAccessibility } from '../hooks/useModalAccessibility';
import { ToastVariant } from './ToastHost';

interface AccountVaultModalProps {
  isOpen: boolean;
  initialTab: 'cloud' | 'keys' | 'models' | 'video' | 'profile';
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
    placeholder: 'Paste Gemini API key (AQ. or AIza)',
    defaultText: DEFAULT_GEMINI_TEXT_MODEL,
    defaultImage: 'gemini-nano-banana-3',
    defaultVideo: 'veo-2.0-generate-001',
  },
  openrouter: {
    name: 'OpenRouter',
    placeholder: 'Paste OpenRouter API key',
    defaultText: DEFAULT_OPENROUTER_FREE_MODEL,
  },
  openai: {
    name: 'OpenAI (GPT + 4K Image + TTS)',
    placeholder: 'Paste OpenAI API key',
    defaultText: 'gpt-4o-mini',
    defaultImage: 'gpt-image-1',
  },
  anthropic: {
    name: 'Anthropic Claude',
    placeholder: 'Paste Anthropic API key',
    defaultText: 'claude-3-5-sonnet-20241022',
  },
  groq: {
    name: 'Groq (Free Tier)',
    placeholder: 'Paste Groq API key (gsk_...)',
    defaultText: 'llama-3.3-70b-versatile',
  },
  requesty: {
    name: 'Requesty (Free Tier)',
    placeholder: 'Paste Requesty API key',
    defaultText: 'openai/gpt-4o-mini',
  },
  nvidia: {
    name: 'NVIDIA NIM (Free Tier)',
    placeholder: 'Paste NVIDIA NIM API key (nvapi-...)',
    defaultText: 'meta/llama-3.3-70b-instruct',
  },
  fal: {
    name: 'Fal.ai (Flux Ultra 4K + Kling v2 Video)',
    placeholder: 'Paste Fal.ai API key',
    defaultText: '',
    defaultImage: 'fal-ai/flux-pro/v1.1-ultra',
    defaultVideo: 'fal-ai/kling-video/v2/master/text-to-video',
  },
  runway: {
    name: 'Runway ML (Gen-4 Turbo Video)',
    placeholder: 'Paste Runway API key',
    defaultText: '',
    defaultVideo: 'gen4_turbo',
  },
  luma: {
    name: 'Luma Dream Machine (Ray-2 Video)',
    placeholder: 'Paste Luma API key',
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
  const [tab, setTab] = useState<'cloud' | 'keys' | 'models' | 'video' | 'profile'>(initialTab);
  useEffect(() => {
    if (isOpen) setTab(initialTab);
  }, [isOpen, initialTab]);

  // Live Auto-Updating Model Directory (cached 24h in localStorage)
  const [directory, setDirectory] = useState<ModelDirectoryCache>(() => loadCachedModelDirectory());
  const [directoryRefreshing, setDirectoryRefreshing] = useState(false);

  const savedGeminiKey =
    activeProfile.apiKeys.find((k) => k.provider === 'gemini' && k.isDefault)?.key ||
    activeProfile.apiKeys.find((k) => k.provider === 'gemini')?.key ||
    settings.geminiKey ||
    '';
  const savedOpenRouterKey =
    activeProfile.apiKeys.find((k) => k.provider === 'openrouter' && k.isDefault)?.key ||
    activeProfile.apiKeys.find((k) => k.provider === 'openrouter')?.key ||
    settings.openrouterKey ||
    '';
  const savedOpenAIKey =
    activeProfile.apiKeys.find((k) => k.provider === 'openai' && k.isDefault)?.key ||
    activeProfile.apiKeys.find((k) => k.provider === 'openai')?.key ||
    settings.openaiKey ||
    '';
  const savedAnthropicKey =
    activeProfile.apiKeys.find((k) => k.provider === 'anthropic' && k.isDefault)?.key ||
    activeProfile.apiKeys.find((k) => k.provider === 'anthropic')?.key ||
    settings.anthropicKey ||
    '';
  const savedGroqKey =
    activeProfile.apiKeys.find((k) => k.provider === 'groq' && k.isDefault)?.key ||
    activeProfile.apiKeys.find((k) => k.provider === 'groq')?.key ||
    settings.groqKey ||
    '';
  const savedRequestyKey =
    activeProfile.apiKeys.find((k) => k.provider === 'requesty' && k.isDefault)?.key ||
    activeProfile.apiKeys.find((k) => k.provider === 'requesty')?.key ||
    settings.requestyKey ||
    '';
  const savedNvidiaKey =
    activeProfile.apiKeys.find((k) => k.provider === 'nvidia' && k.isDefault)?.key ||
    activeProfile.apiKeys.find((k) => k.provider === 'nvidia')?.key ||
    settings.nvidiaKey ||
    '';

  const savedFalKey =
    activeProfile.apiKeys.find((k) => k.provider === 'fal' && k.isDefault)?.key ||
    activeProfile.apiKeys.find((k) => k.provider === 'fal')?.key ||
    settings.falKey ||
    '';
  const savedRunwayKey =
    activeProfile.apiKeys.find((k) => k.provider === 'runway' && k.isDefault)?.key ||
    activeProfile.apiKeys.find((k) => k.provider === 'runway')?.key ||
    settings.runwayKey ||
    '';
  const savedLumaKey =
    activeProfile.apiKeys.find((k) => k.provider === 'luma' && k.isDefault)?.key ||
    activeProfile.apiKeys.find((k) => k.provider === 'luma')?.key ||
    settings.lumaKey ||
    '';

  const savedProviders = {
    gemini: Boolean(savedGeminiKey.trim()),
    openrouter: Boolean(savedOpenRouterKey.trim()),
    openai: Boolean(savedOpenAIKey.trim()),
    anthropic: Boolean(savedAnthropicKey.trim()),
    groq: Boolean(savedGroqKey.trim()),
    requesty: Boolean(savedRequestyKey.trim()),
    nvidia: Boolean(savedNvidiaKey.trim()),
  };

  const savedVideoKeyFlags = {
    gemini: Boolean(savedGeminiKey.trim()),
    runway: Boolean(savedRunwayKey.trim()),
    fal: Boolean(savedFalKey.trim()),
    luma: Boolean(savedLumaKey.trim()),
  };

  const handleRefreshDirectory = async (force = false) => {
    setDirectoryRefreshing(true);
    try {
      const next = await refreshModelDirectory({
        force,
        geminiKey: savedGeminiKey,
        openrouterKey: savedOpenRouterKey,
        openaiKey: savedOpenAIKey,
        anthropicKey: savedAnthropicKey,
        groqKey: savedGroqKey,
        requestyKey: savedRequestyKey,
        nvidiaKey: savedNvidiaKey,
      });
      setDirectory(next);
      if (force) {
        onToast?.(
          `Model Directory refreshed (${next.models.length} models)`,
          'success'
        );
      }
    } catch {
      if (force) {
        onToast?.('Could not refresh live models. Showing cached defaults.', 'warning');
      }
    } finally {
      setDirectoryRefreshing(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    void handleRefreshDirectory(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const getExistingModelForProvider = (provider: KeyProviderId): string => {
    if (provider === 'gemini') return settings.geminiTextModel?.trim() || '';
    if (provider === 'openrouter') return settings.openrouterTextModel?.trim() || '';
    if (provider === 'openai') return settings.openaiTextModel?.trim() || '';
    if (provider === 'anthropic') return settings.anthropicTextModel?.trim() || '';
    if (provider === 'groq') return settings.groqTextModel?.trim() || '';
    if (provider === 'requesty') return settings.requestyTextModel?.trim() || '';
    if (provider === 'nvidia') return settings.nvidiaTextModel?.trim() || '';
    return '';
  };

  const getInitialModelForProvider = (provider: KeyProviderId): string => {
    const existing = getExistingModelForProvider(provider);
    if (existing) return existing;
    const savedKeyModel = activeProfile.apiKeys
      .find((k) => k.provider === provider && k.isDefault)
      ?.textModel?.trim();
    return savedKeyModel || PROVIDER_META[provider].defaultText;
  };

  // Add Key Form State
  const [newProvider, setNewProvider] = useState<KeyProviderId>('gemini');
  const [newLabel, setNewLabel] = useState('');
  const [newKeyValue, setNewKeyValue] = useState('');
  const [newTextModel, setNewTextModel] = useState(() => getInitialModelForProvider('gemini'));
  const [pendingModelSelection, setPendingModelSelection] = useState<{
    provider: KeyProviderId;
    modelId: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (pendingModelSelection?.provider === newProvider) {
      setNewTextModel(pendingModelSelection.modelId);
      return;
    }
    setNewTextModel(getInitialModelForProvider(newProvider));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isOpen,
    newProvider,
    pendingModelSelection,
    settings.geminiTextModel,
    settings.openrouterTextModel,
    settings.openaiTextModel,
    settings.anthropicTextModel,
    settings.groqTextModel,
    settings.requestyTextModel,
    settings.nvidiaTextModel,
  ]);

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
  const addKeyFormRef = useRef<HTMLDivElement | null>(null);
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

  const handleSelectDirectoryModel = (model: UnifiedModelEntry) => {
    if (!savedProviders[model.provider]) {
      focusAddKeyFor(model.provider);
      return;
    }
    if (model.provider === 'gemini') {
      onSettingsChange({ ...settings, geminiTextModel: model.id });
    } else if (model.provider === 'openrouter') {
      onSettingsChange({ ...settings, openrouterTextModel: model.id });
    } else if (model.provider === 'openai') {
      onSettingsChange({ ...settings, openaiTextModel: model.id });
    } else if (model.provider === 'anthropic') {
      onSettingsChange({ ...settings, anthropicTextModel: model.id });
    } else if (model.provider === 'groq') {
      onSettingsChange({ ...settings, groqTextModel: model.id });
    } else if (model.provider === 'requesty') {
      onSettingsChange({ ...settings, requestyTextModel: model.id });
    } else if (model.provider === 'nvidia') {
      onSettingsChange({ ...settings, nvidiaTextModel: model.id });
    }
    const nextKeys = activeProfile.apiKeys.map((k) =>
      k.provider === model.provider && k.isDefault ? { ...k, textModel: model.id } : k
    );
    onUpdateProfile({
      ...activeProfile,
      apiKeys: nextKeys,
      freeBrowserMode: false,
      activeTextProvider: model.provider,
    });
    onToast?.(`Active model set to ${model.id}`, 'success');
  };

  const handleSelectLocalFreeVideo = () => {
    onUpdateProfile({
      ...activeProfile,
      activeVideoProvider: 'none',
      freeBrowserMode:
        activeProfile.activeTextProvider === 'browser' &&
        activeProfile.activeImageProvider === 'browser',
    });
    onToast?.('Switched back to free 60fps Local Motion Engine', 'success');
  };

  const handleSelectPaidVideoProvider = (entry: VideoGeneratorEntry) => {
    if (!entry.keyProvider) {
      handleSelectLocalFreeVideo();
      return;
    }
    const flagKey = entry.keyProvider as 'gemini' | 'runway' | 'fal' | 'luma';
    if (!savedVideoKeyFlags[flagKey]) {
      focusAddKeyFor(entry.keyProvider);
      return;
    }
    if (entry.id === 'kling') {
      onSettingsChange({
        ...settings,
        falVideoModel: 'fal-ai/kling-video/v2/master/text-to-video',
      });
    } else if (entry.id === 'fal' && settings.falVideoModel.toLowerCase().includes('kling')) {
      onSettingsChange({
        ...settings,
        falVideoModel: 'fal-ai/veo2',
      });
    }
    onUpdateProfile({
      ...activeProfile,
      freeBrowserMode: false,
      activeVideoProvider: entry.provider,
    });
    onToast?.(`Video generator set to ${entry.name} (separate paid billing)`, 'info');
  };

  const handleSwitchToFreeFallback = (provider: 'openrouter' | 'gemini', modelId: string) => {
    const nextKeys = activeProfile.apiKeys.map((k) =>
      k.provider === provider && k.isDefault ? { ...k, textModel: modelId } : k
    );
    if (provider === 'gemini') {
      onSettingsChange({ ...settings, geminiTextModel: modelId });
      onUpdateProfile({
        ...activeProfile,
        apiKeys: nextKeys,
        freeBrowserMode: false,
        activeTextProvider: 'gemini',
      });
    } else {
      onSettingsChange({ ...settings, openrouterTextModel: modelId });
      onUpdateProfile({
        ...activeProfile,
        apiKeys: nextKeys,
        freeBrowserMode: false,
        activeTextProvider: 'openrouter',
      });
    }
    onToast?.(`Switched to free model ${modelId}`, 'success');
  };

  const activeTextModelId =
    activeProfile.activeTextProvider === 'gemini'
      ? settings.geminiTextModel || DEFAULT_GEMINI_TEXT_MODEL
      : activeProfile.activeTextProvider === 'openrouter'
      ? settings.openrouterTextModel || DEFAULT_OPENROUTER_FREE_MODEL
      : activeProfile.activeTextProvider === 'groq'
      ? settings.groqTextModel || 'llama-3.3-70b-versatile'
      : activeProfile.activeTextProvider === 'requesty'
      ? settings.requestyTextModel || 'openai/gpt-4o-mini'
      : activeProfile.activeTextProvider === 'nvidia'
      ? settings.nvidiaTextModel || 'meta/llama-3.3-70b-instruct'
      : undefined;

  const activeTextIsPaid =
    !activeProfile.freeBrowserMode &&
    isModelPaidInDirectory(activeProfile.activeTextProvider, activeTextModelId, directory.models);

  const handleFetchOpenRouter = async () => {
    setOrLoading(true);
    try {
      const key = savedOpenRouterKey || newKeyValue;
      const list = await fetchOpenRouterModels(key);
      setOrModels(list);
      void handleRefreshDirectory(true);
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
    const existingSelected = getExistingModelForProvider(newProvider);
    const targetModel =
      pendingModelSelection?.provider === newProvider
        ? pendingModelSelection.modelId
        : newProvider === 'openrouter'
        ? newTextModel.trim() || existingSelected || PROVIDER_META.openrouter.defaultText
        : existingSelected || newTextModel.trim() || PROVIDER_META[newProvider].defaultText;
    const entry: VaultApiKey = {
      id: `key-${Date.now()}`,
      provider: newProvider,
      label: newLabel.trim() || `${PROVIDER_META[newProvider].name} Key`,
      key: cleanKey,
      textModel: targetModel,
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
      newProvider === 'anthropic' ||
      newProvider === 'groq' ||
      newProvider === 'requesty' ||
      newProvider === 'nvidia';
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
      activeTextProvider: isTextCapable
        ? newProvider
        : activeProfile.activeTextProvider,
      activeImageProvider:
        activeProfile.freeBrowserMode && isImageCapable
          ? newProvider
          : activeProfile.activeImageProvider,
      activeVideoProvider: nextVideo,
    });
    if (isTextCapable) {
      if (newProvider === 'gemini') {
        onSettingsChange({ ...settings, geminiKey: cleanKey, geminiTextModel: targetModel });
      } else if (newProvider === 'openrouter') {
        onSettingsChange({ ...settings, openrouterKey: cleanKey, openrouterTextModel: targetModel });
      } else if (newProvider === 'openai') {
        onSettingsChange({ ...settings, openaiKey: cleanKey, openaiTextModel: targetModel });
      } else if (newProvider === 'anthropic') {
        onSettingsChange({ ...settings, anthropicKey: cleanKey, anthropicTextModel: targetModel });
      } else if (newProvider === 'groq') {
        onSettingsChange({ ...settings, groqKey: cleanKey, groqTextModel: targetModel });
      } else if (newProvider === 'requesty') {
        onSettingsChange({ ...settings, requestyKey: cleanKey, requestyTextModel: targetModel });
      } else if (newProvider === 'nvidia') {
        onSettingsChange({ ...settings, nvidiaKey: cleanKey, nvidiaTextModel: targetModel });
      }
      onToast?.(`Key saved & activated ${targetModel}`, 'success');
    } else {
      onToast?.(`${PROVIDER_META[newProvider].name} key saved`, 'success');
    }
    setPendingModelSelection(null);
    setNewLabel('');
    setNewKeyValue('');
    // Immediately refresh live model catalog using the newly saved key
    void refreshModelDirectory({
      force: true,
      geminiKey: newProvider === 'gemini' ? cleanKey : savedGeminiKey,
      openrouterKey: newProvider === 'openrouter' ? cleanKey : savedOpenRouterKey,
      openaiKey: newProvider === 'openai' ? cleanKey : savedOpenAIKey,
      anthropicKey: newProvider === 'anthropic' ? cleanKey : savedAnthropicKey,
      groqKey: newProvider === 'groq' ? cleanKey : savedGroqKey,
      requestyKey: newProvider === 'requesty' ? cleanKey : savedRequestyKey,
      nvidiaKey: newProvider === 'nvidia' ? cleanKey : savedNvidiaKey,
    })
      .then((next) => setDirectory(next))
      .catch(() => {});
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
    const activeModel =
      keyItem.provider === 'openrouter'
        ? settings.openrouterTextModel || keyItem.textModel
        : keyItem.provider === 'gemini'
        ? settings.geminiTextModel || keyItem.textModel
        : keyItem.provider === 'groq'
        ? settings.groqTextModel || keyItem.textModel
        : keyItem.provider === 'requesty'
        ? settings.requestyTextModel || keyItem.textModel
        : keyItem.provider === 'nvidia'
        ? settings.nvidiaTextModel || keyItem.textModel
        : keyItem.textModel;
    const result = await testKeyAndModelPing(keyItem.provider, keyItem.key, activeModel);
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
    onToast?.(
      result.status === 'valid'
        ? `${keyItem.label}: ${result.message}`
        : `${keyItem.label}: ${result.message}`,
      result.status === 'valid' ? 'success' : result.status === 'quota' ? 'warning' : 'error'
    );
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
            k.provider === 'anthropic' ||
            k.provider === 'groq' ||
            k.provider === 'requesty' ||
            k.provider === 'nvidia')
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
          textCapable.provider === 'anthropic' ||
          textCapable.provider === 'groq' ||
          textCapable.provider === 'requesty' ||
          textCapable.provider === 'nvidia')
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

  const focusAddKeyFor = (provider: KeyProviderId, modelId?: string) => {
    setTab('keys');
    setNewProvider(provider);
    const chosenModel = modelId?.trim() || getInitialModelForProvider(provider);
    setNewTextModel(chosenModel);
    if (modelId?.trim()) {
      setPendingModelSelection({ provider, modelId: modelId.trim() });
    } else {
      setPendingModelSelection(null);
    }
    window.setTimeout(() => {
      addKeyFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      keyInputRef.current?.focus();
    }, 80);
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
      data-lenis-prevent
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="vault-modal-title"
        tabIndex={-1}
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#26272c] bg-[#141519] shadow-2xl focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-[#26272c] px-6 py-4">
          <div className="flex items-center gap-3">
            <ProfileAvatarIcon avatarId={activeProfile.avatarId} size={36} />
            <div>
              <h2 id="vault-modal-title" className="font-display text-base font-bold text-[#f4f4f5]">
                {authUser?.displayName || activeProfile.username} — Account &amp; API Vault
              </h2>
              <p className="flex items-center gap-1.5 text-xs text-[#a1a1aa]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#a1a1aa]" strokeWidth={1.5} />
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
              className="flex h-8 items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#1b1c21] px-3 text-xs font-medium text-[#e4e4e7] transition-colors hover:border-[#3f4048] hover:text-white"
            >
              <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
              My Projects
            </button>
            <button
              type="button"
              aria-label="Close vault modal"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#26272c] bg-[#1b1c21] text-[#a1a1aa] transition-colors hover:border-[#3f4048] hover:text-white"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div
          role="tablist"
          aria-label="Account and API vault tabs"
          className="flex shrink-0 items-center gap-6 overflow-x-auto border-b border-[#26272c] bg-[#0d0e11] px-6"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'cloud'}
            onClick={() => setTab('cloud')}
            className={`relative flex shrink-0 items-center gap-1.5 py-3 text-xs font-semibold ${
              tab === 'cloud' ? 'text-[#f4f4f5]' : 'text-[#a1a1aa] hover:text-white'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" strokeWidth={1.5} />
            Cloud Account
            {authUser && (
              <span className="text-[10px] font-medium text-emerald-400">· Signed in</span>
            )}
            {tab === 'cloud' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#f4f4f5]" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'keys'}
            onClick={() => setTab('keys')}
            className={`relative flex shrink-0 items-center gap-1.5 py-3 text-xs font-semibold ${
              tab === 'keys' ? 'text-[#f4f4f5]' : 'text-[#a1a1aa] hover:text-white'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" strokeWidth={1.5} />
            My API Keys ({activeProfile.apiKeys.length})
            {tab === 'keys' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#f4f4f5]" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'models'}
            onClick={() => setTab('models')}
            className={`relative flex shrink-0 items-center gap-1.5 py-3 text-xs font-semibold ${
              tab === 'models' ? 'text-[#f4f4f5]' : 'text-[#a1a1aa] hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5" strokeWidth={1.5} />
            Text &amp; Directing Models ({directory.models.length})
            {tab === 'models' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#f4f4f5]" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'video'}
            onClick={() => setTab('video')}
            className={`relative flex shrink-0 items-center gap-1.5 py-3 text-xs font-semibold ${
              tab === 'video' ? 'text-[#f4f4f5]' : 'text-[#a1a1aa] hover:text-white'
            }`}
          >
            <Film className="h-3.5 w-3.5" strokeWidth={1.5} />
            Video Generators
            {tab === 'video' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#f4f4f5]" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'profile'}
            onClick={() => setTab('profile')}
            className={`relative flex shrink-0 items-center gap-1.5 py-3 text-xs font-semibold ${
              tab === 'profile' ? 'text-[#f4f4f5]' : 'text-[#a1a1aa] hover:text-white'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
            Profiles &amp; Backup ({profiles.length})
            {tab === 'profile' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#f4f4f5]" />
            )}
          </button>
        </div>

        {/* Body */}
        <div
          data-lenis-prevent
          className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-6 py-5"
        >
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
          ) : tab === 'models' ? (
            <ModelDirectoryPanel
              directory={directory}
              refreshing={directoryRefreshing}
              onRefresh={() => void handleRefreshDirectory(true)}
              activeTextProvider={
                activeProfile.freeBrowserMode ? 'browser' : activeProfile.activeTextProvider
              }
              activeGeminiModel={settings.geminiTextModel || DEFAULT_GEMINI_TEXT_MODEL}
              activeOpenRouterModel={
                settings.openrouterTextModel || DEFAULT_OPENROUTER_FREE_MODEL
              }
              activeOpenAIModel={settings.openaiTextModel || 'gpt-4o-mini'}
              activeAnthropicModel={
                settings.anthropicTextModel || 'claude-3-5-sonnet-20241022'
              }
              activeGroqModel={settings.groqTextModel || 'llama-3.3-70b-versatile'}
              activeRequestyModel={settings.requestyTextModel || 'openai/gpt-4o-mini'}
              activeNvidiaModel={settings.nvidiaTextModel || 'meta/llama-3.3-70b-instruct'}
              savedProviders={savedProviders}
              onSelectModel={handleSelectDirectoryModel}
              onRequestAddKey={(provider, modelId) => focusAddKeyFor(provider, modelId)}
            />
          ) : tab === 'video' ? (
            <VideoGeneratorsPanel
              activeVideoProvider={
                activeProfile.freeBrowserMode
                  ? 'none'
                  : activeProfile.activeVideoProvider || 'none'
              }
              activeVeoModel={settings.geminiVeoModel || 'veo-2.0-generate-001'}
              activeRunwayModel={settings.runwayVideoModel || 'gen4_turbo'}
              activeFalVideoModel={settings.falVideoModel || 'fal-ai/kling-video/v2/master/text-to-video'}
              activeLumaModel={settings.lumaVideoModel || 'ray-2'}
              liveVeoModels={directory.veoModels ?? ['veo-2.0-generate-001']}
              apiKeys={activeProfile.apiKeys}
              savedKeyFlags={savedVideoKeyFlags}
              onSelectLocalFree={handleSelectLocalFreeVideo}
              onSelectPaidProvider={handleSelectPaidVideoProvider}
              onChangeVideoModel={(entryId, modelId) => {
                if (entryId === 'google-veo') {
                  onSettingsChange({ ...settings, geminiVeoModel: modelId });
                } else if (entryId === 'runway') {
                  onSettingsChange({ ...settings, runwayVideoModel: modelId });
                } else if (entryId === 'luma') {
                  onSettingsChange({ ...settings, lumaVideoModel: modelId });
                } else {
                  onSettingsChange({ ...settings, falVideoModel: modelId });
                }
              }}
              onRequestAddKey={(provider) => focusAddKeyFor(provider)}
            />
          ) : tab === 'keys' ? (
            <>
              {/* Prominent Seamless Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#26272c] bg-[#1b1c21] p-4">
                <div>
                  <p className="text-xs font-bold text-[#f4f4f5]">Studio Mode Switcher</p>
                  <p className="mt-0.5 text-[11px] text-[#a1a1aa]">
                    Switch freely anytime—none of your saved keys or projects are lost.
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-lg border border-[#26272c] bg-[#0d0e11] p-1">
                  <button
                    type="button"
                    aria-pressed={activeProfile.freeBrowserMode}
                    onClick={() => handleToggleMode(true)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                      activeProfile.freeBrowserMode
                        ? 'bg-[#f4f4f5] text-[#0d0e11]'
                        : 'text-[#a1a1aa] hover:text-white'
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
                        ? 'bg-[#f4f4f5] text-[#0d0e11]'
                        : 'text-[#a1a1aa] hover:text-white'
                    }`}
                  >
                    API Key Mode
                  </button>
                </div>
              </div>

              {/* Zero-Key Notice Banner inside API Keys Tab */}
              {!activeProfile.freeBrowserMode && activeProfile.apiKeys.length === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3a3323] bg-[#171510] px-4 py-3 text-xs text-[#e4e4e7]">
                  <div className="min-w-0">
                    <p className="font-semibold text-amber-300">
                      API Key Mode is active with 0 saved keys
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#a1a1aa]">
                      Paste a free Gemini or OpenRouter key below, or switch right back to 100% Free Offline Mode.
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => keyInputRef.current?.focus()}
                      className="rounded-lg border border-[#26272c] bg-[#141519] px-3 py-1.5 text-[11px] font-semibold text-[#e4e4e7] transition-colors hover:border-[#3f4048] hover:text-white"
                    >
                      Add Key Below
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleMode(true)}
                      className="rounded-lg bg-[#f4f4f5] px-3 py-1.5 text-[11px] font-semibold text-[#0d0e11] transition-colors hover:bg-white"
                    >
                      Switch to Free Offline Mode
                    </button>
                  </div>
                </div>
              )}

              {/* 5-Step Free Setup Blueprint */}
              <div className="overflow-hidden rounded-xl border border-[#26272c] bg-[#141519]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26272c] bg-[#1b1c21] px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setFreeGuideOpen((v) => !v)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Clapperboard className="h-4 w-4 shrink-0 text-[#a1a1aa]" strokeWidth={1.5} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#f4f4f5]">
                        Free Setup Guide: Story Videos Step by Step
                      </p>
                      <p className="truncate text-[11px] text-[#a1a1aa]">
                        Every step works for $0 — no paid video APIs or credit card required.
                      </p>
                    </div>
                    {freeGuideOpen ? (
                      <ChevronUp className="ml-auto h-4 w-4 shrink-0 text-[#a1a1aa]" strokeWidth={1.5} />
                    ) : (
                      <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-[#a1a1aa]" strokeWidth={1.5} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyFreeStack}
                    className="shrink-0 rounded-lg bg-[#f4f4f5] px-3 py-1.5 text-[11px] font-semibold text-[#0d0e11] transition-colors hover:bg-white"
                  >
                    Apply Free Stack
                  </button>
                </div>

                {freeGuideOpen && (
                  <div className="divide-y divide-[#26272c] px-4 py-1 text-xs">
                    {/* Step 1: Free Script & Director AI */}
                    <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex gap-2.5">
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                            hasAnyFreeTextKey
                              ? 'border-emerald-500/40 bg-[#0d0e11] text-emerald-400'
                              : 'border-[#26272c] bg-[#1b1c21] text-[#d4d4d8]'
                          }`}
                        >
                          {hasAnyFreeTextKey ? <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} /> : '1'}
                        </span>
                        <div className="space-y-1">
                          <p className="font-semibold text-[#f4f4f5]">
                            Get a Free Script &amp; Director Key
                          </p>
                          <p className="text-[11px] leading-relaxed text-[#a1a1aa]">
                            Grab a free <strong className="text-[#e4e4e7]">Gemini API key</strong> at Google AI Studio or a free <strong className="text-[#e4e4e7]">OpenRouter key</strong> (uses <span className="font-mono text-[#e4e4e7]">z-ai/glm-5.3:free</span> with auto-fallback to <span className="font-mono text-[#e4e4e7]">openrouter/free</span>). Paste it below and click <strong className="text-[#e4e4e7]">Save Key</strong>. Skip this anytime to use Offline Story Blueprints free.
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <a
                              href="https://aistudio.google.com/apikey"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-[#26272c] bg-[#1b1c21] px-2 py-1 text-[10px] font-medium text-[#e4e4e7] transition-colors hover:border-[#3f4048] hover:text-white"
                            >
                              Google AI Studio Key
                              <ExternalLink className="h-2.5 w-2.5" strokeWidth={1.5} />
                            </a>
                            <a
                              href="https://openrouter.ai/keys"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-[#26272c] bg-[#1b1c21] px-2 py-1 text-[10px] font-medium text-[#e4e4e7] transition-colors hover:border-[#3f4048] hover:text-white"
                            >
                              OpenRouter Free Key
                              <ExternalLink className="h-2.5 w-2.5" strokeWidth={1.5} />
                            </a>
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1.5 pl-7 sm:pl-0">
                        <button
                          type="button"
                          onClick={() => focusAddKeyFor('gemini')}
                          className="rounded-md border border-[#26272c] bg-[#1b1c21] px-2.5 py-1 text-[10px] font-semibold text-[#f4f4f5] transition-colors hover:border-[#3f4048]"
                        >
                          Add Gemini
                        </button>
                        <button
                          type="button"
                          onClick={() => focusAddKeyFor('openrouter')}
                          className="rounded-md border border-[#26272c] bg-[#1b1c21] px-2.5 py-1 text-[10px] font-semibold text-[#f4f4f5] transition-colors hover:border-[#3f4048]"
                        >
                          Add OpenRouter
                        </button>
                      </div>
                    </div>

                    {/* Step 2: Free Character & Scene Artwork */}
                    <div className="flex items-start gap-2.5 py-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#26272c] bg-[#1b1c21] text-[#d4d4d8]">
                        <ImageIcon className="h-3 w-3" strokeWidth={1.5} />
                      </span>
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[#f4f4f5]">
                          2. Free Custom Anime Art &amp; Cutout Characters
                        </p>
                        <p className="text-[11px] leading-relaxed text-[#a1a1aa]">
                          Keep <strong className="text-[#e4e4e7]">Active Image AI</strong> on <span className="text-[#e4e4e7]">Pollinations [Free]</span> (no key needed) or <span className="text-[#e4e4e7]">Nano Banana 3 [Free Tier]</span> if you added a Gemini key. In the right Inspector, use the <strong className="text-[#e4e4e7]">Green-Screen (#00FF00) Cutout</strong> slider so your character stands cleanly over every scene background.
                        </p>
                      </div>
                    </div>

                    {/* Step 3: Free Natural Voiceover & Baked Lip-Flap */}
                    <div className="flex items-start gap-2.5 py-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#26272c] bg-[#1b1c21] text-[#d4d4d8]">
                        <Mic className="h-3 w-3" strokeWidth={1.5} />
                      </span>
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[#f4f4f5]">
                          3. Free Voiceover With Auto Lip-Sync &amp; Clean Audio
                        </p>
                        <p className="text-[11px] leading-relaxed text-[#a1a1aa]">
                          Use the Timeline Stage&apos;s <strong className="text-[#e4e4e7]">Voice picker</strong> for ranked Natural/Neural browser voices (with automatic punctuation pauses + Speed/Warmth sliders). To bake spoken audio straight into your downloaded MP4/WebM, record or upload your own free MP3 on each scene — the studio runs 85Hz rumble cut, gentle vocal compression, normalization, and automatic lip-flap bounce on export.
                        </p>
                      </div>
                    </div>

                    {/* Step 4: Free 60fps Motion-Comic Animation */}
                    <div className="flex items-start gap-2.5 py-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#26272c] bg-[#1b1c21] text-[#d4d4d8]">
                        <Film className="h-3 w-3" strokeWidth={1.5} />
                      </span>
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[#f4f4f5]">
                          4. Free 60fps Motion-Comic Engine (Skip Paid Video APIs)
                        </p>
                        <p className="text-[11px] leading-relaxed text-[#a1a1aa]">
                          Leave <strong className="text-[#e4e4e7]">AI Video Engine</strong> on <span className="text-[#e4e4e7]">60fps Motion Comic [Free]</span>. Then open <strong className="text-[#e4e4e7]">Auto-Studio</strong> and click <strong className="text-[#e4e4e7]">Generate Video Now</strong> to auto-wire walk/dash paths, character flips, camera shakes/zooms, speed lines, impact flashes, rain/embers, SFX, auto-ducked BGM, and bold captions.
                        </p>
                      </div>
                    </div>

                    {/* Step 5: Free Export & YouTube Kit */}
                    <div className="flex items-start gap-2.5 py-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#26272c] bg-[#1b1c21] text-[#d4d4d8]">
                        <Download className="h-3 w-3" strokeWidth={1.5} />
                      </span>
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[#f4f4f5]">
                          5. Free Full HD/4K Export &amp; YouTube Thumbnail Kit
                        </p>
                        <p className="text-[11px] leading-relaxed text-[#a1a1aa]">
                          Click <strong className="text-[#e4e4e7]">Export Video</strong> to download 16:9 HD/4K or 9:16 Shorts right from your browser, plus an auto-rendered 1280×720 Thumbnail PNG, Asset Pack ZIP, and timestamped YouTube chapters &amp; tags. You can also back up projects anytime as <span className="font-mono text-[#e4e4e7]">.json</span> in My Projects.
                        </p>
                      </div>
                    </div>

                    {/* Honest note */}
                    <div className="py-2.5 text-[10.5px] leading-relaxed text-[#a1a1aa]">
                      <strong className="text-[#d4d4d8]">Honest limit:</strong> Free browser mode creates crisp <strong className="text-[#e4e4e7]">2D motion-comic storytelling</strong> (not hand-drawn 24fps anime fights) and uses standard voices or your own recordings (it never clones a real YouTuber&apos;s exact voice).
                    </div>
                  </div>
                )}
              </div>

              {/* Active Routing */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1.5">
                  <span className="flex items-center justify-between text-xs font-medium text-[#d4d4d8]">
                    <span>Active Script AI</span>
                    <span className="rounded border border-[#26272c] bg-[#0d0e11] px-1.5 py-0.5 text-[10px] font-medium text-[#a1a1aa]">
                      {activeProfile.freeBrowserMode || activeProfile.activeTextProvider === 'browser'
                        ? 'Free'
                        : activeProfile.activeTextProvider === 'gemini' ||
                          activeProfile.activeTextProvider === 'openrouter' ||
                          activeProfile.activeTextProvider === 'groq' ||
                          activeProfile.activeTextProvider === 'requesty' ||
                          activeProfile.activeTextProvider === 'nvidia'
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
                    className="h-9 rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 text-xs text-[#f4f4f5]"
                  >
                    <option value="browser">Story Blueprints [Free]</option>
                    <option value="gemini">
                      {`Google Gemini · ${settings.geminiTextModel || DEFAULT_GEMINI_TEXT_MODEL}`}
                    </option>
                    <option value="openrouter">
                      {`OpenRouter · ${
                        !settings.openrouterTextModel ||
                        settings.openrouterTextModel.includes('llama-3.3') ||
                        settings.openrouterTextModel.includes('deepseek-r1')
                          ? DEFAULT_OPENROUTER_FREE_MODEL
                          : settings.openrouterTextModel
                      }`}
                    </option>
                    <option value="groq">
                      {`Groq · ${settings.groqTextModel || 'llama-3.3-70b-versatile'} [Free Tier]`}
                    </option>
                    <option value="requesty">
                      {`Requesty · ${settings.requestyTextModel || 'openai/gpt-4o-mini'} [Free Tier]`}
                    </option>
                    <option value="nvidia">
                      {`NVIDIA NIM · ${settings.nvidiaTextModel || 'meta/llama-3.3-70b-instruct'} [Free Tier]`}
                    </option>
                    <option value="openai">
                      {`OpenAI · ${settings.openaiTextModel || 'gpt-4o-mini'} [Paid]`}
                    </option>
                    <option value="anthropic">
                      {`Claude · ${settings.anthropicTextModel || 'claude-3-5-sonnet-20241022'} [Paid]`}
                    </option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                    <span className="flex items-center justify-between text-xs font-medium text-[#d4d4d8]">
                    <span>Active Image AI</span>
                    <span className="rounded border border-[#26272c] bg-[#0d0e11] px-1.5 py-0.5 text-[10px] font-medium text-[#a1a1aa]">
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
                    className="h-9 rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 text-xs text-[#f4f4f5]"
                  >
                    <option value="browser">Pollinations [Free]</option>
                    <option value="gemini">Nano Banana 3 [Free Tier]</option>
                    <option value="openrouter">OpenRouter Image [Tier]</option>
                    <option value="fal">Fal Flux Ultra [Paid]</option>
                    <option value="openai">OpenAI Image [Paid]</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="flex items-center justify-between text-xs font-medium text-[#d4d4d8]">
                    <span>AI Video Engine</span>
                    <span className="rounded border border-[#26272c] bg-[#0d0e11] px-1.5 py-0.5 text-[10px] font-medium text-[#a1a1aa]">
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
                    className="h-9 rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 text-xs text-[#f4f4f5]"
                  >
                    <option value="none">60fps Motion Comic [Free]</option>
                    <option value="fal">Fal Kling v2 [Paid]</option>
                    <option value="gemini-veo">Google Veo 2 [Paid]</option>
                    <option value="runway">Runway Gen-4 [Paid]</option>
                    <option value="luma">Luma Ray-2 [Paid]</option>
                  </select>
                </label>
              </div>

              {/* Subtle Paid-Model Guardrail + Quick Jump to Live Model Directory */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.12] bg-[#0B0B0D] px-3.5 py-2.5 text-[11px] text-[#86868B]">
                <span className="flex items-center gap-2">
                  <Info className="h-3.5 w-3.5 shrink-0 text-[#0071E3]" strokeWidth={1.5} />
                  <span>
                    {activeTextIsPaid
                      ? 'Paid model: uses your API billing credits.'
                      : 'Gemini accepts both AQ. and AIza keys. Browse live free & paid pricing in the Model Directory.'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setTab('models')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/[0.14] bg-[#111114] px-3 py-1 text-[11px] font-medium text-[#F5F5F7] transition-colors hover:border-white/[0.28]"
                >
                  <Layers className="h-3 w-3" strokeWidth={1.5} />
                  Browse Model Directory
                </button>
              </div>

              {/* Add New API Key Form */}
              <div
                ref={addKeyFormRef}
                className="space-y-3 rounded-xl border border-[#26272c] bg-[#1b1c21] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-[#f4f4f5]">Add API Key to Vault</h3>
                  {newProvider === 'openrouter' && (
                    <button
                      type="button"
                      onClick={() => void handleFetchOpenRouter()}
                      disabled={orLoading}
                      className="flex items-center gap-1 rounded-md border border-[#26272c] bg-[#141519] px-2.5 py-1 text-[11px] font-medium text-[#e4e4e7] transition-colors hover:border-[#3f4048] hover:text-white"
                    >
                      {orLoading ? (
                        <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
                      ) : (
                        <RefreshCw className="h-3 w-3" strokeWidth={1.5} />
                      )}
                      Auto-Fetch :free Models
                    </button>
                  )}
                </div>

                {pendingModelSelection && pendingModelSelection.provider === newProvider && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#0071E3]/40 bg-[#0071E3]/[0.1] px-3 py-2 text-[11px] text-[#F5F5F7]">
                    <span>
                      Paste your key and click <strong>Save Key</strong> to automatically activate{' '}
                      <span className="font-mono text-[#2997ff]">{pendingModelSelection.modelId}</span>.
                    </span>
                    <button
                      type="button"
                      onClick={() => setPendingModelSelection(null)}
                      className="text-[10px] text-[#86868B] hover:text-[#F5F5F7]"
                    >
                      Clear
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <select
                    aria-label="API provider"
                    value={newProvider}
                    onChange={(e) => {
                      const p = e.target.value as KeyProviderId;
                      setNewProvider(p);
                      setNewTextModel(getInitialModelForProvider(p));
                      setPendingModelSelection(null);
                    }}
                    className="h-9 rounded-lg border border-[#26272c] bg-[#0d0e11] px-2.5 text-xs text-[#f4f4f5] sm:col-span-3"
                  >
                    <option value="gemini">Gemini + Veo 4K [Free Tier]</option>
                    <option value="openrouter">OpenRouter (:free) [Free Tier]</option>
                    <option value="groq">Groq [Free Tier]</option>
                    <option value="requesty">Requesty [Free Tier]</option>
                    <option value="nvidia">NVIDIA NIM (nvapi-) [Free Tier]</option>
                    <option value="fal">Fal.ai Flux/Kling v2 [Paid API]</option>
                    <option value="runway">Runway Gen-4 Video [Paid API]</option>
                    <option value="luma">Luma Dream Ray-2 [Paid API]</option>
                    <option value="openai">OpenAI GPT + TTS [Paid API]</option>
                    <option value="anthropic">Claude Anthropic [Paid API]</option>
                  </select>

                  <input
                    type="text"
                    aria-label="API key label"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Label (e.g. My Free Key)"
                    className="h-9 rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 text-xs text-[#f4f4f5] placeholder-[#71717a] sm:col-span-3"
                  />

                  <input
                    ref={keyInputRef}
                    type="password"
                    aria-label="API key value"
                    value={newKeyValue}
                    onChange={(e) => setNewKeyValue(e.target.value)}
                    placeholder={PROVIDER_META[newProvider].placeholder}
                    className="h-9 rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 font-mono text-xs text-[#f4f4f5] placeholder-[#71717a] sm:col-span-4"
                  />

                  <button
                    type="button"
                    disabled={!newKeyValue.trim()}
                    onClick={handleAddKey}
                    className="flex h-9 items-center justify-center gap-1 rounded-lg bg-[#f4f4f5] px-3 text-xs font-semibold text-[#0d0e11] transition-colors hover:bg-white active:scale-[0.97] disabled:opacity-40 sm:col-span-2"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Save Key
                  </button>
                </div>

                {/* Gemini quick free-tier model selector (including Gemini Helium) */}
                {newProvider === 'gemini' && (
                  <div className="space-y-1.5 rounded-lg border border-white/[0.08] bg-[#0B0B0D] p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10.5px] font-medium text-[#a1a1aa]">
                        Gemini Model (Free AI Studio key works within Google rate limits)
                      </span>
                      <span className="font-mono text-[10px] text-[#2997ff]">
                        {newTextModel || settings.geminiTextModel || DEFAULT_GEMINI_TEXT_MODEL}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ACTIVE_GEMINI_DEFAULTS.map((gm) => {
                        const activeChoice =
                          (newTextModel || settings.geminiTextModel || DEFAULT_GEMINI_TEXT_MODEL) ===
                          gm.id;
                        return (
                          <button
                            key={gm.id}
                            type="button"
                            onClick={() => {
                              setNewTextModel(gm.id);
                              setPendingModelSelection({ provider: 'gemini', modelId: gm.id });
                              if (savedProviders.gemini) {
                                onSettingsChange({ ...settings, geminiTextModel: gm.id });
                              }
                            }}
                            className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] transition-colors ${
                              activeChoice
                                ? 'border-[#0071E3] bg-[#0071E3]/20 text-[#F5F5F7]'
                                : 'border-white/[0.12] bg-[#111114] text-[#86868B] hover:border-white/[0.24] hover:text-[#F5F5F7]'
                            }`}
                          >
                            {gm.id}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Optional OpenRouter searchable picker + custom model ID */}
                {newProvider === 'openrouter' && (
                  <div className="space-y-2">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setOrDropdownOpen((v) => !v)}
                        className="flex h-8 w-full items-center justify-between rounded-md border border-[#26272c] bg-[#0d0e11] px-2.5 font-mono text-[11px] text-[#e4e4e7] transition-colors hover:border-[#3f4048]"
                      >
                        <span className="truncate">Default model: {newTextModel}</span>
                        <ChevronDown className="h-3.5 w-3.5 text-[#a1a1aa]" strokeWidth={1.5} />
                      </button>
                      {orDropdownOpen && (
                        <div className="absolute left-0 right-0 top-9 z-40 rounded-lg border border-[#26272c] bg-[#141519] p-2 shadow-2xl">
                          <div className="mb-1.5 flex items-center gap-1.5 rounded border border-[#26272c] bg-[#0d0e11] px-2">
                            <Search className="h-3 w-3 text-[#a1a1aa]" strokeWidth={1.5} />
                            <input
                              type="text"
                              value={orSearch}
                              onChange={(e) => setOrSearch(e.target.value)}
                              placeholder="Search OpenRouter models..."
                              className="h-7 w-full bg-transparent text-[11px] text-white focus:outline-none"
                            />
                          </div>
                          <div className="mb-1.5 flex gap-1 rounded bg-[#0d0e11] p-0.5">
                            {(['free', 'image', 'all'] as const).map((f) => (
                              <button
                                key={f}
                                type="button"
                                aria-pressed={orFilter === f}
                                onClick={() => setOrFilter(f)}
                                className={`flex-1 rounded py-0.5 text-[10px] font-medium transition-colors ${
                                  orFilter === f
                                    ? 'bg-[#26272c] text-[#f4f4f5]'
                                    : 'text-[#a1a1aa] hover:text-white'
                                }`}
                              >
                                {f === 'free' ? 'Free only' : f === 'image' ? 'Image' : 'All'}
                              </button>
                            ))}
                          </div>
                          <div
                            data-lenis-prevent
                            className="max-h-36 space-y-0.5 overflow-y-auto overscroll-contain"
                          >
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
                                className="flex w-full items-center justify-between rounded px-2 py-1 text-left font-mono text-[10px] text-[#e4e4e7] hover:bg-[#1b1c21]"
                              >
                                <span className="truncate">{m.id}</span>
                                {m.isFree && (
                                  <span className="rounded border border-[#26272c] bg-[#0d0e11] px-1.5 py-0.5 text-[9px] font-semibold text-emerald-400">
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
                      <label className="text-[10px] font-medium text-[#a1a1aa]">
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
                        placeholder={`e.g. ${DEFAULT_OPENROUTER_FREE_MODEL} or z-ai/glm-5.3:free`}
                        className="h-8 rounded-md border border-[#26272c] bg-[#0d0e11] px-2.5 font-mono text-[11px] text-[#f4f4f5] placeholder-[#71717a] focus:border-[#52525b] focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Saved Key Cards */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-[#d4d4d8]">
                  Saved API Keys ({activeProfile.apiKeys.length})
                </h3>

                {activeProfile.apiKeys.length === 0 ? (
                  <div className="space-y-3 rounded-xl border border-dashed border-white/[0.14] bg-[#0B0B0D] px-4 py-8 text-center">
                    <p className="text-xs font-medium text-[#F5F5F7]">No API keys added yet</p>
                    <p className="text-[11px] text-[#86868B]">
                      Stay in 100% Free Offline Mode above, or add a free Gemini / OpenRouter key to unlock AI generation.
                    </p>
                    <div className="flex flex-col items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled
                        className="inline-flex h-8 cursor-not-allowed items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#111114] px-3.5 text-[11px] font-medium text-[#86868B] opacity-60"
                      >
                        <Check className="h-3 w-3" strokeWidth={1.5} />
                        Test Key &amp; Model
                      </button>
                      <span className="text-[10px] text-[#86868B]">
                        Save a key above to run a live connection check.
                      </span>
                    </div>
                  </div>
                ) : (
                  activeProfile.apiKeys.map((k) => {
                    const revealed = Boolean(revealedIds[k.id]);
                    const isEditing = editingId === k.id;
                    const isDeleting = confirmDeleteId === k.id;
                    const statusBadge =
                      k.status === 'valid'
                        ? { text: 'Active', cls: 'text-emerald-400' }
                        : k.status === 'quota'
                        ? { text: 'Quota Exceeded', cls: 'text-amber-400' }
                        : k.status === 'invalid'
                        ? { text: 'Invalid', cls: 'text-rose-400' }
                        : { text: 'Untested', cls: 'text-[#a1a1aa]' };

                    return (
                      <div
                        key={k.id}
                        className={`space-y-2.5 rounded-xl border p-3.5 ${
                          k.isDefault
                            ? 'border-white/50 bg-[#1b1c21]'
                            : 'border-[#26272c] bg-[#141519]'
                        }`}
                      >
                        {isEditing ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={editLabel}
                              onChange={(e) => setEditLabel(e.target.value)}
                              className="h-8 flex-1 rounded-md border border-[#26272c] bg-[#0d0e11] px-2.5 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={editKeyValue}
                              onChange={(e) => setEditKeyValue(e.target.value)}
                              className="h-8 flex-[1.4] rounded-md border border-[#26272c] bg-[#0d0e11] px-2.5 font-mono text-xs text-white"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEditKey(k.id)}
                              className="h-8 rounded-md bg-[#f4f4f5] px-3 text-xs font-semibold text-[#0d0e11] hover:bg-white"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="h-8 rounded-md border border-[#26272c] px-2.5 text-xs text-[#a1a1aa] hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-[#f4f4f5]">{k.label}</span>
                                <span className="text-[11px] text-[#a1a1aa]">
                                  {PROVIDER_META[k.provider].name}
                                </span>
                                {k.isDefault && (
                                  <span className="text-[11px] font-semibold text-[#e4e4e7]">
                                    · Default
                                  </span>
                                )}
                                <span className={`text-[11px] font-semibold ${statusBadge.cls}`}>
                                  · {statusBadge.text}
                                </span>
                              </div>
                              <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-[#a1a1aa]">
                                <span>{revealed ? k.key : maskApiKey(k.key)}</span>
                                <button
                                  type="button"
                                  aria-label={revealed ? 'Hide key' : 'Reveal key'}
                                  onClick={() =>
                                    setRevealedIds((prev) => ({ ...prev, [k.id]: !prev[k.id] }))
                                  }
                                  className="text-[#a1a1aa] hover:text-white"
                                >
                                  {revealed ? (
                                    <EyeOff className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  ) : (
                                    <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  )}
                                </button>
                              </div>
                              {k.statusMessage && (
                                <p className="mt-0.5 text-[10px] text-[#a1a1aa]">{k.statusMessage}</p>
                              )}
                              {(k.status === 'invalid' || k.status === 'quota') && (() => {
                                const friendly = describeApiError(
                                  k.statusMessage || '',
                                  k.provider,
                                  k.provider === 'gemini'
                                    ? settings.geminiTextModel || DEFAULT_GEMINI_TEXT_MODEL
                                    : k.provider === 'openrouter'
                                    ? settings.openrouterTextModel || DEFAULT_OPENROUTER_FREE_MODEL
                                    : k.textModel
                                );
                                return (
                                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0B0B0D] px-3 py-2">
                                    {friendly.isPaidOrBilling && (
                                      <p className="w-full text-[10px] font-semibold uppercase tracking-wide text-amber-400">
                                        Paid / No Access
                                      </p>
                                    )}
                                    <p className="w-full text-[11px] leading-snug text-[#F5F5F7]">
                                      {friendly.reason}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSwitchToFreeFallback(
                                          friendly.freeFallbackProvider,
                                          friendly.freeFallbackModel
                                        )
                                      }
                                      className="inline-flex h-7 items-center rounded-full bg-[#0071E3] px-3 text-[11px] font-medium text-white hover:bg-[#0077ED]"
                                    >
                                      {friendly.freeButtonLabel}
                                    </button>
                                    <a
                                      href={friendly.dashboardUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.14] bg-[#111114] px-3 text-[11px] font-medium text-[#F5F5F7] hover:border-white/[0.28]"
                                    >
                                      {friendly.dashboardLabel}
                                      <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                                    </a>
                                  </div>
                                );
                              })()}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={testingId === k.id}
                                onClick={() => void handleTestKey(k)}
                                className="flex h-8 items-center gap-1 rounded-md border border-[#26272c] bg-[#0d0e11] px-2.5 text-[11px] font-medium text-[#e4e4e7] transition-colors hover:border-[#3f4048] hover:text-white"
                              >
                                {testingId === k.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
                                ) : (
                                  <Check className="h-3 w-3 text-emerald-400" strokeWidth={1.5} />
                                )}
                                Test Key &amp; Model
                              </button>

                              {!k.isDefault && (
                                <button
                                  type="button"
                                  onClick={() => handleSetDefault(k)}
                                  className="flex h-8 items-center gap-1 rounded-md border border-[#26272c] bg-[#0d0e11] px-2.5 text-[11px] font-medium text-[#d4d4d8] transition-colors hover:border-[#3f4048] hover:text-white"
                                >
                                  <Star className="h-3 w-3" strokeWidth={1.5} />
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
                                className="flex h-8 w-8 items-center justify-center rounded-md border border-[#26272c] bg-[#0d0e11] text-[#a1a1aa] transition-colors hover:border-[#3f4048] hover:text-white"
                              >
                                <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                              </button>

                              {isDeleting ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteKey(k.id)}
                                  className="h-8 rounded-md bg-rose-600 px-2.5 text-[11px] font-semibold text-white hover:bg-rose-500"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(k.id)}
                                  aria-label="Delete key"
                                  className="flex h-8 w-8 items-center justify-center rounded-md border border-[#26272c] bg-[#0d0e11] text-[#a1a1aa] transition-colors hover:border-rose-500/50 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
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
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#26272c] bg-[#1b1c21] p-4">
                <div>
                  <h3 className="text-xs font-bold text-[#f4f4f5]">
                    Move Your Account Anywhere (.json Backup)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[#a1a1aa]">
                    Download all profiles, saved API keys, and animation projects to restore on any other computer.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExportBackup()}
                    className="flex h-9 items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-3.5 text-xs font-semibold text-[#0d0e11] transition-colors hover:bg-white"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Export Backup
                  </button>
                  <button
                    type="button"
                    onClick={() => backupInputRef.current?.click()}
                    className="flex h-9 items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#141519] px-3.5 text-xs font-medium text-[#e4e4e7] transition-colors hover:border-[#3f4048] hover:text-white"
                  >
                    <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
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
                <p className="rounded-lg border border-[#26272c] bg-[#1b1c21] px-3.5 py-2 text-xs font-medium text-[#e4e4e7]">
                  {backupNotice}
                </p>
              )}

              {/* PIN Unlock Dialog */}
              {unlockTarget && (
                <div className="space-y-2.5 rounded-xl border border-white/40 bg-[#1b1c21] p-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#f4f4f5]">
                    <Lock className="h-4 w-4" strokeWidth={1.5} />
                    Enter PIN for {unlockTarget.username}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      value={unlockPin}
                      onChange={(e) => setUnlockPin(e.target.value)}
                      placeholder="4-digit PIN"
                      className="h-9 w-40 rounded-md border border-[#26272c] bg-[#0d0e11] px-3 font-mono text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handleUnlockSubmit()}
                      className="h-9 rounded-md bg-[#f4f4f5] px-4 text-xs font-semibold text-[#0d0e11] hover:bg-white"
                    >
                      Unlock
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnlockTarget(null)}
                      className="h-9 rounded-md border border-[#26272c] px-3 text-xs text-[#a1a1aa] hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                  {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
                </div>
              )}

              {/* Profile Switcher Grid */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#d4d4d8]">Local Creator Profiles</h3>
                  <button
                    type="button"
                    onClick={() => setCreatingProfile((v) => !v)}
                    className="flex items-center gap-1 rounded-md border border-[#26272c] bg-[#1b1c21] px-2.5 py-1.5 text-xs font-medium text-[#e4e4e7] transition-colors hover:border-[#3f4048] hover:text-white"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                    New Profile
                  </button>
                </div>

                {creatingProfile && (
                  <div className="space-y-3 rounded-xl border border-[#26272c] bg-[#1b1c21] p-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-[#a1a1aa]">Display Name</span>
                        <input
                          type="text"
                          value={newUsername}
                          onChange={(e) => setNewUsername(e.target.value)}
                          placeholder="e.g. Alex Studio"
                          className="h-9 rounded-md border border-[#26272c] bg-[#0d0e11] px-3 text-xs text-white"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-[#a1a1aa]">Optional PIN Lock</span>
                        <input
                          type="password"
                          value={newPin}
                          onChange={(e) => setNewPin(e.target.value)}
                          placeholder="Leave empty for no PIN"
                          className="h-9 rounded-md border border-[#26272c] bg-[#0d0e11] px-3 font-mono text-xs text-white"
                        />
                      </label>
                    </div>
                    <div className="space-y-1.5">
                      <span className="text-[11px] text-[#a1a1aa]">Choose 2D Avatar</span>
                      <div className="flex flex-wrap gap-2">
                        {PROFILE_AVATAR_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setNewAvatarId(opt.id)}
                            className={`rounded-full p-0.5 transition-transform ${
                              newAvatarId === opt.id
                                ? 'scale-105 ring-2 ring-white/70'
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
                        className="rounded-md border border-[#26272c] px-3 py-1.5 text-xs text-[#a1a1aa] hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={!newUsername.trim()}
                        onClick={() => void handleCreateProfileSubmit()}
                        className="rounded-md bg-[#f4f4f5] px-4 py-1.5 text-xs font-semibold text-[#0d0e11] hover:bg-white disabled:opacity-40"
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
                            ? 'border-white/50 bg-[#1b1c21]'
                            : 'border-[#26272c] bg-[#141519]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleAttemptSwitch(p)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <ProfileAvatarIcon avatarId={p.avatarId} size={36} />
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate text-xs font-bold text-[#f4f4f5]">
                              {p.username}
                              {p.pinHash && <Lock className="h-3 w-3 text-[#a1a1aa]" strokeWidth={1.5} />}
                            </p>
                            <p className="text-[11px] text-[#a1a1aa]">
                              {p.apiKeys.length} keys ·{' '}
                              {p.freeBrowserMode ? 'Offline Mode' : 'API Key Mode'}
                            </p>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {isActive && (
                            <span className="text-[10px] font-semibold text-[#e4e4e7]">Active</span>
                          )}
                          {profiles.length > 1 && !isActive && (
                            confirmDeleteProfileId === p.id ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteProfile(p.id);
                                  setConfirmDeleteProfileId(null);
                                }}
                                className="rounded bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-500"
                              >
                                Delete
                              </button>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Delete ${p.username}`}
                                onClick={() => setConfirmDeleteProfileId(p.id)}
                                className="flex h-7 w-7 items-center justify-center rounded border border-[#26272c] text-[#a1a1aa] hover:border-rose-500/50 hover:text-rose-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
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

        {/* Pinned Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#26272c] bg-[#141519] px-6 py-3">
          <span className="text-[11px] text-[#a1a1aa]">
            API keys stay stored locally in your browser.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'keys' && (
              <>
                <button
                  type="button"
                  disabled={!newKeyValue.trim()}
                  onClick={handleAddKey}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#1b1c21] px-3 text-xs font-medium text-[#e4e4e7] transition-colors hover:border-[#3f4048] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Save Key
                </button>
                <button
                  type="button"
                  disabled={activeProfile.apiKeys.length === 0 || Boolean(testingId)}
                  onClick={() => {
                    const targetKey =
                      activeProfile.apiKeys.find((k) => k.isDefault) ?? activeProfile.apiKeys[0];
                    if (targetKey) void handleTestKey(targetKey);
                  }}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#1b1c21] px-3 text-xs font-medium text-[#e4e4e7] transition-colors hover:border-[#3f4048] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {testingId ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                  )}
                  Test Key &amp; Model
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-8 rounded-lg bg-[#f4f4f5] px-4 text-xs font-semibold text-[#0d0e11] transition-colors hover:bg-white"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
