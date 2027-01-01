import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, Play, Plus, Volume2 } from 'lucide-react';
import {
  drawGeometricVectorPuppet,
  drawVectorPropOverlay,
  generateSafeVectorRoomSvg,
  svgMarkupToDataUrl,
} from '../lib/vectorPuppetEngine';
import {
  ExpressionId,
  VectorCastMember,
  VectorCharacterPose,
} from '../types/studio';

export interface IntroShowcasePreset {
  id: string;
  title: string;
  styleLabel: string;
  prompt: string;
  heroName: string;
  durationLabel: string;
  tagline: string;
  borderColor: string;
  bgTint: string;
  roomId: string;
  roomName: string;
  propId: string;
  callout: string;
  framing: 'wide' | 'two-shot' | 'medium' | 'close-up' | 'over-the-shoulder' | 'low-angle' | 'prop-insert';
  pose: VectorCharacterPose;
  expression: ExpressionId;
  shirtColor: string;
  hairColor: string;
}

interface IntroLandingScreenProps {
  onEnterStudio: () => void;
  onRemixPreset: (preset: IntroShowcasePreset) => void;
}

const CREATOR_STYLES = [
  {
    id: 'anime',
    name: 'Anime Cutout',
    badge: 'Expressive 2D',
    description: 'Clean-lined anime characters with dynamic camera pans, callouts, and lighting.',
    roomId: 'city-street',
    roomName: 'Downtown Street',
    propId: 'briefcase',
    pose: 'pointing' as VectorCharacterPose,
    expression: 'shocked' as ExpressionId,
    shirtColor: '#0284c7',
    hairColor: '#0f172a',
  },
  {
    id: 'vector',
    name: 'Vector Storytime',
    badge: 'Creator Favorite',
    description: 'Jointed cast puppets that blink, gesture, lip-flap, and cut across 7 camera angles.',
    roomId: 'hallway-school',
    roomName: 'Main Hallway',
    propId: 'megaphone',
    pose: 'standing' as VectorCharacterPose,
    expression: 'laughing' as ExpressionId,
    shirtColor: '#f59e0b',
    hairColor: '#1e293b',
  },
  {
    id: 'explainer',
    name: 'Stick-Figure Explainer',
    badge: 'Fast & Crisp',
    description: 'Punchy whiteboard-inspired timing with visual props, callout cards, and clean beats.',
    roomId: 'exam-room',
    roomName: 'Clinic Exam Room',
    propId: 'chalkboard',
    pose: 'pointing' as VectorCharacterPose,
    expression: 'talking' as ExpressionId,
    shirtColor: '#10b981',
    hairColor: '#334155',
  },
  {
    id: 'custom',
    name: 'Custom Art',
    badge: 'Upload PNGs',
    description: 'Drop in your own transparent character art or backgrounds and animate on the timeline.',
    roomId: 'bedroom-hq',
    roomName: 'Creator Desk',
    propId: 'coffee-cup',
    pose: 'sitting' as VectorCharacterPose,
    expression: 'talking' as ExpressionId,
    shirtColor: '#e11d48',
    hairColor: '#1c1917',
  },
];

const SHOWCASE_PRESETS: IntroShowcasePreset[] = [
  {
    id: 'floating-lies',
    title: 'What If Every Lie Floated Over Your Head?',
    styleLabel: 'Vector Storytime',
    prompt: 'What if every lie you told floated in bright block letters over your head in class?',
    heroName: 'Kai',
    durationLabel: '1m · 12 beats',
    tagline: 'School Hallway · Close-Up Panic',
    borderColor: '#E6E8EE',
    bgTint: '#FFFFFF',
    roomId: 'hallway-school',
    roomName: 'Main Hallway',
    propId: 'chalkboard',
    callout: 'CAUGHT IN 4K!',
    framing: 'close-up',
    pose: 'shocked',
    expression: 'shocked',
    shirtColor: '#2563EB',
    hairColor: '#1e293b',
  },
  {
    id: 'oops-principal',
    title: 'I Accidentally Became School Principal',
    styleLabel: 'Anime Cutout',
    prompt: 'What if a clerical glitch made you principal for one chaotic Friday?',
    heroName: 'Mina',
    durationLabel: '3m · 18 beats',
    tagline: 'Principal Desk · Megaphone Chaos',
    borderColor: '#E6E8EE',
    bgTint: '#FFFFFF',
    roomId: 'hallway-school',
    roomName: 'Main Hallway',
    propId: 'megaphone',
    callout: 'NO HOMEWORK!',
    framing: 'over-the-shoulder',
    pose: 'pointing',
    expression: 'laughing',
    shirtColor: '#ec4899',
    hairColor: '#1e293b',
  },
  {
    id: 'no-sleep',
    title: 'What If Sleep Was Illegal for 30 Days?',
    styleLabel: 'Vector Storytime',
    prompt: 'What if everyone who fell asleep vanished until sunrise, so you survived on espresso?',
    heroName: 'Leo',
    durationLabel: '5m · 28 beats',
    tagline: 'Bedroom HQ · Coffee Fuelled',
    borderColor: '#E6E8EE',
    bgTint: '#FFFFFF',
    roomId: 'bedroom-hq',
    roomName: 'Your Bedroom',
    propId: 'coffee-cup',
    callout: 'DAY 19 AWAKE',
    framing: 'medium',
    pose: 'pointing',
    expression: 'shocked',
    shirtColor: '#f59e0b',
    hairColor: '#451a03',
  },
  {
    id: 'ten-k-mistake',
    title: 'The $10,000 Mistake on Day One',
    styleLabel: 'Stick-Figure Explainer',
    prompt: 'What if your first day at a billionaire startup accidentally wired $10,000 to a pigeon shelter?',
    heroName: 'Kai',
    durationLabel: '10m · 54 beats',
    tagline: 'Downtown Street · Emergency Run',
    borderColor: '#E6E8EE',
    bgTint: '#FFFFFF',
    roomId: 'city-street',
    roomName: 'Downtown Street',
    propId: 'money-bag',
    callout: 'UH OH...',
    framing: 'wide',
    pose: 'walking',
    expression: 'angry',
    shirtColor: '#10b981',
    hairColor: '#0f172a',
  },
  {
    id: 'brain-200fps',
    title: 'Doctor Said My Brain Runs at 200 FPS',
    styleLabel: 'Custom Art',
    prompt: 'What if a routine clinic checkup revealed your brain perceives every second in slow motion?',
    heroName: 'Zed',
    durationLabel: '20m · Chaptered',
    tagline: 'Exam Room · Low-Angle Twist',
    borderColor: '#E6E8EE',
    bgTint: '#FFFFFF',
    roomId: 'exam-room',
    roomName: 'Clinic Exam Room',
    propId: 'exam-table',
    callout: '200 FPS MODE',
    framing: 'low-angle',
    pose: 'sitting',
    expression: 'talking',
    shirtColor: '#0284c7',
    hairColor: '#334155',
  },
];

const HERO_DEMO_SCENES = [
  {
    badge: 'VECTOR STORYTIME',
    caption: 'Automatic camera cuts & eye gaze',
    roomId: 'exam-room',
    roomName: 'Clinic Exam Room',
    propId: 'exam-table',
    pose: 'shocked' as VectorCharacterPose,
    expression: 'shocked' as ExpressionId,
    callout: 'WAIT WHAT?!',
    zoomScale: 1.08,
  },
  {
    badge: '7-ANGLE FRAMING',
    caption: 'Close-ups, two-shots, & punchy stamps',
    roomId: 'hallway-school',
    roomName: 'Main Hallway',
    propId: 'megaphone',
    pose: 'pointing' as VectorCharacterPose,
    expression: 'laughing' as ExpressionId,
    callout: 'PLOT TWIST!',
    zoomScale: 1.24,
  },
  {
    badge: 'ANIME & CUSTOM ART',
    caption: 'Smooth lip-sync & instant MP4 export',
    roomId: 'city-street',
    roomName: 'Downtown Street',
    propId: 'briefcase',
    pose: 'walking' as VectorCharacterPose,
    expression: 'talking' as ExpressionId,
    callout: 'READY TO EXPORT',
    zoomScale: 1.02,
  },
];

const WORKFLOW_PILLARS = [
  {
    step: '01',
    title: 'Pick Style & Idea',
    detail: 'Choose Anime Cutout, Vector Storytime, Explainer, or Custom Art and type your topic.',
  },
  {
    step: '02',
    title: 'Add Your Voice',
    detail: 'Use a free built-in voice, upload an MP3 track, or record your mic right inside the browser.',
  },
  {
    step: '03',
    title: 'Auto-Directed Cuts',
    detail: '7 camera framings, speaking gestures, listening reactions, and props snap onto the timeline.',
  },
  {
    step: '04',
    title: 'Export MP4 & .srt',
    detail: 'Download crisp 60fps MP4s, YouTube thumbnails with your cast, and ready-to-upload .srt captions.',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Do I need animation experience or an API key?',
    a: 'No! Free Offline Mode works right away in your browser with built-in story blueprints, rooms, and characters. When you want custom AI scripting, you can test and connect your own free Gemini or OpenRouter key.',
  },
  {
    q: 'What animation styles can I make?',
    a: 'InkFrame supports Anime Cutout characters, jointed Vector Storytime casts, fast Stick-Figure Explainers, or your own uploaded PNG character layers and backgrounds.',
  },
  {
    q: 'How do my API keys and projects stay safe?',
    a: 'Everything is stored locally in your browser Vault (and optional personal cloud backup). Keys go straight from your browser to the provider you choose.',
  },
  {
    q: 'What files can I download?',
    a: 'Export full MP4 or WebM videos (or individual Chapter/Act chunks for 20m+ videos), 1280x720 PNG YouTube thumbnails, .srt subtitle files, and .json/.zip backups.',
  },
];

type CursorKind = 'pointer' | 'grab' | 'pen';

function MiniPuppetStageCanvas({
  roomId,
  roomName,
  propId,
  pose,
  expression,
  callout,
  shirtColor,
  hairColor,
  zoomScale = 1,
  active = true,
  width = 640,
  height = 360,
}: {
  roomId: string;
  roomName: string;
  propId: string;
  pose: VectorCharacterPose;
  expression: ExpressionId;
  callout?: string;
  shirtColor: string;
  hairColor: string;
  zoomScale?: number;
  active?: boolean;
  width?: number;
  height?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const svg = generateSafeVectorRoomSvg(roomId, roomName);
    const url = svgMarkupToDataUrl(svg);
    const img = new Image();
    img.onload = () => {
      bgImgRef.current = img;
    };
    img.src = url;
  }, [roomId, roomName]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    const startMs = performance.now();

    const heroMember: VectorCastMember = {
      id: 'demo-hero',
      name: 'Kai',
      role: 'hero',
      skinColor: '#fde2c8',
      hairColor,
      hairStyle: 'shaggy',
      shirtColor,
      pantsColor: '#1e293b',
      shoeColor: '#f43f5e',
      accessory: 'none',
      eyeStyle: 'sharp',
      outlineColor: '#111319',
    };
    const palMember: VectorCastMember = {
      id: 'demo-friend',
      name: 'Mina',
      role: 'friend',
      skinColor: '#f9d5b7',
      hairColor: '#7c2d12',
      hairStyle: 'ponytail',
      shirtColor: '#10b981',
      pantsColor: '#334155',
      shoeColor: '#ffffff',
      accessory: 'glasses',
      eyeStyle: 'soft',
      outlineColor: '#111319',
    };

    const drawFrame = (nowMs: number) => {
      const elapsed = active && !reducedMotion ? (nowMs - startMs) / 1000 : 0.45;
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      const panX = pose === 'walking' ? Math.sin(elapsed * 1.1) * 24 : Math.sin(elapsed * 0.7) * 8;
      const z = zoomScale + (active && !reducedMotion ? Math.sin(elapsed * 1.4) * 0.025 : 0);

      ctx.save();
      ctx.translate(W / 2 + panX, H / 2);
      ctx.scale(z, z);
      ctx.translate(-W / 2, -H / 2);

      if (bgImgRef.current && bgImgRef.current.complete) {
        ctx.drawImage(bgImgRef.current, -24, -14, W + 48, H + 28);
      } else {
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#dbeafe');
        g.addColorStop(1, '#94a3b8');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }

      drawVectorPropOverlay(ctx, propId, W, H, Math.min(1, elapsed * 1.5), true);

      drawGeometricVectorPuppet(
        ctx,
        {
          castId: heroMember.id,
          pose,
          xPercent: -16,
          scale: 0.96,
          flip: false,
          talking: true,
          expression,
          lookAt: 'prop',
        },
        heroMember,
        W,
        H,
        elapsed,
        active && !reducedMotion,
        { lipSync: true, propAnchorXPercent: 22 }
      );

      drawGeometricVectorPuppet(
        ctx,
        {
          castId: palMember.id,
          pose: 'standing',
          xPercent: 22,
          scale: 0.92,
          flip: true,
          talking: false,
          expression: expression === 'shocked' ? 'shocked' : 'talking',
          lookAt: 'speaker',
        },
        palMember,
        W,
        H,
        elapsed,
        active && !reducedMotion,
        { speakerXPercent: -16 }
      );

      ctx.restore();

      if (callout) {
        ctx.save();
        ctx.translate(W * 0.72, H * 0.2);
        ctx.rotate(-0.05);
        ctx.font = '900 17px "Barlow Condensed", "Plus Jakarta Sans", sans-serif';
        const tw = ctx.measureText(callout).width + 24;
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#0B0D11';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-tw / 2, -17, tw, 34, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0B0D11';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(callout, 0, 0);
        ctx.restore();
      }

      if (active && !reducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [roomId, roomName, propId, pose, expression, callout, shirtColor, hairColor, zoomScale, active]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      data-cursor="pen"
      className="h-full w-full object-cover"
    />
  );
}

export function IntroLandingScreen({
  onEnterStudio,
  onRemixPreset,
}: IntroLandingScreenProps) {
  const [heroDemoIdx, setHeroDemoIdx] = useState(0);
  const [activeCardIdx, setActiveCardIdx] = useState(2);
  const [activeStyleIdx, setActiveStyleIdx] = useState(1);
  const [previewBoosting, setPreviewBoosting] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [cursorState, setCursorState] = useState<{
    x: number;
    y: number;
    visible: boolean;
    kind: CursorKind;
  }>({ x: -100, y: -100, visible: false, kind: 'pointer' });

  const cursorEnabled = useMemo(() => {
    if (typeof window === 'undefined' || prefersReducedMotion) return false;
    return window.matchMedia?.('(pointer: fine)').matches ?? false;
  }, [prefersReducedMotion]);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(Boolean(mq?.matches));
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq?.addEventListener?.('change', onChange);
    return () => mq?.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (prefersReducedMotion) return undefined;
    const id = window.setInterval(() => {
      setHeroDemoIdx((prev) => (prev + 1) % HERO_DEMO_SCENES.length);
    }, 4200);
    return () => window.clearInterval(id);
  }, [prefersReducedMotion]);

  // Smooth reversible scroll-linked animation progress (0 -> 1) via rAF
  useEffect(() => {
    if (prefersReducedMotion) {
      setScrollProgress(0);
      return undefined;
    }
    let rafId = 0;
    const updateScroll = () => {
      rafId = 0;
      const maxScroll = Math.max(
        400,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const next = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      setScrollProgress(next);
    };
    const onScroll = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(updateScroll);
      }
    };
    updateScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [prefersReducedMotion]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!prefersReducedMotion) {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      setMouseOffset({ x: nx, y: ny });
    }
    if (!cursorEnabled) return;
    const target = e.target as HTMLElement | null;
    let kind: CursorKind = 'pointer';
    if (target?.closest('button, a, [data-cursor="grab"]')) {
      kind = 'grab';
    } else if (target?.closest('h1, h2, h3, canvas, [data-cursor="pen"]')) {
      kind = 'pen';
    }
    setCursorState({ x: e.clientX, y: e.clientY, visible: true, kind });
  };

  const activeDemo = HERO_DEMO_SCENES[heroDemoIdx];
  const selectedPreset = SHOWCASE_PRESETS[activeCardIdx];
  const selectedStyle = CREATOR_STYLES[activeStyleIdx];

  const stickerShift = (depth: number): CSSProperties | undefined =>
    prefersReducedMotion
      ? undefined
      : {
          transform: `translate3d(${Math.round(mouseOffset.x * depth)}px, ${Math.round(
            mouseOffset.y * depth
          )}px, 0)`,
        };

  // Reversible scroll transforms for InkFrame-themed story props
  const scrollPropStyle = (
    txRange: number,
    tyRange: number,
    rotRange: number,
    anchorOffset = 0
  ): CSSProperties | undefined => {
    if (prefersReducedMotion) return undefined;
    const p = Math.max(-1, Math.min(1, scrollProgress * 2.2 - anchorOffset));
    const opacity = 1 - Math.max(0, Math.abs(p) - 0.72) * 2.2;
    return {
      transform: `translate3d(${Math.round(p * txRange)}px, ${Math.round(
        p * tyRange
      )}px, 0) rotate(${(p * rotRange).toFixed(1)}deg)`,
      opacity: Math.max(0.25, Math.min(1, opacity)),
    };
  };

  const cardTransforms = useMemo(
    () =>
      SHOWCASE_PRESETS.map((_, idx) => {
        const diff = idx - activeCardIdx;
        return {
          rotate: diff * 5.2,
          translateY: Math.abs(diff) * 14,
          translateX: diff * 14,
          zIndex: 20 - Math.abs(diff) * 4,
          scale: idx === activeCardIdx ? 1.06 : 0.94 - Math.abs(diff) * 0.025,
        };
      }),
    [activeCardIdx]
  );

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setCursorState((prev) => ({ ...prev, visible: false }))}
      className={`intro-white-canvas relative min-h-screen overflow-x-clip bg-white text-[#0B0D11] ${
        cursorEnabled ? 'intro-cursor-active' : ''
      }`}
    >
      {/* Playful Custom SVG Cursor (Desktop Fine Pointer + Motion Allowed Only) */}
      {cursorEnabled && cursorState.visible && (
        <div
          aria-hidden="true"
          className="intro-custom-cursor pointer-events-none fixed left-0 top-0 z-[90]"
          style={{
            transform: `translate3d(${cursorState.x}px, ${cursorState.y}px, 0)`,
          }}
        >
          {cursorState.kind === 'pointer' && (
            <svg width="26" height="28" viewBox="0 0 26 28" fill="none" className="-translate-x-1 -translate-y-1 drop-shadow-sm">
              <path
                d="M3 2L22 14L13 16.5L16.5 24.5L13 26L9.5 18L3 22V2Z"
                fill="#FFFFFF"
                stroke="#0B0D11"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
            </svg>
          )}
          {cursorState.kind === 'grab' && (
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" className="-translate-x-2 -translate-y-1 drop-shadow-sm">
              <path
                d="M11 4C11 2.9 11.9 2 13 2C14.1 2 15 2.9 15 4V11H16.5C17.6 11 18.5 11.9 18.5 13V12.5C18.5 11.4 19.4 10.5 20.5 10.5C21.6 10.5 22.5 11.4 22.5 12.5V18.5C22.5 22.6 19.1 26 15 26H12.2C9.5 26 7.1 24.4 6 22L3.8 17.2C3.3 16.1 3.8 14.8 4.9 14.3C6 13.8 7.3 14.3 7.8 15.4L9 17.5V6.5C9 5.4 9.9 4.5 11 4.5V4Z"
                fill="#FACC15"
                stroke="#0B0D11"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </svg>
          )}
          {cursorState.kind === 'pen' && (
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" className="-translate-x-1 -translate-y-6 drop-shadow-sm">
              <path
                d="M4 24L7 15L19.5 2.5C20.9 1.1 23.1 1.1 24.5 2.5L25.5 3.5C26.9 4.9 26.9 7.1 25.5 8.5L13 21L4 24Z"
                fill="#FFFFFF"
                stroke="#0B0D11"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <path d="M16.5 5.5L22.5 11.5" stroke="#0B0D11" strokeWidth="2" />
              <circle cx="4.5" cy="23.5" r="2" fill="#0B0D11" />
            </svg>
          )}
        </div>
      )}

      {/* Minimal Single-Row Pure-White Wix Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#EAECEF]/90 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5">
          <a href="#hero-top" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#0B0D11] bg-[#0B0D11] text-white">
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <rect x="2" y="4" width="16" height="12" rx="2.5" stroke="currentColor" strokeWidth="2" />
                <path d="M7 4L10 9M12 4L15 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M8.5 10.5L13 13L8.5 15.5V10.5Z" fill="currentColor" />
              </svg>
            </span>
            <span className="font-display text-base font-extrabold tracking-tight text-[#0B0D11]">
              InkFrame
            </span>
          </a>

          <nav aria-label="Intro navigation" className="hidden items-center gap-7 text-sm font-medium text-[#525866] md:flex">
            <a href="#styles" className="transition-colors hover:text-[#0B0D11]">
              Styles
            </a>
            <a href="#showcase" className="transition-colors hover:text-[#0B0D11]">
              Showcase
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-[#0B0D11]">
              How It Works
            </a>
            <a href="#faq" className="transition-colors hover:text-[#0B0D11]">
              FAQ
            </a>
          </nav>

          <button
            type="button"
            onClick={onEnterStudio}
            className="rounded-full bg-[#0B0D11] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#1F2937] active:scale-[0.97]"
          >
            Start Creating
          </button>
        </div>
      </header>

      <main id="hero-top" className="relative z-20 mx-auto max-w-6xl px-5 pb-24">
        {/* HERO SECTION — Contained stickers strictly inside Hero bounds so they never overlap cards below */}
        <section className="relative flex flex-col items-center pb-14 pt-12 text-center sm:pt-16">
          {/* Separated Hero-Only Parallax Stickers (Outer wrapper = mouse parallax, Inner = CSS float with --sticker-rot) */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden overflow-visible lg:block">
            {/* 1. Padded Yellow SCRIPT Sticker (top-left) */}
            <div
              style={stickerShift(18)}
              className="absolute left-[1%] top-[7%] transition-transform duration-200 ease-out"
            >
              <div
                style={{ '--sticker-rot': '-8deg' } as CSSProperties}
                className="intro-sticker-float"
              >
                <svg width="134" height="72" viewBox="0 0 134 72" fill="none" className="drop-shadow-[0_10px_22px_rgba(11,13,17,0.12)]">
                  <rect x="4" y="8" width="126" height="54" rx="14" fill="#FEF08A" stroke="#0B0D11" strokeWidth="3.5" />
                  <rect x="14" y="17" width="24" height="36" rx="6" fill="#0B0D11" />
                  <path d="M20 27H32M20 35H30M20 43H28" stroke="#FEF08A" strokeWidth="2.8" strokeLinecap="round" />
                  <text x="48" y="42" fill="#0B0D11" fontWeight="800" fontSize="17" fontFamily="sans-serif" letterSpacing="0.5">
                    SCRIPT
                  </text>
                </svg>
              </div>
            </div>

            {/* 2. Comic "POP!" Burst Sticker (top-right) */}
            <div
              style={stickerShift(-20)}
              className="absolute right-[1%] top-[6%] transition-transform duration-200 ease-out"
            >
              <div
                style={{ '--sticker-rot': '10deg', animationDelay: '0.7s' } as CSSProperties}
                className="intro-sticker-float"
              >
                <svg width="118" height="98" viewBox="0 0 128 106" fill="none" className="drop-shadow-[0_10px_22px_rgba(11,13,17,0.12)]">
                  <path
                    d="M64 6L77 25L103 16L96 42L122 52L99 68L108 94L81 86L66 102L50 84L24 95L30 68L6 54L30 39L21 15L48 25L64 6Z"
                    fill="#BAE6FD"
                    stroke="#0B0D11"
                    strokeWidth="4"
                    strokeLinejoin="round"
                  />
                  <text x="64" y="61" textAnchor="middle" fill="#0B0D11" fontWeight="900" fontSize="24" fontFamily="sans-serif">
                    POP!
                  </text>
                </svg>
              </div>
            </div>

            {/* 3. Blinking Cartoon Eyes (mid-left hero) */}
            <div
              style={stickerShift(22)}
              className="absolute left-[2.5%] top-[48%] transition-transform duration-200 ease-out"
            >
              <div
                style={{ '--sticker-rot': '-5deg', animationDelay: '1.3s' } as CSSProperties}
                className="intro-sticker-float"
              >
                <svg width="102" height="62" viewBox="0 0 108 66" fill="none" className="drop-shadow-[0_10px_22px_rgba(11,13,17,0.12)]">
                  <ellipse cx="32" cy="34" rx="23" ry="25" fill="#FFFFFF" stroke="#0B0D11" strokeWidth="4" />
                  <ellipse cx="76" cy="34" rx="23" ry="25" fill="#FFFFFF" stroke="#0B0D11" strokeWidth="4" />
                  <g className="hero-part-eyes">
                    <circle cx="38" cy="34" r="9.5" fill="#0B0D11" />
                    <circle cx="82" cy="34" r="9.5" fill="#0B0D11" />
                    <circle cx="41" cy="29" r="3" fill="#FFFFFF" />
                    <circle cx="85" cy="29" r="3" fill="#FFFFFF" />
                  </g>
                </svg>
              </div>
            </div>

            {/* 4. Classic Clapperboard (mid-right hero) */}
            <div
              style={stickerShift(-16)}
              className="absolute right-[2%] top-[46%] transition-transform duration-200 ease-out"
            >
              <div
                style={{ '--sticker-rot': '7deg', animationDelay: '1.9s' } as CSSProperties}
                className="intro-sticker-float"
              >
                <svg width="104" height="92" viewBox="0 0 108 96" fill="none" className="drop-shadow-[0_10px_22px_rgba(11,13,17,0.12)]">
                  <rect x="12" y="28" width="84" height="58" rx="12" fill="#FFFFFF" stroke="#0B0D11" strokeWidth="4" />
                  <path d="M10 26L94 12L98 28L14 40L10 26Z" fill="#FDE68A" stroke="#0B0D11" strokeWidth="4" strokeLinejoin="round" />
                  <path d="M26 24L36 36M50 20L60 32M74 16L84 28" stroke="#0B0D11" strokeWidth="4" strokeLinecap="round" />
                  <path d="M44 45L68 58L44 71V45Z" fill="#0B0D11" />
                </svg>
              </div>
            </div>
          </div>

          <p className="text-xs font-medium tracking-tight text-[#525866]">
            Free 2D animation studio · Runs locally in your browser
          </p>

          {/* Crisp Dark Headline */}
          <h1
            data-cursor="pen"
            className="mt-5 max-w-4xl font-display text-[clamp(2.5rem,6vw,4.5rem)] font-extrabold leading-[1.04] tracking-[-0.03em] text-[#0B0D11]"
          >
            The animation studio anyone can use
          </h1>

          {/* 2-Line Subtitle */}
          <p className="mt-4 max-w-[58ch] text-base leading-relaxed text-[#525866] sm:text-lg">
            Turn any idea into 2D animated videos: Anime, Storytime, Explainer, or your own art. Free in your browser.
          </p>

          {/* ONE Standout Dark Pill CTA */}
          <div className="mt-7 flex flex-col items-center gap-2.5">
            <button
              type="button"
              onClick={onEnterStudio}
              className="group flex items-center gap-2.5 rounded-full bg-[#0B0D11] px-8 py-4 font-display text-sm font-bold text-white shadow-[0_10px_24px_rgba(11,13,17,0.14)] transition duration-150 hover:bg-[#1F2937] active:scale-[0.98] sm:text-base"
            >
              Start creating free
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" strokeWidth={1.5} />
            </button>
            <p className="text-xs font-medium text-[#525866]">
              No credit card or API key required.
            </p>
          </div>

          {/* Framed Live Stage Preview */}
          <div className="mt-10 w-full max-w-[680px] rounded-[24px] border border-[#E6E8EE] bg-[#F8F9FB] p-3">
            <div className="relative aspect-video w-full overflow-hidden rounded-[16px] border border-[#E6E8EE] bg-[#FFFFFF]">
              <MiniPuppetStageCanvas
                roomId={activeDemo.roomId}
                roomName={activeDemo.roomName}
                propId={activeDemo.propId}
                pose={activeDemo.pose}
                expression={activeDemo.expression}
                callout={activeDemo.callout}
                shirtColor="#2563EB"
                hairColor="#1e293b"
                zoomScale={activeDemo.zoomScale}
                width={640}
                height={360}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-[#0B0D11]/80 via-[#0B0D11]/35 to-transparent px-4 pb-3 pt-6 text-left">
                <div>
                  <p className="font-mono text-[10px] font-semibold tracking-wider text-white/80">
                    {activeDemo.badge}
                  </p>
                  <p className="text-xs font-semibold text-white">{activeDemo.caption}</p>
                </div>
                <span className="flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 font-mono text-[10px] font-semibold text-[#0B0D11]">
                  <Volume2 className="h-3 w-3 text-[#0B0D11]" strokeWidth={1.5} />
                  60 FPS
                </span>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-center gap-2">
              {HERO_DEMO_SCENES.map((scene, idx) => (
                <button
                  key={scene.badge}
                  type="button"
                  onClick={() => setHeroDemoIdx(idx)}
                  aria-label={`Preview demo scene ${idx + 1}: ${scene.badge}`}
                  className={`h-2 rounded-full transition-all ${
                    heroDemoIdx === idx ? 'w-8 bg-[#0B0D11]' : 'w-2.5 bg-[#CBD5E1] hover:bg-[#94A3B8]'
                  }`}
                />
              ))}
            </div>
          </div>
        </section>

        {/* SCROLL-LINKED INKFRAME STORY PROPS STRIP (Reversible UP/DOWN Scroll Animation) */}
        <div
          aria-hidden="true"
          className="relative mx-auto my-6 flex max-w-5xl items-center justify-between overflow-hidden rounded-2xl border border-[#E6E8EE] bg-[#F8F9FB] px-6 py-4"
        >
          {/* Inking Fountain Pen */}
          <div style={scrollPropStyle(-18, -4, -12, 0.15)} className="transition-transform duration-75">
            <svg width="56" height="56" viewBox="0 0 64 64" fill="none">
              <path d="M12 52L18 32L42 8L56 22L32 46L12 52Z" fill="#FFFFFF" stroke="#0B0D11" strokeWidth="3.2" strokeLinejoin="round" />
              <path d="M36 14L50 28" stroke="#0B0D11" strokeWidth="3" />
              <circle cx="14" cy="50" r="3" fill="#0B0D11" />
            </svg>
          </div>
          {/* Storyboard Sticky Note */}
          <div style={scrollPropStyle(0, -10, 6, 0.25)} className="hidden transition-transform duration-75 sm:block">
            <svg width="84" height="56" viewBox="0 0 96 64" fill="none">
              <rect x="4" y="6" width="88" height="52" rx="8" fill="#FEF08A" stroke="#0B0D11" strokeWidth="3.2" />
              <path d="M16 22H52M16 33H76M16 44H62" stroke="#0B0D11" strokeWidth="3" strokeLinecap="round" />
            </svg>
          </div>
          <div className="text-center">
            <p className="text-xs font-medium text-[#525866]">
              All 2D Styles · Runs in Browser
            </p>
            <p className="font-display text-sm font-bold tracking-[-0.02em] text-[#0B0D11]">
              Anime · Vector Storytime · Explainer · Custom Art
            </p>
          </div>
          {/* Film Strip */}
          <div style={scrollPropStyle(18, 6, 10, 0.35)} className="transition-transform duration-75">
            <svg width="74" height="52" viewBox="0 0 84 56" fill="none">
              <rect x="4" y="6" width="76" height="44" rx="7" fill="#FFFFFF" stroke="#0B0D11" strokeWidth="3.2" />
              <rect x="14" y="14" width="24" height="28" rx="3" fill="#DBEAFE" stroke="#0B0D11" strokeWidth="2.5" />
              <rect x="46" y="14" width="24" height="28" rx="3" fill="#FCE7F3" stroke="#0B0D11" strokeWidth="2.5" />
            </svg>
          </div>
        </div>

        {/* 4 CREATOR STYLES SECTION */}
        <section id="styles" aria-labelledby="styles-heading" className="mx-auto mt-16 max-w-5xl">
          <div className="flex flex-col items-center text-center">
            <span className="text-xs font-medium text-[#525866]">
              Built for every 2D creator
            </span>
            <h2
              id="styles-heading"
              data-cursor="pen"
              className="mt-1.5 font-display text-3xl font-extrabold tracking-[-0.03em] text-[#0B0D11] sm:text-4xl"
            >
              Pick the look that fits your story
            </h2>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {CREATOR_STYLES.map((st, idx) => {
              const selected = idx === activeStyleIdx;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setActiveStyleIdx(idx)}
                  aria-pressed={selected}
                  className={`flex flex-col rounded-2xl border p-4 text-left transition duration-150 ${
                    selected
                      ? 'border-[#0B0D11] bg-[#F8F9FB]'
                      : 'border-[#E6E8EE] bg-white hover:border-[#C9CDD6]'
                  }`}
                >
                  <div className="aspect-video w-full overflow-hidden rounded-xl border border-[#E6E8EE] bg-[#F8F9FB]">
                    <MiniPuppetStageCanvas
                      roomId={st.roomId}
                      roomName={st.roomName}
                      propId={st.propId}
                      pose={st.pose}
                      expression={st.expression}
                      shirtColor={st.shirtColor}
                      hairColor={st.hairColor}
                      active={selected}
                      width={340}
                      height={192}
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold tracking-[-0.01em] text-[#0B0D11]">{st.name}</h3>
                    <span className="text-[11px] font-medium text-[#525866]">
                      {st.badge}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#525866]">{st.description}</p>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-center text-xs text-[#525866]">
            Selected preview style: <strong className="text-[#0B0D11]">{selectedStyle.name}</strong> — switchable anytime inside Auto-Studio.
          </p>
        </section>

        {/* FANNED INTERACTIVE SHOWCASE CAROUSEL */}
        <section id="showcase" aria-labelledby="intro-showcase-heading" className="relative mt-24">
          <div className="relative flex flex-col items-center">
            <p className="text-xs font-medium text-[#525866]">
              Playable examples
            </p>
            <h2
              id="intro-showcase-heading"
              data-cursor="pen"
              className="mt-1.5 font-display text-3xl font-extrabold tracking-[-0.03em] text-[#0B0D11] sm:text-4xl"
            >
              Stories built with InkFrame
            </h2>

            {/* Clean Fanned Cards (Crisp white + 1px hairline borders; color stays inside canvas artwork) */}
            <div className="mt-10 grid w-full max-w-5xl grid-cols-2 gap-4 sm:grid-cols-3 lg:flex lg:items-center lg:justify-center lg:gap-3 lg:px-4">
              {SHOWCASE_PRESETS.map((preset, idx) => {
                const isSelected = idx === activeCardIdx;
                const t = cardTransforms[idx];
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-cursor="grab"
                    onClick={() => setActiveCardIdx(idx)}
                    aria-pressed={isSelected}
                    style={{
                      zIndex: t.zIndex,
                      transform:
                        prefersReducedMotion || window.innerWidth < 1024
                          ? undefined
                          : `translate(${t.translateX}px, ${t.translateY}px) rotate(${t.rotate}deg) scale(${t.scale})`,
                    }}
                    className={`group relative overflow-hidden rounded-2xl border p-2.5 text-left transition-all duration-200 ease-out lg:w-[214px] ${
                      isSelected
                        ? 'border-[#0B0D11] bg-[#FFFFFF] shadow-[0_14px_32px_rgba(11,13,17,0.12)]'
                        : 'border-[#E6E8EE] bg-[#FFFFFF] opacity-95 hover:border-[#C9CDD6] hover:opacity-100'
                    }`}
                  >
                    <div className="aspect-video w-full overflow-hidden rounded-xl border border-[#E6E8EE] bg-[#F8F9FB]">
                      <MiniPuppetStageCanvas
                        roomId={preset.roomId}
                        roomName={preset.roomName}
                        propId={preset.propId}
                        pose={preset.pose}
                        expression={preset.expression}
                        callout={isSelected ? preset.callout : undefined}
                        shirtColor={preset.shirtColor}
                        hairColor={preset.hairColor}
                        active={isSelected}
                        width={360}
                        height={202}
                      />
                    </div>
                    <div className="mt-2.5 px-1 pb-0.5">
                      <span className="text-[11px] font-medium text-[#525866]">
                        {preset.styleLabel}
                      </span>
                      <p className="mt-0.5 line-clamp-2 min-h-[2rem] font-display text-xs font-bold leading-snug text-[#0B0D11]">
                        {preset.title}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-[#525866] tabular-nums">
                        {preset.durationLabel}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Spotlight Card */}
            <div className="mt-12 grid w-full max-w-4xl grid-cols-1 items-center gap-6 rounded-3xl border border-[#E6E8EE] bg-[#F8F9FB] p-6 md:grid-cols-12">
              <div className="aspect-video w-full overflow-hidden rounded-2xl border border-[#E6E8EE] bg-white md:col-span-6">
                <MiniPuppetStageCanvas
                  roomId={selectedPreset.roomId}
                  roomName={selectedPreset.roomName}
                  propId={selectedPreset.propId}
                  pose={previewBoosting ? 'pointing' : selectedPreset.pose}
                  expression={previewBoosting ? 'shocked' : selectedPreset.expression}
                  callout={selectedPreset.callout}
                  shirtColor={selectedPreset.shirtColor}
                  hairColor={selectedPreset.hairColor}
                  zoomScale={previewBoosting ? 1.24 : 1.04}
                  active
                  width={560}
                  height={315}
                />
              </div>

              <div className="space-y-3 text-left md:col-span-6">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#525866]">
                  <span className="text-[#0B0D11]">{selectedPreset.styleLabel}</span>
                  <span>·</span>
                  <span>Hero: {selectedPreset.heroName}</span>
                </div>
                <h3 data-cursor="pen" className="font-display text-xl font-extrabold leading-tight tracking-[-0.02em] text-[#0B0D11]">
                  {selectedPreset.title}
                </h3>
                <p className="max-w-[55ch] text-sm leading-relaxed text-[#525866]">
                  {selectedPreset.prompt}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setPreviewBoosting((prev) => !prev)}
                    className="flex items-center gap-1.5 rounded-full border border-[#D1D5DB] bg-white px-4 py-2 text-xs font-semibold text-[#0B0D11] transition duration-150 hover:border-[#0B0D11] active:scale-[0.98]"
                  >
                    <Play className="h-3.5 w-3.5 text-[#0B0D11]" strokeWidth={1.5} />
                    {previewBoosting ? 'Normal Framing' : 'Preview Zoom Cut'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemixPreset(selectedPreset)}
                    className="flex items-center gap-1.5 rounded-full border border-[#0B0D11] bg-white px-5 py-2 text-xs font-bold text-[#0B0D11] transition duration-150 hover:bg-[#0B0D11] hover:text-white active:scale-[0.98]"
                  >
                    Remix in Studio
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS / BEHIND THE SCENES */}
        <section id="how-it-works" aria-labelledby="behind-scenes-heading" className="mx-auto mt-24 max-w-5xl">
          <div className="rounded-3xl border border-[#E6E8EE] bg-[#F8F9FB] p-6 sm:p-10">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E6E8EE] pb-5">
              <div>
                <p className="text-xs font-medium text-[#525866]">
                  How it works
                </p>
                <h2
                  id="behind-scenes-heading"
                  data-cursor="pen"
                  className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em] text-[#0B0D11] sm:text-4xl"
                >
                  From idea to finished MP4
                </h2>
              </div>
              <span className="text-xs font-medium text-[#525866]">
                Write script → Pick voice → Timeline → Render MP4
              </span>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_PILLARS.map((item) => (
                <div
                  key={item.step}
                  className="rounded-2xl border border-[#E6E8EE] bg-white p-5"
                >
                  <span className="font-mono text-xs font-semibold text-[#525866] tabular-nums">
                    {item.step}.
                  </span>
                  <h3 className="mt-2 font-display text-sm font-bold tracking-[-0.01em] text-[#0B0D11]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#525866]">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CLEAN WHITE FAQ ACCORDION */}
        <section id="faq" aria-labelledby="faq-heading" className="mx-auto mt-24 max-w-3xl">
          <h2
            id="faq-heading"
            data-cursor="pen"
            className="text-center font-display text-3xl font-extrabold tracking-[-0.03em] text-[#0B0D11] sm:text-4xl"
          >
            Frequently asked questions
          </h2>

          <div className="mt-8 divide-y divide-[#E6E8EE] overflow-hidden rounded-2xl border border-[#E6E8EE] bg-white">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    data-cursor="pen"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left transition-colors hover:bg-[#F8F9FB]"
                  >
                    <span className="font-display text-sm font-bold text-[#0B0D11] sm:text-base">
                      {item.q}
                    </span>
                    <Plus
                      strokeWidth={1.5}
                      className={`h-5 w-5 shrink-0 text-[#0B0D11] transition-transform duration-150 ${
                        isOpen ? 'rotate-45' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="max-w-[62ch] px-6 pb-5 text-xs leading-relaxed text-[#525866] sm:text-sm">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
