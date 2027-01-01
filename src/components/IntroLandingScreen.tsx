import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Play, Plus, Sparkles, Volume2, Wand2 } from 'lucide-react';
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
  framing: 'wide' | 'medium' | 'close-up' | 'over-the-shoulder' | 'low-angle';
  pose: VectorCharacterPose;
  expression: ExpressionId;
  shirtColor: string;
  hairColor: string;
}

interface IntroLandingScreenProps {
  onEnterStudio: () => void;
  onRemixPreset: (preset: IntroShowcasePreset) => void;
}

const SHOWCASE_PRESETS: IntroShowcasePreset[] = [
  {
    id: 'floating-lies',
    title: 'What If Every Lie Floated Over Your Head?',
    prompt: 'What if every lie you told floated as glowing neon text over your head in class?',
    heroName: 'Kai',
    durationLabel: '1m · 12 beats',
    tagline: 'School Hallway · Close-Up Panic',
    borderColor: '#FB7185',
    bgTint: '#231218',
    roomId: 'hallway-school',
    roomName: 'Main Hallway',
    propId: 'chalkboard',
    callout: 'CAUGHT IN 4K!',
    framing: 'close-up',
    pose: 'shocked',
    expression: 'shocked',
    shirtColor: '#6366f1',
    hairColor: '#1e293b',
  },
  {
    id: 'oops-principal',
    title: 'I Accidentally Became School Principal',
    prompt: 'What if a clerical glitch made you principal for one chaotic Friday?',
    heroName: 'Mina',
    durationLabel: '3m · 18 beats',
    tagline: 'Principal Desk · Megaphone Chaos',
    borderColor: '#818CF8',
    bgTint: '#14172b',
    roomId: 'hallway-school',
    roomName: 'Main Hallway',
    propId: 'megaphone',
    callout: 'NO HOMEWORK!',
    framing: 'over-the-shoulder',
    pose: 'pointing',
    expression: 'laughing',
    shirtColor: '#ec4899',
    hairColor: '#312e81',
  },
  {
    id: 'no-sleep',
    title: 'What If Sleep Was Illegal for 30 Days?',
    prompt: 'What if everyone who fell asleep vanished until sunrise, so you ran on espresso?',
    heroName: 'Leo',
    durationLabel: '5m · 28 beats',
    tagline: 'Bedroom HQ · Coffee Fuelled',
    borderColor: '#FEF3C7',
    bgTint: '#1d1a12',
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
    prompt: 'What if your first day at a billionaire startup accidentally wired $10,000 to a pigeon shelter?',
    heroName: 'Kai',
    durationLabel: '10m · 54 beats',
    tagline: 'Downtown Street · Emergency Run',
    borderColor: '#9EFF00',
    bgTint: '#141d0a',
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
    prompt: 'What if a routine clinic checkup revealed your brain perceives every second in slow motion?',
    heroName: 'Zed',
    durationLabel: '20m · Chaptered',
    tagline: 'Exam Room · Low-Angle Twist',
    borderColor: '#2DD4BF',
    bgTint: '#0d1e1d',
    roomId: 'exam-room',
    roomName: 'Clinic Exam Room',
    propId: 'exam-table',
    callout: '200 FPS MODE',
    framing: 'low-angle',
    pose: 'sitting',
    expression: 'talking',
    shirtColor: '#06b6d4',
    hairColor: '#334155',
  },
];

const HERO_DEMO_SCENES = [
  {
    badge: 'VECTOR PUPPET BEAT',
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
    badge: 'CAMERA ZOOM + BURST',
    caption: 'Punchy comic stamps & layered rigs',
    roomId: 'hallway-school',
    roomName: 'Main Hallway',
    propId: 'megaphone',
    pose: 'pointing' as VectorCharacterPose,
    expression: 'laughing' as ExpressionId,
    callout: 'POW! PLOT TWIST',
    zoomScale: 1.24,
  },
  {
    badge: 'PARALLAX ROOM PAN',
    caption: '60fps walk cycles & MP4 render',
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
    title: 'Prompt -> Story Script',
    detail: 'Pick Offline 1m or connect free Gemini Flash / OpenRouter models for batched chapters.',
    accent: '#9EFF00',
  },
  {
    step: '02',
    title: 'Jointed Poses & Gaze',
    detail: 'Characters blink, lip-flap, walk, point, and turn their eyes toward speakers & props.',
    accent: '#818CF8',
  },
  {
    step: '03',
    title: 'Camera Cuts & Props',
    detail: 'Auto-alternates Wide, Medium, Close-Up, Over-Shoulder, and Low-Angle shots per beat.',
    accent: '#FB7185',
  },
  {
    step: '04',
    title: 'MP4, Thumb & .srt',
    detail: 'Bake 60fps MP4s (or safe Chapter parts), hero YouTube thumbnails, and synced captions.',
    accent: '#2DD4BF',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Is InkFrame Studio really free?',
    a: 'Yes — 100% free with zero watermarks or monthly plans. Build instantly with the Offline Blueprint engine, or plug in your own free Gemini Flash or OpenRouter (:free) API key.',
  },
  {
    q: 'How do API keys work?',
    a: 'Your API keys stay safely in your browser Vault (and optional personal Firebase backup). InkFrame runs client-side so your keys are only sent directly to the AI provider you pick.',
  },
  {
    q: 'Can I export long MP4s?',
    a: 'Yes! Export 1-click full MP4/WebM renders with SFX & captions, and for 15m, 20m, or 1h+ episodes switch to Export by Chapter / Act to render rock-solid chunks without browser timeouts.',
  },
  {
    q: 'How does Vector Puppet mode keep characters consistent?',
    a: 'Step A builds one locked Story Bible & Hero Cast palette, Step B draws reusable sanitized SVG rooms once, and Step C batches beats to IndexedDB with matching outfits, hair, and camera angles.',
  },
];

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
        ctx.rotate(-0.06);
        ctx.font = '900 18px "Barlow Condensed", "Plus Jakarta Sans", sans-serif';
        const tw = ctx.measureText(callout).width + 24;
        ctx.fillStyle = '#9EFF00';
        ctx.strokeStyle = '#111319';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-tw / 2, -18, tw, 34, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#07080A';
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
  const [previewBoosting, setPreviewBoosting] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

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

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    setMouseOffset({ x: nx, y: ny });
  };

  const activeDemo = HERO_DEMO_SCENES[heroDemoIdx];
  const selectedPreset = SHOWCASE_PRESETS[activeCardIdx];

  const stickerShift = (depth: number) =>
    prefersReducedMotion
      ? undefined
      : {
          transform: `translate3d(${Math.round(mouseOffset.x * depth)}px, ${Math.round(
            mouseOffset.y * depth
          )}px, 0)`,
        };

  const cardTransforms = useMemo(
    () =>
      SHOWCASE_PRESETS.map((_, idx) => {
        const diff = idx - activeCardIdx;
        return {
          rotate: diff * 6.5,
          translateY: Math.abs(diff) * 14,
          translateX: diff * 8,
          zIndex: 20 - Math.abs(diff) * 4,
          scale: idx === activeCardIdx ? 1.07 : 0.94 - Math.abs(diff) * 0.03,
        };
      }),
    [activeCardIdx]
  );

  return (
    <div
      onMouseMove={handleMouseMove}
      className="intro-graph-paper relative min-h-screen overflow-x-clip text-[#f1f5f9]"
    >
      {/* Floating Thick-Outlined SVG Stickers Around Margins */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 hidden lg:block">
        {/* 1. Gold Script Badge (top-left) */}
        <div
          style={stickerShift(18)}
          className="intro-sticker-float absolute left-[4%] top-[12%] transition-transform duration-200 ease-out"
        >
          <svg width="118" height="72" viewBox="0 0 118 72" fill="none" className="-rotate-12 drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)]">
            <rect x="4" y="8" width="110" height="54" rx="14" fill="#FACC15" stroke="#07080A" strokeWidth="5" />
            <rect x="12" y="16" width="24" height="38" rx="6" fill="#07080A" />
            <path d="M18 27H30M18 35H28M18 43H26" stroke="#FACC15" strokeWidth="3" strokeLinecap="round" />
            <text x="45" y="42" fill="#07080A" fontWeight="900" fontSize="19" fontFamily="sans-serif">
              SCRIPT
            </text>
          </svg>
        </div>

        {/* 2. Comic "POW!" Burst (top-right) */}
        <div
          style={stickerShift(-22)}
          className="intro-sticker-float absolute right-[4.5%] top-[11%] [animation-delay:0.8s] transition-transform duration-200 ease-out"
        >
          <svg width="128" height="106" viewBox="0 0 128 106" fill="none" className="rotate-12 drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)]">
            <path
              d="M64 6L77 25L103 16L96 42L122 52L99 68L108 94L81 86L66 102L50 84L24 95L30 68L6 54L30 39L21 15L48 25L64 6Z"
              fill="#9EFF00"
              stroke="#07080A"
              strokeWidth="5"
              strokeLinejoin="round"
            />
            <text x="64" y="61" textAnchor="middle" fill="#07080A" fontWeight="900" fontSize="25" fontFamily="sans-serif">
              POW!
            </text>
          </svg>
        </div>

        {/* 3. Cartoon Eyes (mid-left) */}
        <div
          style={stickerShift(24)}
          className="intro-sticker-float absolute left-[2.8%] top-[44%] [animation-delay:1.4s] transition-transform duration-200 ease-out"
        >
          <svg width="108" height="66" viewBox="0 0 108 66" fill="none" className="-rotate-6 drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)]">
            <ellipse cx="32" cy="34" rx="24" ry="26" fill="#FFFFFF" stroke="#07080A" strokeWidth="5" />
            <ellipse cx="76" cy="34" rx="24" ry="26" fill="#FFFFFF" stroke="#07080A" strokeWidth="5" />
            <circle cx="38" cy="34" r="10" fill="#07080A" />
            <circle cx="82" cy="34" r="10" fill="#07080A" />
            <circle cx="42" cy="29" r="3.5" fill="#9EFF00" />
            <circle cx="86" cy="29" r="3.5" fill="#9EFF00" />
          </svg>
        </div>

        {/* 4. Clapperboard / Play Icon (mid-right) */}
        <div
          style={stickerShift(-18)}
          className="intro-sticker-float absolute right-[3.5%] top-[42%] [animation-delay:2.1s] transition-transform duration-200 ease-out"
        >
          <svg width="108" height="96" viewBox="0 0 108 96" fill="none" className="rotate-6 drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)]">
            <rect x="12" y="28" width="84" height="58" rx="12" fill="#818CF8" stroke="#07080A" strokeWidth="5" />
            <path d="M10 26L94 12L98 28L14 40L10 26Z" fill="#FEF3C7" stroke="#07080A" strokeWidth="5" strokeLinejoin="round" />
            <path d="M26 24L36 36M50 20L60 32M74 16L84 28" stroke="#07080A" strokeWidth="5" strokeLinecap="round" />
            <path d="M44 45L68 58L44 71V45Z" fill="#9EFF00" stroke="#07080A" strokeWidth="4" strokeLinejoin="round" />
          </svg>
        </div>

        {/* 5. Mini InkFrame Vector Puppet Sticker (lower-left) */}
        <div
          style={stickerShift(15)}
          className="intro-sticker-float absolute bottom-[14%] left-[4%] [animation-delay:1.1s] transition-transform duration-200 ease-out"
        >
          <svg width="96" height="104" viewBox="0 0 96 104" fill="none" className="-rotate-8 drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)]">
            <path d="M26 52C26 42 70 42 70 52V84C70 92 26 92 26 84V52Z" fill="#FB7185" stroke="#07080A" strokeWidth="5" />
            <circle cx="48" cy="34" r="24" fill="#FDE2C8" stroke="#07080A" strokeWidth="5" />
            <path d="M24 30C26 12 72 10 72 30C62 21 36 21 24 30Z" fill="#1E293B" stroke="#07080A" strokeWidth="4" strokeLinejoin="round" />
            <circle cx="40" cy="35" r="4" fill="#07080A" />
            <circle cx="56" cy="35" r="4" fill="#07080A" />
            <path d="M42 45C46 49 52 49 55 45" stroke="#07080A" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        </div>

        {/* 6. Doodle Squiggle (lower-right) */}
        <div
          style={stickerShift(-15)}
          className="intro-sticker-float absolute bottom-[18%] right-[4%] [animation-delay:2.6s] transition-transform duration-200 ease-out"
        >
          <svg width="112" height="72" viewBox="0 0 112 72" fill="none" className="rotate-12">
            <path
              d="M8 50C20 12 36 12 42 44C48 64 62 12 74 36C84 56 96 20 105 28"
              stroke="#2DD4BF"
              strokeWidth="9"
              strokeLinecap="round"
            />
            <path
              d="M8 50C20 12 36 12 42 44C48 64 62 12 74 36C84 56 96 20 105 28"
              stroke="#07080A"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      {/* Minimal Top Bar */}
      <header className="relative z-20 mx-auto flex max-w-6xl items-center justify-between px-5 pt-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#07080A] bg-[#9EFF00] text-[#07080A] shadow-[3px_3px_0px_#000]">
            <Wand2 className="h-4 w-4 stroke-[2.5]" />
          </span>
          <span className="font-display text-lg font-extrabold tracking-tight text-white">
            InkFrame Studio
          </span>
        </div>

        <button
          type="button"
          onClick={onEnterStudio}
          className="cursor-pointer rounded-full border border-white/20 bg-[#12151C]/90 px-4 py-1.5 text-xs font-semibold text-white/90 transition hover:border-[#9EFF00] hover:text-[#9EFF00] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9EFF00]"
        >
          Skip Intro →
        </button>
      </header>

      {/* Main Centered Hero Stack */}
      <main className="relative z-20 mx-auto max-w-6xl px-5 pb-20 pt-8">
        <section className="flex flex-col items-center text-center">
          {/* Top-Center Live Looping 16:9 Vector Preview Card */}
          <div className="w-full max-w-[540px] rounded-[24px] border-[3px] border-[#262b38] bg-[#0e1118] p-2.5 shadow-[0_28px_70px_rgba(0,0,0,0.65)]">
            <div className="relative aspect-video w-full overflow-hidden rounded-[16px] border-2 border-[#07080A] bg-[#161a24]">
              <MiniPuppetStageCanvas
                roomId={activeDemo.roomId}
                roomName={activeDemo.roomName}
                propId={activeDemo.propId}
                pose={activeDemo.pose}
                expression={activeDemo.expression}
                callout={activeDemo.callout}
                shirtColor="#6366f1"
                hairColor="#1e293b"
                zoomScale={activeDemo.zoomScale}
                width={640}
                height={360}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-3 pt-6 text-left">
                <div>
                  <p className="font-mono text-[10px] font-bold tracking-widest text-[#9EFF00]">
                    {activeDemo.badge}
                  </p>
                  <p className="text-xs font-semibold text-white">{activeDemo.caption}</p>
                </div>
                <span className="flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 font-mono text-[10px] font-semibold text-white/90">
                  <Volume2 className="h-3 w-3 text-[#9EFF00]" />
                  60 FPS
                </span>
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-center gap-2">
              {HERO_DEMO_SCENES.map((scene, idx) => (
                <button
                  key={scene.badge}
                  type="button"
                  onClick={() => setHeroDemoIdx(idx)}
                  aria-label={`Preview demo scene ${idx + 1}: ${scene.badge}`}
                  className={`h-2 cursor-pointer rounded-full transition-all focus-visible:outline-2 focus-visible:outline-[#9EFF00] ${
                    heroDemoIdx === idx ? 'w-8 bg-[#9EFF00]' : 'w-2.5 bg-white/25 hover:bg-white/45'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Giant Bold Condensed Uppercase Lime Headline */}
          <h1 className="mt-8 font-[family-name:var(--font-condensed)] text-[clamp(3.4rem,9vw,6.8rem)] font-black uppercase leading-[0.88] tracking-[-0.02em] text-[#9EFF00] drop-shadow-[0_10px_28px_rgba(158,255,0,0.16)]">
            ANIMATE IN MINUTES.
            <br />
            STORYTELL FOREVER.
          </h1>

          <p className="mt-5 max-w-xl text-base font-medium text-[#cbd5e1] sm:text-lg">
            Your free 2D animation studio for viral storytime videos.
          </p>

          {/* Snappy Spring-Press Pill CTA */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onEnterStudio}
              className="group flex cursor-pointer items-center gap-2.5 rounded-full border-[3px] border-[#07080A] bg-[#9EFF00] px-8 py-4 font-display text-base font-extrabold text-[#07080A] shadow-[0_8px_0px_#4d7c0f,0_20px_40px_rgba(158,255,0,0.22)] transition-transform duration-150 ease-out hover:-translate-y-0.5 active:translate-y-0.5 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#9EFF00]"
            >
              Ready, set, go!
              <ArrowRight className="h-5 w-5 stroke-[2.5] transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>
        </section>

        {/* Fanned Interactive "SHOWCASE" Carousel */}
        <section aria-labelledby="intro-showcase-heading" className="relative mt-24">
          <div className="relative flex flex-col items-center">
            <h2
              id="intro-showcase-heading"
              className="pointer-events-none select-none font-[family-name:var(--font-condensed)] text-[clamp(4rem,13vw,9.5rem)] font-black uppercase leading-none tracking-tight text-white/[0.08]"
            >
              SHOWCASE
            </h2>

            {/* Tilted Horizontal Fan */}
            <div className="-mt-8 grid w-full max-w-5xl grid-cols-2 gap-3 sm:grid-cols-3 lg:flex lg:items-center lg:justify-center lg:gap-0 lg:px-4">
              {SHOWCASE_PRESETS.map((preset, idx) => {
                const isSelected = idx === activeCardIdx;
                const t = cardTransforms[idx];
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setActiveCardIdx(idx)}
                    aria-pressed={isSelected}
                    style={{
                      borderColor: preset.borderColor,
                      backgroundColor: preset.bgTint,
                      zIndex: t.zIndex,
                      transform:
                        prefersReducedMotion || window.innerWidth < 1024
                          ? undefined
                          : `translate(${t.translateX}px, ${t.translateY}px) rotate(${t.rotate}deg) scale(${t.scale})`,
                    }}
                    className={`group relative cursor-pointer overflow-hidden rounded-2xl border-[3px] p-2 text-left transition-all duration-300 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9EFF00] lg:-mx-3 lg:w-[218px] ${
                      isSelected
                        ? 'shadow-[0_24px_45px_rgba(0,0,0,0.75)] ring-2 ring-white/30'
                        : 'opacity-85 hover:opacity-100'
                    }`}
                  >
                    <div className="aspect-video w-full overflow-hidden rounded-xl border border-black/40 bg-[#0c0e13]">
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
                    <div className="mt-2 px-1 pb-1">
                      <p className="line-clamp-1 font-display text-xs font-bold text-white">
                        {preset.title}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-white/70">
                        {preset.durationLabel}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Spotlight Details + Preview & Remix in Studio */}
            <div
              style={{ borderColor: selectedPreset.borderColor }}
              className="mt-10 grid w-full max-w-4xl grid-cols-1 items-center gap-5 rounded-3xl border-[3px] bg-[#10131a]/95 p-5 shadow-2xl md:grid-cols-12"
            >
              <div className="aspect-video w-full overflow-hidden rounded-2xl border-2 border-[#07080A] bg-[#0b0d12] md:col-span-6">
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
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-white/75">
                  <span style={{ color: selectedPreset.borderColor }}>{selectedPreset.tagline}</span>
                  <span>·</span>
                  <span>Hero: {selectedPreset.heroName}</span>
                </div>
                <h3 className="font-display text-xl font-extrabold leading-tight text-white">
                  {selectedPreset.title}
                </h3>
                <p className="text-xs leading-relaxed text-[#b5becf]">
                  {selectedPreset.prompt}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setPreviewBoosting((prev) => !prev)}
                    className="flex cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-[#181c26] px-4 py-2 text-xs font-bold text-white transition hover:border-white/60 active:scale-[0.96]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current text-[#9EFF00]" />
                    {previewBoosting ? 'Normal Framing' : 'Preview Zoom Cut'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemixPreset(selectedPreset)}
                    className="flex cursor-pointer items-center gap-1.5 rounded-full bg-[#9EFF00] px-5 py-2 text-xs font-extrabold text-[#07080A] transition hover:brightness-105 active:scale-[0.96]"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Remix in Studio
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Behind the Scenes Framed Workflow Card */}
        <section aria-labelledby="behind-scenes-heading" className="mx-auto mt-24 max-w-5xl">
          <div className="rounded-3xl border-[2px] border-[#262b38] bg-[#0e1118]/95 p-6 shadow-xl sm:p-8">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#9EFF00]">
                  BEHIND THE SCENES
                </p>
                <h2
                  id="behind-scenes-heading"
                  className="mt-1 font-[family-name:var(--font-condensed)] text-4xl font-black uppercase tracking-tight text-white sm:text-5xl"
                >
                  FROM PROMPT TO FULL EPISODE
                </h2>
              </div>
              <span className="font-mono text-xs text-white/60">
                SCRIPT → POSES → PROPS → MP4 EXPORT
              </span>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_PILLARS.map((item) => (
                <div
                  key={item.step}
                  className="rounded-2xl border border-white/10 bg-[#131722] p-4"
                >
                  <span
                    style={{ color: item.accent }}
                    className="font-mono text-xs font-bold tracking-widest"
                  >
                    STEP {item.step}
                  </span>
                  <h3 className="mt-1.5 font-display text-sm font-bold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#9aa4b8]">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Expandable FAQ Accordion */}
        <section aria-labelledby="faq-heading" className="mx-auto mt-20 max-w-3xl">
          <h2
            id="faq-heading"
            className="text-center font-[family-name:var(--font-condensed)] text-4xl font-black uppercase tracking-tight text-white sm:text-5xl"
          >
            QUESTIONS?
          </h2>

          <div className="mt-6 divide-y divide-white/10 overflow-hidden rounded-2xl border border-[#262b38] bg-[#0e1118]/95">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:outline-[#9EFF00]"
                  >
                    <span className="font-display text-sm font-bold text-white sm:text-base">
                      {item.q}
                    </span>
                    <Plus
                      className={`h-5 w-5 shrink-0 text-[#9EFF00] transition-transform duration-200 ${
                        isOpen ? 'rotate-45' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 text-xs leading-relaxed text-[#b5becf] sm:text-sm">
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
