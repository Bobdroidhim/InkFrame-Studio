import { useRef } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { SUBTITLE_STYLES } from '../lib/constants';
import { SubtitleStyleId } from '../types/studio';
import { useModalAccessibility } from '../hooks/useModalAccessibility';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  subtitleStyle: SubtitleStyleId;
  onSubtitleStyleChange: (style: SubtitleStyleId) => void;
  onReplayIntro: () => void;
  onOpenApiKeys: () => void;
  onResetProject: () => void;
}

export function SettingsModal({
  isOpen,
  onClose,
  subtitleStyle,
  onSubtitleStyleChange,
  onReplayIntro,
  onOpenApiKeys,
  onResetProject,
}: SettingsModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  useModalAccessibility(isOpen, onClose, modalRef);

  if (!isOpen) return null;

  return (
    <div
      data-lenis-prevent
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        tabIndex={-1}
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0B0B0D] shadow-2xl focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.12] px-5 py-4">
          <h2 id="settings-modal-title" className="apple-display text-base font-semibold text-[#F5F5F7]">
            Studio Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.12] bg-[#111114] text-[#86868B] hover:text-[#F5F5F7]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div
          data-lenis-prevent
          className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5"
        >
          {/* Replay Full-Screen Intro */}
          <div className="space-y-2.5 rounded-xl border border-white/[0.12] bg-[#111114] p-4">
            <p className="text-xs font-semibold text-[#F5F5F7]">Need a refresher?</p>
            <p className="text-xs leading-relaxed text-[#86868B]">
              Reopen the full-screen InkFrame Studio overview covering Offline vs. API Key Mode, Character Maker, Auto-Studio, Timeline shortcuts, and local exports.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onReplayIntro();
              }}
              className="studio-btn flex w-full items-center justify-center gap-2 rounded-full bg-[#0071E3] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#0077ED]"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
              Replay Intro
            </button>
          </div>

          {/* Default Subtitle Style */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-[#F5F5F7]">Default Subtitle Style</span>
            <div className="grid grid-cols-3 gap-1 rounded-full border border-white/[0.12] bg-[#000000] p-1">
              {SUBTITLE_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  aria-pressed={subtitleStyle === st.id}
                  onClick={() => onSubtitleStyleChange(st.id)}
                  className={`rounded-full py-1.5 text-xs font-medium transition-colors ${
                    subtitleStyle === st.id
                      ? 'bg-[#F5F5F7] text-[#000000]'
                      : 'text-[#86868B] hover:text-[#F5F5F7]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Pinned Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/[0.12] bg-[#0B0B0D] px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenApiKeys();
            }}
            className="rounded-full border border-white/[0.14] bg-[#111114] px-4 py-2 text-xs font-medium text-[#F5F5F7] hover:border-white/[0.28]"
          >
            Manage API Keys
          </button>

          <button
            type="button"
            onClick={() => {
              onResetProject();
              onClose();
            }}
            className="flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#111114] px-4 py-2 text-xs font-medium text-[#86868B] hover:border-rose-500/40 hover:text-rose-300"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
            Reset Project
          </button>
        </div>
      </div>
    </div>
  );
}
