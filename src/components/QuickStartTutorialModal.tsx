import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clapperboard,
  Download,
  Film,
  KeyRound,
  MousePointer2,
  Play,
  X,
} from 'lucide-react';
import { useModalAccessibility } from '../hooks/useModalAccessibility';

interface QuickStartTutorialModalProps {
  isOpen: boolean;
  freeBrowserMode: boolean;
  onSwitchCreatorMode: (freeOffline: boolean) => void;
  onClose: (dontShowAgain: boolean) => void;
  onJumpToMode: (mode: 'beginner' | 'character' | 'timeline') => void;
  onOpenKeys: () => void;
}

interface StepMeta {
  number: number;
  title: string;
  subtitle: string;
  description: string;
}

const STEPS: StepMeta[] = [
  {
    number: 1,
    title: 'Offline Mode vs. API Key Mode',
    subtitle: 'Step 1 of 5 · Pick what fits you',
    description:
      'Offline Mode runs right inside your browser with no keys needed—using the built-in 2D character builder, starter backgrounds, story templates, and your device voice. API Key Mode connects your own free or paid key (Gemini, OpenRouter, OpenAI, or Claude) to unlock custom AI scripts and downloadable MP3 voiceovers.',
  },
  {
    number: 2,
    title: 'Use 3-Step Auto-Studio',
    subtitle: 'Step 2 of 5 · No animation skills required',
    description:
      'Pick your animation style and type any story idea, choose a free device voice or record/upload audio, then press Generate Video Now. InkFrame writes the script, animates characters, pairs rooms, and builds your timeline automatically.',
  },
  {
    number: 3,
    title: 'Customize Your 2D Character & Poses',
    subtitle: 'Step 3 of 5 · Flat ink, crisp acting',
    description:
      'Swap between Talking, Shocked, Angry, and Pointing poses in one click. Every character uses thick black ink outlines and solid flat fills so your cartoon looks clean and expressive.',
  },
  {
    number: 4,
    title: 'Preview Lip-Sync, Subtitles & Camera Motion',
    subtitle: 'Step 4 of 5 · Multi-track timeline',
    description:
      'Hit Play on the timeline to watch mouth-flap talking animation sync with your voiceover, automatic camera angle cuts, and auto-generated YouTube subtitles at the bottom of the frame.',
  },
  {
    number: 5,
    title: 'Export & Download Your Video',
    subtitle: 'Step 5 of 5 · Ready for YouTube',
    description:
      'Click Export Video in the top bar to render your animated MP4 or WebM right inside your browser, along with a YouTube Thumbnail PNG and .srt captions file.',
  },
];

function AnimatedStepPreview({
  stepIndex,
  freeBrowserMode,
  onSwitchCreatorMode,
}: {
  stepIndex: number;
  freeBrowserMode: boolean;
  onSwitchCreatorMode: (freeOffline: boolean) => void;
}) {
  const [poseIdx, setPoseIdx] = useState(0);
  const [mouthOpen, setMouthOpen] = useState(false);
  const [typedLen, setTypedLen] = useState(6);
  const [buildPhase, setBuildPhase] = useState(0);

  useEffect(() => {
    const poseTimer = setInterval(() => setPoseIdx((v) => (v + 1) % 3), 1400);
    const mouthTimer = setInterval(() => setMouthOpen((v) => !v), 230);
    const typeTimer = setInterval(() => {
      setTypedLen((v) => (v >= 34 ? 4 : v + 2));
    }, 170);
    const buildTimer = setInterval(() => {
      setBuildPhase((v) => (v + 1) % 5);
    }, 900);
    return () => {
      clearInterval(poseTimer);
      clearInterval(mouthTimer);
      clearInterval(typeTimer);
      clearInterval(buildTimer);
    };
  }, []);

  if (stepIndex === 0) {
    return (
      <div className="flex w-full flex-col gap-3 overflow-hidden rounded-xl border border-[#26272c] bg-[#0d0e11] p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[#a1a1aa]">Active Studio Mode:</span>
          <div
            role="group"
            aria-label="Walkthrough creator mode selector"
            className="flex items-center gap-1 rounded-lg border border-[#26272c] bg-[#141519] p-0.5"
          >
            <button
              type="button"
              aria-pressed={freeBrowserMode}
              onClick={() => onSwitchCreatorMode(true)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                freeBrowserMode
                  ? 'bg-[#f4f4f5] text-[#0d0e11]'
                  : 'text-[#a1a1aa] hover:text-white'
              }`}
            >
              Offline Mode
            </button>
            <button
              type="button"
              aria-pressed={!freeBrowserMode}
              onClick={() => onSwitchCreatorMode(false)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                !freeBrowserMode
                  ? 'bg-[#f4f4f5] text-[#0d0e11]'
                  : 'text-[#a1a1aa] hover:text-white'
              }`}
            >
              API Key Mode
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            aria-pressed={freeBrowserMode}
            onClick={() => onSwitchCreatorMode(true)}
            className={`relative flex flex-col justify-between rounded-lg border p-3 text-left transition-colors ${
              freeBrowserMode
                ? 'border-white/50 bg-[#1b1c21]'
                : 'border-[#26272c] bg-[#141519] opacity-80 hover:border-[#3f4048] hover:opacity-100'
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className={`text-xs font-bold ${freeBrowserMode ? 'text-white' : 'text-[#d4d4d8]'}`}>
                  Offline Mode
                </p>
                {freeBrowserMode ? (
                  <span
                    aria-label="Offline Mode selected"
                    className="flex h-4 w-4 items-center justify-center rounded bg-[#f4f4f5] text-[#0d0e11]"
                  >
                    <Check className="h-3 w-3 stroke-[2.5]" />
                  </span>
                ) : (
                  <span className="text-[10px] font-medium text-[#71717a]">Free</span>
                )}
              </div>
              <p className="text-[11px] font-medium text-[#f4f4f5]">No keys · Start right away</p>
              <ul className="space-y-0.5 text-[11px] text-[#d4d4d8]">
                <li>• Built-in 2D avatar &amp; puppet maker</li>
                <li>• Clean vector rooms &amp; starter art</li>
                <li>• Ready-made story blueprints</li>
                <li>• Device voice, mic record, or MP3</li>
              </ul>
            </div>
            <p className={`mt-2 text-[10px] font-medium ${freeBrowserMode ? 'text-[#d4d4d8]' : 'text-[#71717a]'}`}>
              Best for trying it fast &amp; free
            </p>
          </button>

          <button
            type="button"
            aria-pressed={!freeBrowserMode}
            onClick={() => onSwitchCreatorMode(false)}
            className={`relative flex flex-col justify-between rounded-lg border p-3 text-left transition-colors ${
              !freeBrowserMode
                ? 'border-white/50 bg-[#1b1c21]'
                : 'border-[#26272c] bg-[#141519] opacity-80 hover:border-[#3f4048] hover:opacity-100'
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className={`flex items-center gap-1.5 text-xs font-bold ${!freeBrowserMode ? 'text-white' : 'text-[#d4d4d8]'}`}>
                  <KeyRound className={`h-3.5 w-3.5 ${!freeBrowserMode ? 'text-white' : 'text-[#a1a1aa]'}`} strokeWidth={1.5} />
                  API Key Mode
                </p>
                {!freeBrowserMode ? (
                  <span
                    aria-label="API Key Mode selected"
                    className="flex h-4 w-4 items-center justify-center rounded bg-[#f4f4f5] text-[#0d0e11]"
                  >
                    <Check className="h-3 w-3 stroke-[2.5]" />
                  </span>
                ) : (
                  <span className="font-mono text-[10px] text-[#71717a]">Free Tier / Paid</span>
                )}
              </div>
              <p className="text-[11px] font-medium text-[#e4e4e7]">
                1-click Test Key &amp; Model in Vault
              </p>
              <ul className="space-y-0.5 text-[11px] text-[#a1a1aa]">
                <li>• Custom Gemini &amp; OpenRouter :free scripts</li>
                <li>• Deduplicated animated rooms &amp; props</li>
                <li>• 7 automatic camera framing cuts</li>
                <li>• Optional OpenAI MP3 voiceover</li>
              </ul>
            </div>
            <p className={`mt-2 text-[10px] ${!freeBrowserMode ? 'text-[#d4d4d8]' : 'text-[#71717a]'}`}>
              Keys stay private in this browser
            </p>
          </button>
        </div>
      </div>
    );
  }

  if (stepIndex === 1) {
    const demoTitle = 'What If You Stopped Time at School?';
    const shown = demoTitle.slice(0, typedLen);
    const items = ['Script & chapters', 'Flat-2D poses & acting', 'Voiceover tracks', 'Timeline & subtitles'];
    return (
      <div className="relative flex h-[220px] w-full flex-col justify-between overflow-hidden rounded-xl border border-[#282d3a] bg-[#0b0d12] p-4 sm:p-5">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between rounded-lg border border-[#2d3240] bg-[#13161f] px-3 py-2">
            <span className="truncate text-xs font-medium text-[#f1f3f5]">
              {shown}
              <span className="ml-0.5 inline-block h-3.5 w-[2px] bg-slate-200 align-middle" />
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded border border-[#2d3240] bg-[#141720] px-2 py-1 text-[10px] text-[#b5bcc9]">
              5 min
            </span>
            <span className="rounded border border-slate-500/40 bg-[#1a1f2b] px-2 py-1 text-[10px] font-medium text-slate-200">
              Vector Storytime
            </span>
            <div className="ml-auto flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-950">
              <Play className="h-3 w-3 fill-current" />
              Generate Video Now
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {items.map((label, i) => {
            const done = buildPhase > i;
            return (
              <div
                key={label}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] transition-colors ${
                  done
                    ? 'border-[#3f4048] bg-[#1b1c21] text-[#f4f4f5]'
                    : 'border-[#26272c] bg-[#141519] text-[#a1a1aa]'
                }`}
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full ${
                    done ? 'bg-[#f4f4f5] text-[#0d0e11]' : 'bg-[#26272c]'
                  }`}
                >
                  {done && <Check className="h-2.5 w-2.5 stroke-[2.5]" />}
                </span>
                <span className="truncate font-medium">{label}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (stepIndex === 2) {
    const poses = ['Shocked', 'Angry', 'Talking'] as const;
    const currentPose = poses[poseIdx];
    return (
      <div className="flex h-[220px] w-full items-center justify-between gap-4 overflow-hidden rounded-xl border border-[#282d3a] bg-[#0b0d12] px-5 py-4">
        <div className="checkerboard-bg-sm relative flex h-[172px] w-[172px] shrink-0 items-end justify-center overflow-hidden rounded-xl border border-[#2c313f]">
          <svg viewBox="0 0 200 200" className="h-[164px] w-[164px]">
            <circle cx="100" cy="78" r="42" fill="#1f2430" stroke="#0d0e12" strokeWidth="5" />
            <path
              d="M42 204 L48 152 Q52 132 78 128 L122 128 Q148 132 152 152 L158 204 Z"
              fill="#364152"
              stroke="#0d0e12"
              strokeWidth="5"
              strokeLinejoin="round"
            />
            <path d="M100 132 L100 204" stroke="#f59e0b" strokeWidth="4" />
            <path
              d="M72 126 Q100 138 128 126 L132 146 Q100 156 68 146 Z"
              fill="#b91c1c"
              stroke="#0d0e12"
              strokeWidth="4.5"
              strokeLinejoin="round"
            />
            <rect x="86" y="106" width="28" height="24" fill="#f2cbb0" stroke="#0d0e12" strokeWidth="4.5" />
            <path
              d="M62 76 Q62 36 100 36 Q138 36 138 76 L135 100 Q132 120 100 130 Q68 120 65 100 Z"
              fill="#f2cbb0"
              stroke="#0d0e12"
              strokeWidth="5"
            />
            <ellipse
              cx="84"
              cy="84"
              rx="8"
              ry={currentPose === 'Shocked' ? 11 : 8}
              fill="#fff"
              stroke="#0d0e12"
              strokeWidth="3.5"
            />
            <ellipse
              cx="116"
              cy="84"
              rx="8"
              ry={currentPose === 'Shocked' ? 11 : 8}
              fill="#fff"
              stroke="#0d0e12"
              strokeWidth="3.5"
            />
            <circle cx="84" cy="84" r={currentPose === 'Shocked' ? 2.5 : 4} fill="#0d0e12" />
            <circle cx="116" cy="84" r={currentPose === 'Shocked' ? 2.5 : 4} fill="#0d0e12" />
            {currentPose === 'Angry' ? (
              <>
                <line x1="72" y1="67" x2="94" y2="74" stroke="#0d0e12" strokeWidth="4.5" strokeLinecap="round" />
                <line x1="128" y1="67" x2="106" y2="74" stroke="#0d0e12" strokeWidth="4.5" strokeLinecap="round" />
              </>
            ) : currentPose === 'Shocked' ? (
              <>
                <path d="M74 66 Q84 58 94 66" fill="none" stroke="#0d0e12" strokeWidth="4" strokeLinecap="round" />
                <path d="M106 66 Q116 58 126 66" fill="none" stroke="#0d0e12" strokeWidth="4" strokeLinecap="round" />
              </>
            ) : (
              <>
                <path d="M74 70 Q84 65 94 70" fill="none" stroke="#0d0e12" strokeWidth="4" strokeLinecap="round" />
                <path d="M106 70 Q116 65 126 70" fill="none" stroke="#0d0e12" strokeWidth="4" strokeLinecap="round" />
              </>
            )}
            {currentPose === 'Talking' ? (
              <path d="M88 106 L112 106 Q110 120 100 120 Q90 120 88 106 Z" fill="#5c1824" stroke="#0d0e12" strokeWidth="3.5" />
            ) : currentPose === 'Shocked' ? (
              <ellipse cx="100" cy="112" rx="7" ry="9" fill="#5c1824" stroke="#0d0e12" strokeWidth="3.5" />
            ) : (
              <rect x="88" y="106" width="24" height="9" fill="#fff" stroke="#0d0e12" strokeWidth="3.5" />
            )}
            <path
              d="M58 78 Q58 32 100 30 Q142 32 142 78 L128 66 L120 79 L106 62 L94 79 L80 62 L70 76 Z"
              fill="#1f2430"
              stroke="#0d0e12"
              strokeWidth="4.5"
              strokeLinejoin="round"
            />
            {currentPose === 'Shocked' && (
              <path d="M134 48 Q144 62 138 70 Q132 76 127 70 Q122 62 134 48 Z" fill="#38bdf8" stroke="#0d0e12" strokeWidth="3" />
            )}
            {currentPose === 'Angry' && (
              <g stroke="#ef4444" strokeWidth="3.5" strokeLinecap="round">
                <line x1="126" y1="45" x2="132" y2="54" />
                <line x1="138" y1="45" x2="132" y2="54" />
                <line x1="126" y1="59" x2="132" y2="51" />
                <line x1="138" y1="59" x2="132" y2="51" />
              </g>
            )}
            {currentPose === 'Talking' && (
              <path
                d="M42 152 L34 128 Q38 122 44 128 L52 142"
                fill="#f2cbb0"
                stroke="#0d0e12"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>
        </div>

        <div className="flex flex-1 flex-col gap-2">
          <p className="text-[11px] font-medium text-[#8d95a6]">1-Click Expression Swap</p>
          {poses.map((pose, i) => {
            const active = poseIdx === i;
            return (
              <div
                key={pose}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold transition-all ${
                  active
                    ? 'scale-[1.02] border-slate-300 bg-slate-800/70 text-white'
                    : 'border-[#252a36] bg-[#13161f] text-[#94a3b8]'
                }`}
              >
                <span>{pose}</span>
                {active && <span className="font-mono text-[10px] text-[#e4e4e7]">ACTIVE</span>}
              </div>
            );
          })}
          <p className="text-[10px] text-[#6d7688]">Thick black ink · Solid flat colors</p>
        </div>
      </div>
    );
  }

  if (stepIndex === 3) {
    return (
      <div className="flex h-[220px] w-full flex-col justify-between gap-3 overflow-hidden rounded-xl border border-[#26272c] bg-[#0d0e11] p-4">
        <div className="relative h-[126px] w-full overflow-hidden rounded-lg border border-[#2e2f36] bg-[#172038]">
          <div className="tut-stage-zoom relative flex h-full w-full items-end justify-center pb-7">
            <svg viewBox="0 0 400 140" className="absolute inset-0 h-full w-full">
              <circle cx="330" cy="34" r="14" fill="#e2e8f0" />
              <path d="M0 100 L40 100 L40 72 L85 72 L85 100 L140 100 L140 60 L195 60 L195 100 L280 100 L280 78 L340 78 L340 100 L400 100 L400 140 L0 140 Z" fill="#101524" stroke="#080a10" strokeWidth="3" />
            </svg>
            <svg viewBox="0 0 120 120" className="relative z-10 h-[72px] w-[72px]">
              <path d="M22 124 L28 84 Q60 72 92 84 L98 124 Z" fill="#364152" stroke="#0b0c10" strokeWidth="4" />
              <circle cx="60" cy="48" r="24" fill="#f2cbb0" stroke="#0b0c10" strokeWidth="4" />
              <path d="M36 44 Q42 18 60 18 Q78 18 84 44 L72 34 L60 42 L48 34 Z" fill="#1f2430" stroke="#0b0c10" strokeWidth="3.5" />
              <circle cx="51" cy="48" r="3" fill="#0b0c10" />
              <circle cx="69" cy="48" r="3" fill="#0b0c10" />
              {mouthOpen ? (
                <ellipse cx="60" cy="60" rx="6" ry="5" fill="#5c1824" stroke="#0b0c10" strokeWidth="2.5" />
              ) : (
                <line x1="53" y1="60" x2="67" y2="60" stroke="#0b0c10" strokeWidth="3" strokeLinecap="round" />
              )}
            </svg>
          </div>
          <div className="pointer-events-none absolute inset-x-2 bottom-1.5 z-20 text-center">
            <span className="inline-block max-w-full truncate rounded bg-black/80 px-2.5 py-0.5 text-[10px] font-semibold text-white">
              &ldquo;And suddenly, the entire city stopped moving...&rdquo;
            </span>
          </div>
          <span className="absolute left-2 top-2 z-20 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[9px] text-slate-200">
            Slow Zoom In
          </span>
        </div>

        <div className="relative flex flex-col gap-1.5 rounded-lg border border-[#26272c] bg-[#141519] p-2">
          <div className="tut-playhead-move absolute bottom-0 top-0 z-10 w-[2px] bg-slate-200" />
          <div className="flex h-4 items-center gap-1">
            <span className="h-full flex-1 rounded bg-white/15" />
            <span className="h-full flex-1 rounded bg-white/25" />
            <span className="h-full flex-1 rounded bg-white/15" />
          </div>
          <div className="flex h-5 items-center gap-[3px] px-1">
            {Array.from({ length: 32 }).map((_, i) => (
              <span
                key={i}
                className="tut-wave-bar h-full w-1 flex-1 rounded-full bg-slate-300/80"
                style={{ animationDelay: `${(i % 7) * 0.09}s` }}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-[220px] w-full flex-col items-center justify-center gap-4 overflow-hidden rounded-xl border border-[#26272c] bg-[#0d0e11] p-6">
      <div className="relative flex items-center gap-2 rounded-lg bg-[#f4f4f5] px-5 py-2.5 text-xs font-semibold text-[#0d0e11] shadow-lg">
        <Film className="h-4 w-4" strokeWidth={1.5} />
        Export Video (MP4 + .srt)
        <MousePointer2 className="tut-tap absolute -bottom-3 -right-3 h-5 w-5 fill-white text-black drop-shadow" />
      </div>

      <div className="w-full max-w-xs space-y-1.5">
        <div className="flex justify-between font-mono text-[10px] text-[#a1a1aa]">
          <span>Rendering 60fps canvas...</span>
          <span className="text-[#e4e4e7]">HD</span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#1b1c21]">
          <div className="tut-progress-bar h-full rounded-full bg-[#f4f4f5]" />
        </div>
      </div>

      <div className="tut-float flex items-center gap-2.5 rounded-lg border border-[#2e2f36] bg-[#141519] px-4 py-2 text-xs font-semibold text-[#f4f4f5]">
        <Download className="h-4 w-4 text-[#d4d4d8]" strokeWidth={1.5} />
        <span>my-cartoon-story.mp4 / .srt</span>
      </div>
    </div>
  );
}

export function QuickStartTutorialModal({
  isOpen,
  freeBrowserMode,
  onSwitchCreatorMode,
  onClose,
  onJumpToMode,
}: QuickStartTutorialModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalAccessibility(isOpen, () => onClose(dontShowAgain), dialogRef);

  useEffect(() => {
    if (isOpen) setStepIndex(0);
  }, [isOpen]);

  if (!isOpen) return null;

  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;

  const handleFinish = () => {
    onClose(dontShowAgain);
    onJumpToMode('beginner');
  };

  return (
    <div
      className="studio-backdrop-enter fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/80 p-3 sm:p-4"
      onClick={() => onClose(dontShowAgain)}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="walkthrough-modal-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="studio-modal-enter flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#26272c] bg-[#141519] shadow-2xl"
      >
        {/* Top Bar */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#252a36] px-5 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2">
            <Clapperboard className="h-4 w-4 text-slate-300" />
            <span id="walkthrough-modal-title" className="font-display text-sm font-bold text-[#f1f5f9]">
              Quick-Start Studio Walkthrough
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onClose(dontShowAgain)}
              className="text-xs font-medium text-[#94a3b8] hover:text-white"
            >
              Skip Tutorial
            </button>
            <button
              type="button"
              aria-label="Close tutorial"
              onClick={() => onClose(dontShowAgain)}
              className="studio-btn flex h-7 w-7 items-center justify-center rounded-md border border-[#252a36] bg-[#181c25] text-[#94a3b8] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body so 720p viewports never clip Next/Finish */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
          <AnimatedStepPreview
            stepIndex={stepIndex}
            freeBrowserMode={freeBrowserMode}
            onSwitchCreatorMode={onSwitchCreatorMode}
          />

          <div className="space-y-1.5">
            <p className="font-mono text-[11px] font-medium text-slate-400">{step.subtitle}</p>
            <h2 className="font-display text-lg font-bold tracking-tight text-[#f1f5f9] sm:text-xl">
              {step.title}
            </h2>
            <p className="text-xs leading-relaxed text-[#94a3b8] sm:text-sm">{step.description}</p>
          </div>

          <div className="flex items-center justify-center gap-2 pt-0.5">
            {STEPS.map((s, i) => (
              <button
                key={s.number}
                type="button"
                aria-label={`Go to step ${s.number}`}
                onClick={() => setStepIndex(i)}
                className={`h-2 rounded-full transition-all ${
                  i === stepIndex ? 'w-7 bg-slate-200' : 'w-2 bg-[#303646] hover:bg-[#495166]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#252a36] bg-[#0b0d11] px-5 py-3 sm:px-6 sm:py-3.5">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#94a3b8] hover:text-[#e2e8f0]">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="accent-slate-200"
            />
            Don&apos;t show again
          </label>

          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="studio-btn flex items-center gap-1 rounded-lg border border-[#2f3545] bg-[#181c25] px-3 py-2 text-xs font-medium text-[#e2e8f0] hover:border-[#495166]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}

            {!isLast ? (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))}
                className="studio-btn flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-slate-200"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="studio-btn flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-slate-200"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Finish
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
