import { useRef } from 'react';
import { Clapperboard, RotateCcw, X } from 'lucide-react';
import { SUBTITLE_STYLES } from '../lib/constants';
import { SubtitleStyleId } from '../types/studio';
import { useModalAccessibility } from '../hooks/useModalAccessibility';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  showTutorialOnStartup: boolean;
  onToggleTutorialOnStartup: (next: boolean) => void;
  subtitleStyle: SubtitleStyleId;
  onSubtitleStyleChange: (style: SubtitleStyleId) => void;
  onLaunchTutorial: () => void;
  onReplayIntro?: () => void;
  onOpenApiKeys: () => void;
  onResetProject: () => void;
}

export function SettingsModal({
  isOpen,
  onClose,
  showTutorialOnStartup,
  onToggleTutorialOnStartup,
  subtitleStyle,
  onSubtitleStyleChange,
  onLaunchTutorial,
  onReplayIntro,
  onOpenApiKeys,
  onResetProject,
}: SettingsModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  useModalAccessibility(isOpen, onClose, modalRef);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        tabIndex={-1}
        className="w-full max-w-md overflow-hidden rounded-xl border border-[#26272c] bg-[#141519] shadow-2xl focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#26272c] px-5 py-4">
          <h2 id="settings-modal-title" className="font-display text-base font-bold text-[#f4f4f5]">
            Studio Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#26272c] bg-[#1b1c21] text-[#a1a1aa] hover:text-white"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Prominent Replay Tutorial Action */}
          <div className="space-y-2.5 rounded-xl border border-[#2e2f36] bg-[#1b1c21] p-4">
            <p className="text-xs font-semibold text-[#f4f4f5]">Need a refresher?</p>
            <p className="text-xs leading-relaxed text-[#a1a1aa]">
              Replay the 5-step walkthrough covering free API keys, Auto-Studio, poses, lip-sync, and video export.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLaunchTutorial();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#f4f4f5] px-4 py-2.5 text-xs font-semibold text-[#0d0e11] hover:bg-white"
              >
                <Clapperboard className="h-4 w-4" strokeWidth={1.5} />
                View Quick-Start Walkthrough
              </button>
              {onReplayIntro && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReplayIntro();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#2e2f36] bg-[#141519] px-4 py-2 text-xs font-semibold text-[#e4e4e7] hover:border-[#3f4048] hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#a1a1aa]" strokeWidth={1.5} />
                  Replay Intro
                </button>
              )}
            </div>
          </div>

          {/* Startup Toggle */}
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#26272c] bg-[#1b1c21] px-3.5 py-3">
            <div>
              <p className="text-xs font-semibold text-[#f4f4f5]">Auto-launch tutorial on startup</p>
              <p className="text-[11px] text-[#a1a1aa]">Show the Quick-Start guide when opening InkFrame Studio.</p>
            </div>
            <input
              type="checkbox"
              checked={showTutorialOnStartup}
              onChange={(e) => onToggleTutorialOnStartup(e.target.checked)}
              className="h-4 w-4 accent-[#f4f4f5]"
            />
          </label>

          {/* Default Subtitle Style */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-[#d4d4d8]">Default Subtitle Style</span>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0d0e11] p-1">
              {SUBTITLE_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  aria-pressed={subtitleStyle === st.id}
                  onClick={() => onSubtitleStyleChange(st.id)}
                  className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                    subtitleStyle === st.id
                      ? 'bg-[#26272c] text-white'
                      : 'text-[#a1a1aa] hover:text-white'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Links */}
          <div className="flex items-center justify-between gap-2 border-t border-[#26272c] pt-4">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenApiKeys();
              }}
              className="rounded-lg border border-[#26272c] bg-[#1b1c21] px-3.5 py-2 text-xs font-medium text-[#e4e4e7] hover:border-[#3f4048]"
            >
              Manage API Keys
            </button>

            <button
              type="button"
              onClick={() => {
                onResetProject();
                onClose();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#1b1c21] px-3.5 py-2 text-xs font-medium text-[#a1a1aa] hover:border-rose-500/40 hover:text-rose-300"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
              Reset Project
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
