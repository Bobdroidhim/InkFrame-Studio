import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import {
  ArrowRight,
  ChevronRight,
  Clapperboard,
  Pause,
  Play,
  Plus,
} from 'lucide-react';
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

gsap.registerPlugin(ScrollTrigger);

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

const SHOWCASE_PRESETS: IntroShowcasePreset[] = [
  {
    id: 'floating-lies',
    title: 'Vector Storytime',
    styleLabel: 'Multi-Character Cast · 7 Cuts',
    prompt: 'What if every lie you told floated in bright block letters over your head in class?',
    heroName: 'Kai',
    durationLabel: '1m · 12 beats',
    tagline: 'School Hallway · Two-shot banter & punchy callouts',
    borderColor: 'rgba(255,255,255,0.12)',
    bgTint: '#0B0B0D',
    roomId: 'hallway-school',
    roomName: 'Main Hallway',
    propId: 'chalkboard',
    callout: 'CAUGHT IN 4K',
    framing: 'close-up',
    pose: 'shocked',
    expression: 'shocked',
    shirtColor: '#0071E3',
    hairColor: '#1e293b',
  },
  {
    id: 'oops-principal',
    title: 'Anime Cutout',
    styleLabel: 'Dynamic Camera · Ink Polish',
    prompt: 'What if a clerical glitch made you principal for one chaotic Friday?',
    heroName: 'Mina',
    durationLabel: '3m · 18 beats',
    tagline: 'Principal Office · Over-the-shoulder comic timing',
    borderColor: 'rgba(255,255,255,0.12)',
    bgTint: '#0B0B0D',
    roomId: 'hallway-school',
    roomName: 'Main Hallway',
    propId: 'megaphone',
    callout: 'PLOT TWIST',
    framing: 'over-the-shoulder',
    pose: 'pointing',
    expression: 'laughing',
    shirtColor: '#e11d48',
    hairColor: '#1e293b',
  },
  {
    id: 'no-sleep',
    title: 'Explainer Mode',
    styleLabel: 'Prop Overlays · Rapid Pacing',
    prompt: 'What if everyone who fell asleep vanished until sunrise, so you survived on espresso?',
    heroName: 'Leo',
    durationLabel: '5m · 28 beats',
    tagline: 'Creator Room · Timed callout cards & props',
    borderColor: 'rgba(255,255,255,0.12)',
    bgTint: '#0B0B0D',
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
    title: 'Custom Art',
    styleLabel: 'Chroma Cutout · Bring PNGs',
    prompt: 'What if your first day at a startup accidentally wired $10,000 to a pigeon shelter?',
    heroName: 'Kai',
    durationLabel: '10m · 54 beats',
    tagline: 'Downtown Street · Drop transparent PNGs on timeline',
    borderColor: 'rgba(255,255,255,0.12)',
    bgTint: '#0B0B0D',
    roomId: 'city-street',
    roomName: 'Downtown Street',
    propId: 'briefcase',
    callout: 'WAIT WHAT',
    framing: 'wide',
    pose: 'walking',
    expression: 'angry',
    shirtColor: '#10b981',
    hairColor: '#0f172a',
  },
];

interface DesignFeature {
  id: string;
  label: string;
  headline: string;
  summary: string;
  roomId: string;
  propId: string;
  framing: 'two-shot' | 'close-up' | 'over-the-shoulder' | 'low-angle' | 'prop-insert';
  callout: string;
  dualCast: boolean;
}

const DESIGN_FEATURES: DesignFeature[] = [
  {
    id: 'character-chroma',
    label: 'Character Maker & Chroma Key',
    headline: 'Thick black ink outlines, solid flat fills, 1-click pose swaps.',
    summary:
      'Swap between Talking, Shocked, Angry, and Pointing poses in one click. Mix rigged 2D vector puppets with your own transparent PNGs or green-screen cutouts using the live Chroma Tolerance slider.',
    roomId: 'city-street',
    propId: 'laptop',
    framing: 'two-shot',
    callout: 'POSE + CHROMA KEY',
    dualCast: true,
  },
  {
    id: 'auto-studio',
    label: '3-Step Auto-Studio',
    headline: 'No animation skills required — script to timeline in one click.',
    summary:
      'Step 1: pick a style and type any story idea. Step 2: choose a free device voice, record mic, or upload MP3. Step 3: press Generate Video Now to build chapters, cast blocking, rooms, and subtitles automatically.',
    roomId: 'hallway-school',
    propId: 'note',
    framing: 'over-the-shoulder',
    callout: 'GENERATE VIDEO NOW',
    dualCast: true,
  },
  {
    id: 'timeline-shortcuts',
    label: 'Timeline Editing & Shortcuts',
    headline: 'Multi-track playback with 7 automatic camera cuts and lip-sync.',
    summary:
      'Hit Play to watch mouth-flap lip-sync track your narration while listeners blink and react. Press Space to play or pause, ArrowLeft / ArrowRight to scrub ±2 seconds, and Shift + Arrows to jump between scenes.',
    roomId: 'bedroom-hq',
    propId: 'megaphone',
    framing: 'close-up',
    callout: 'SPACE · ARROWS',
    dualCast: true,
  },
  {
    id: 'local-exports',
    label: '100% Local Exports: PNG / ZIP / SRT / MP4',
    headline: 'Ready for YouTube with zero cloud queues or billing.',
    summary:
      'Click Export Video in the top bar to render crisp 60 fps MP4 or WebM right inside your browser alongside a YouTube Thumbnail PNG, storyboard Asset Pack ZIP, and timed .srt captions file.',
    roomId: 'exam-room',
    propId: 'trophy',
    framing: 'prop-insert',
    callout: 'MP4 · SRT · ZIP · PNG',
    dualCast: false,
  },
];

const MODE_TABS = [
  {
    id: 'offline',
    label: 'Offline Mode',
    title: 'Free · No keys needed. Start right away.',
    body: 'Runs completely inside your browser with zero accounts and zero rate limits — everything you need to draft, animate, voice, and export finished videos.',
    bullets: [
      'Built-in 2D avatar & puppet maker with crisp ink outlines',
      'Clean vector rooms & starter art matched to your story',
      'Ready-made story blueprints with unique non-repeating beats',
      'Device voice, studio mic recorder, or custom MP3 upload',
      '100% local 60 fps MP4, PNG thumbnail, ZIP, and SRT export',
    ],
    badge: 'Free · No Keys Needed',
  },
  {
    id: 'api',
    label: 'API Key Mode',
    title: 'Free Tier · Private in browser.',
    body: 'Connect your own free Google Gemini or OpenRouter key to direct original multi-character scripts and story-matched scenes. Keys stay strictly inside your browser.',
    bullets: [
      'Custom Gemini & OpenRouter :free scripts (z-ai/glm-5.3:free, google/gemma-4-31b-it:free, openrouter/free)',
      'Deduplicated animated rooms & story-matched SVG props',
      '7 automatic camera framing cuts (wide, two-shot, medium, close-up, OTS, low-angle, prop-insert)',
      '1-click Test Key & Model verification built into API Vault',
      'Optional OpenAI MP3 voiceover for downloadable studio narration',
    ],
    badge: 'Free Tier · Private in Browser',
  },
  {
    id: 'voice',
    label: 'Your Own Voice',
    title: 'Studio-clean audio baked directly into MP4.',
    body: 'Record right inside the studio or upload your own MP3 commentary track with automatic Web Audio cleanup and phoneme lip-sync locked directly to your timeline.',
    bullets: [
      'Built-in Web Audio mic recorder with high-pass filter & compression',
      'Upload per-scene or full-length MP3 narration tracks',
      'Natural browser voice picker with Preview Voice, Speed & Warmth controls',
    ],
    badge: 'Mic · MP3 · Device Voice',
  },
] as const;

const FAQS = [
  {
    q: 'Is InkFrame Studio really free to run without paid video APIs?',
    a: 'Yes. Rendering, puppet animation, voice timing, chroma keying, and MP4/WebM/PNG/ZIP/SRT export run 100% inside your browser. You can work completely offline or pair a free Gemini or OpenRouter :free key.',
  },
  {
    q: 'Which free OpenRouter models are supported out of the box?',
    a: 'OpenRouter defaults to z-ai/glm-5.3:free, includes google/gemma-4-31b-it:free as a ready picker option, automatically falls back to openrouter/free on congestion, and supports custom model IDs.',
  },
  {
    q: 'How do characters stop talking over each other in Vector Puppet Mode?',
    a: 'Each beat designates a single active speaker with phoneme mouth animation and dialogue arm gestures while silent listeners keep closed mouths, track the speaker with eye gaze, and react naturally.',
  },
  {
    q: 'Can I bring my own hand-drawn characters or green-screen cutouts?',
    a: 'Yes. Upload PNG sprites or green-screen images per character/scene and tune the live Chroma Tolerance slider in the Inspector to isolate crisp cutouts over any backdrop.',
  },
  {
    q: 'Where are my projects and API keys stored?',
    a: 'Everything stays stored locally in your browser (IndexedDB and localStorage), with optional project JSON export/import backups whenever you want portable archives.',
  },
];

interface StageCanvasProps {
  roomId: string;
  roomName: string;
  propId: string;
  pose: VectorCharacterPose;
  expression: ExpressionId;
  shirtColor: string;
  hairColor: string;
  callout?: string;
  dualCast?: boolean;
  framing?: string;
  paused?: boolean;
  className?: string;
}

function RiggedStageCanvas({
  roomId,
  roomName,
  propId,
  pose,
  expression,
  shirtColor,
  hairColor,
  callout,
  dualCast = false,
  framing = 'medium',
  paused = false,
  className = '',
}: StageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgUrl = useMemo(() => svgMarkupToDataUrl(generateSafeVectorRoomSvg(roomId, roomName)), [roomId, roomName]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bgImg = new Image();
    let bgLoaded = false;
    bgImg.onload = () => {
      bgLoaded = true;
    };
    bgImg.src = bgUrl;

    const heroMember: VectorCastMember = {
      id: 'hero',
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
    const partnerMember: VectorCastMember = {
      id: 'friend',
      name: 'Mina',
      role: 'friend',
      skinColor: '#f9d5b7',
      hairColor: '#7c2d12',
      hairStyle: 'ponytail',
      shirtColor: '#10b981',
      pantsColor: '#334155',
      shoeColor: '#f8fafc',
      accessory: 'glasses',
      eyeStyle: 'soft',
      outlineColor: '#111319',
    };

    let rafId = 0;
    const startMs = performance.now();

    const drawFrame = (nowMs: number) => {
      const elapsed = paused ? 0.65 : (nowMs - startMs) / 1000;
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      if (bgLoaded) {
        ctx.drawImage(bgImg, 0, 0, W, H);
      } else {
        ctx.fillStyle = '#0B0B0D';
        ctx.fillRect(0, 0, W, H);
      }

      if (framing === 'close-up' || framing === 'prop-insert') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
        ctx.fillRect(0, 0, W, H);
      }

      if (propId && propId !== 'none') {
        drawVectorPropOverlay(ctx, propId, W, H, elapsed, !paused, dualCast ? 24 : 0);
      }

      const heroScale = framing === 'close-up' ? 1.28 : framing === 'wide' ? 0.88 : 1.02;
      drawGeometricVectorPuppet(
        ctx,
        {
          castId: 'hero',
          pose,
          xPercent: dualCast ? -15 : propId !== 'none' ? -12 : 0,
          yOffsetPercent: framing === 'close-up' ? 14 : 0,
          scale: heroScale,
          flip: false,
          talking: true,
          expression,
          lookAt: dualCast ? 'right' : propId !== 'none' ? 'prop' : 'center',
        },
        heroMember,
        W,
        H,
        elapsed,
        !paused,
        { lipSync: true, speakerXPercent: dualCast ? -15 : -12, propAnchorXPercent: 24 }
      );

      if (dualCast) {
        drawGeometricVectorPuppet(
          ctx,
          {
            castId: 'friend',
            pose: 'standing',
            xPercent: 18,
            yOffsetPercent: framing === 'over-the-shoulder' ? 8 : 0,
            scale: framing === 'over-the-shoulder' ? 1.12 : 0.96,
            flip: true,
            talking: false,
            expression: 'neutral',
            lookAt: 'speaker',
          },
          partnerMember,
          W,
          H,
          elapsed,
          !paused,
          { lipSync: false, speakerXPercent: -15, propAnchorXPercent: 24 }
        );
      }

      if (callout) {
        ctx.save();
        ctx.font = '700 18px "Inter", -apple-system, sans-serif';
        const padX = 16;
        const tw = ctx.measureText(callout).width;
        const bw = tw + padX * 2;
        const bx = W - bw - 24;
        const by = 22;
        ctx.fillStyle = 'rgba(11, 11, 13, 0.86)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 34, 999);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F5F5F7';
        ctx.textBaseline = 'middle';
        ctx.fillText(callout, bx + padX, by + 17.5);
        ctx.restore();
      }

      if (!paused) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(performance.now());
    if (!paused) {
      rafId = window.requestAnimationFrame(drawFrame);
    }
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [bgUrl, callout, dualCast, expression, framing, hairColor, paused, pose, propId, shirtColor]);

  return (
    <canvas
      ref={canvasRef}
      width={640}
      height={360}
      className={`block h-full w-full object-cover ${className}`}
    />
  );
}

export function IntroLandingScreen({
  onEnterStudio,
  onRemixPreset,
}: IntroLandingScreenProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const heroTriggerRef = useRef<HTMLDivElement | null>(null);
  const heroStageRef = useRef<HTMLDivElement | null>(null);
  const heroDockRef = useRef<HTMLDivElement | null>(null);
  const carouselTrackRef = useRef<HTMLDivElement | null>(null);

  const [heroSceneIdx, setHeroSceneIdx] = useState(0);
  const [activeSlide, setActiveSlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [activeFeatureId, setActiveFeatureId] = useState<string>(DESIGN_FEATURES[0].id);
  const [modeTab, setModeTab] = useState<'offline' | 'api' | 'voice'>('offline');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Subtle hero stage beat rotation so the centerpiece stage stays alive
  useEffect(() => {
    if (prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setHeroSceneIdx((prev) => (prev + 1) % 3);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [prefersReducedMotion]);

  // Carousel auto-advance when unpaused
  useEffect(() => {
    if (carouselPaused || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % SHOWCASE_PRESETS.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [carouselPaused, prefersReducedMotion]);

  // Sync horizontal track scroll cleanly when slide changes
  useEffect(() => {
    const track = carouselTrackRef.current;
    if (!track) return;
    const cards = track.querySelectorAll<HTMLElement>('[data-carousel-card="true"]');
    const targetCard = cards[activeSlide];
    if (targetCard) {
      const offset = targetCard.offsetLeft - track.offsetLeft;
      track.scrollTo({ left: offset, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    }
  }, [activeSlide, prefersReducedMotion]);

  // Single-loop Lenis + GSAP ScrollTrigger engine with full prefers-reduced-motion fallback
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reduced = mq.matches;
    setPrefersReducedMotion(reduced);
    if (reduced) return;

    const lenis = new Lenis({
      autoRaf: false,
      lerp: 0.085,
      smoothWheel: true,
    });
    lenisRef.current = lenis;

    lenis.on('scroll', ScrollTrigger.update);
    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    window.scrollTo(0, 0);

    const ctx = gsap.context(() => {
      if (heroTriggerRef.current && heroStageRef.current) {
        const isDesktop = window.matchMedia('(min-width: 768px)').matches;
        gsap.fromTo(
          heroStageRef.current,
          { scale: 0.94, y: 12, opacity: 0.95 },
          {
            scale: 1.04,
            y: -10,
            opacity: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: heroTriggerRef.current,
              start: 'top top',
              end: isDesktop ? '+=55%' : 'bottom top',
              scrub: true,
              pin: isDesktop,
              anticipatePin: 1,
              invalidateOnRefresh: true,
            },
          }
        );
      }

      if (heroTriggerRef.current && heroDockRef.current) {
        gsap.fromTo(
          heroDockRef.current,
          { y: 0, opacity: 1 },
          {
            y: -16,
            opacity: 0.35,
            ease: 'none',
            scrollTrigger: {
              trigger: heroTriggerRef.current,
              start: 'top+=20% top',
              end: '+=55%',
              scrub: true,
              invalidateOnRefresh: true,
            },
          }
        );
      }

      gsap.utils.toArray<HTMLElement>('[data-reveal-chapter]').forEach((el) => {
        gsap.fromTo(
          el,
          { opacity: 0.2, y: 24 },
          {
            opacity: 1,
            y: 0,
            duration: 0.55,
            ease: 'power2.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: el,
              start: 'top 92%',
              once: true,
              invalidateOnRefresh: true,
            },
          }
        );
      });
    }, rootRef);

    const refreshRaf = window.requestAnimationFrame(() => {
      ScrollTrigger.refresh();
    });

    return () => {
      window.cancelAnimationFrame(refreshRaf);
      ctx.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(el, { offset: -56 });
    } else {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const heroBeats = [
    {
      roomId: 'exam-room',
      roomName: 'Clinic Exam Room',
      propId: 'exam-table',
      pose: 'shocked' as VectorCharacterPose,
      expression: 'shocked' as ExpressionId,
      callout: 'CAMERA CUT · CLOSE-UP',
      dualCast: true,
      framing: 'two-shot',
    },
    {
      roomId: 'hallway-school',
      roomName: 'Main Hallway',
      propId: 'megaphone',
      pose: 'pointing' as VectorCharacterPose,
      expression: 'laughing' as ExpressionId,
      callout: 'SPEAKER LIP-SYNC',
      dualCast: true,
      framing: 'over-the-shoulder',
    },
    {
      roomId: 'city-street',
      roomName: 'Downtown Street',
      propId: 'briefcase',
      pose: 'walking' as VectorCharacterPose,
      expression: 'talking' as ExpressionId,
      callout: '60 FPS LOCAL MP4',
      dualCast: false,
      framing: 'wide',
    },
  ];
  const currentHeroBeat = heroBeats[heroSceneIdx];
  const activeDesignFeature =
    DESIGN_FEATURES.find((f) => f.id === activeFeatureId) || DESIGN_FEATURES[0];
  const activeModeObj =
    MODE_TABS.find((t) => t.id === modeTab) || MODE_TABS[0];

  return (
    <div
      ref={rootRef}
      className="min-h-screen w-full overflow-x-clip bg-[#000000] text-[#F5F5F7] antialiased"
    >
      {/* 1. Fixed Frosted-Glass Apple-Style Sub-Nav */}
      <header className="fixed inset-x-0 top-0 z-40 h-12 border-b border-white/[0.12] bg-black/75 backdrop-blur-xl">
        <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between px-5 sm:px-8">
          <button
            type="button"
            onClick={() => scrollToSection('chapter-overview')}
            className="flex items-center gap-2 text-[14px] font-semibold tracking-tight text-[#F5F5F7]"
          >
            <Clapperboard className="h-4 w-4 stroke-[1.5] text-[#F5F5F7]" />
            <span>InkFrame Studio</span>
          </button>

          <nav className="hidden items-center gap-7 text-[12px] font-medium text-[#86868B] md:flex">
            <button
              type="button"
              onClick={() => scrollToSection('chapter-overview')}
              className="whitespace-nowrap transition-colors duration-200 hover:text-[#F5F5F7]"
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('chapter-modes')}
              className="whitespace-nowrap transition-colors duration-200 hover:text-[#F5F5F7]"
            >
              Offline vs API
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('chapter-design')}
              className="whitespace-nowrap transition-colors duration-200 hover:text-[#F5F5F7]"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('chapter-faq')}
              className="whitespace-nowrap transition-colors duration-200 hover:text-[#F5F5F7]"
            >
              FAQ
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onEnterStudio}
              className="studio-btn whitespace-nowrap rounded-full border border-white/[0.14] bg-white/[0.06] px-3.5 py-1.5 text-[12px] font-medium text-[#F5F5F7] hover:border-white/[0.28] hover:bg-white/[0.12]"
            >
              Skip Intro
            </button>
            <button
              type="button"
              onClick={onEnterStudio}
              className="studio-btn whitespace-nowrap rounded-full bg-[#0071E3] px-4 py-1.5 text-[12px] font-medium text-white hover:bg-[#0077ED]"
            >
              Launch Studio
            </button>
          </div>
        </div>
      </header>

      {/* 2. Giant Pinned Hero Chapter (100svh Stage + Floating Bottom Glass Dock) */}
      <section
        id="chapter-overview"
        ref={heroTriggerRef}
        className="relative flex min-h-[100svh] flex-col items-center justify-between px-5 pt-[60px] pb-4 sm:px-8 sm:pt-[64px] sm:pb-5"
      >
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-[12px] font-medium tracking-wide text-[#86868B] sm:text-[13px]">
            InkFrame Studio · Free in your browser
          </p>
          <h1 className="apple-display mt-1.5 text-[36px] font-bold leading-[1.03] text-[#F5F5F7] sm:text-[52px] lg:text-[64px]">
            Storytelling, directed.
          </h1>
          <p className="mx-auto mt-2.5 max-w-[56ch] text-[14px] leading-snug text-[#86868B] sm:text-[16px]">
            Turn ideas into rigged 2D animated videos, multi-character dialogue scenes, and 60 fps MP4 exports with zero paid APIs.
          </p>
        </div>

        {/* Centerpiece Live Rigged Vector Stage */}
        <div
          ref={heroStageRef}
          className="relative my-3 w-full max-w-[min(860px,max(320px,calc((100svh-345px)*1.7778)))] will-change-transform sm:my-4"
        >
          <div className="overflow-hidden rounded-[22px] border border-white/[0.12] bg-[#0B0B0D] shadow-[0_40px_120px_-30px_rgba(0,113,227,0.22)]">
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#111114]/90 px-4 py-2 text-[11px] font-medium text-[#86868B]">
              <span>16:9 Rigged Vector Stage</span>
              <div className="flex items-center gap-2">
                {heroBeats.map((b, i) => (
                  <button
                    key={b.callout}
                    type="button"
                    onClick={() => setHeroSceneIdx(i)}
                    className={`rounded-full px-2.5 py-0.5 transition-colors duration-200 ${
                      heroSceneIdx === i
                        ? 'bg-white/[0.12] text-[#F5F5F7]'
                        : 'text-[#86868B] hover:text-[#F5F5F7]'
                    }`}
                  >
                    Scene {String(i + 1).padStart(2, '0')}
                  </button>
                ))}
              </div>
            </div>
            <div className="aspect-video w-full bg-[#0B0B0D]">
              <RiggedStageCanvas
                roomId={currentHeroBeat.roomId}
                roomName={currentHeroBeat.roomName}
                propId={currentHeroBeat.propId}
                pose={currentHeroBeat.pose}
                expression={currentHeroBeat.expression}
                shirtColor="#0071E3"
                hairColor="#1e293b"
                callout={currentHeroBeat.callout}
                dualCast={currentHeroBeat.dualCast}
                framing={currentHeroBeat.framing}
                paused={prefersReducedMotion}
              />
            </div>
          </div>
        </div>

        {/* Floating Bottom Glass Pill Dock */}
        <div
          ref={heroDockRef}
          className="inline-flex flex-wrap items-center justify-center gap-3 rounded-full border border-white/[0.12] bg-[#111114]/85 px-4 py-2 backdrop-blur-xl"
        >
          <span className="text-[12px] font-medium text-[#86868B] sm:text-[13px]">
            No credit card required · Offline or free API
          </span>
          <button
            type="button"
            onClick={onEnterStudio}
            className="studio-btn inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-5 py-1.5 text-[13px] font-medium text-white hover:bg-[#0077ED]"
          >
            <span>Launch Studio</span>
            <ArrowRight className="h-3.5 w-3.5 stroke-[1.5]" />
          </button>
        </div>
      </section>

      {/* 3. "Get the highlights." Horizontal Showcase Carousel */}
      <section
        data-reveal-chapter
        className="border-t border-white/[0.08] py-24 sm:py-32"
      >
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-[13px] font-medium text-[#86868B]">Animation Modes</p>
              <h2 className="apple-display mt-2 text-[36px] font-bold leading-tight text-[#F5F5F7] sm:text-[52px]">
                Get the highlights.
              </h2>
            </div>
            <button
              type="button"
              onClick={onEnterStudio}
              className="inline-flex items-center gap-1 text-[14px] font-medium text-[#0071E3] hover:text-[#2997ff]"
            >
              <span>Explore in Editor</span>
              <ChevronRight className="h-4 w-4 stroke-[1.5]" />
            </button>
          </div>

          <div
            ref={carouselTrackRef}
            className="mt-12 flex snap-x snap-mandatory gap-6 overflow-x-auto pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {SHOWCASE_PRESETS.map((preset, idx) => {
              const isActive = activeSlide === idx;
              return (
                <article
                  key={preset.id}
                  data-carousel-card="true"
                  onClick={() => setActiveSlide(idx)}
                  className={`w-[86vw] max-w-[540px] shrink-0 snap-start rounded-[24px] border bg-[#0B0B0D] p-5 transition-colors duration-200 sm:w-[500px] sm:p-6 ${
                    isActive ? 'border-white/[0.24]' : 'border-white/[0.12]'
                  }`}
                >
                  <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111114] aspect-video">
                    <RiggedStageCanvas
                      roomId={preset.roomId}
                      roomName={preset.roomName}
                      propId={preset.propId}
                      pose={preset.pose}
                      expression={preset.expression}
                      shirtColor={preset.shirtColor}
                      hairColor={preset.hairColor}
                      callout={preset.callout}
                      dualCast={idx % 2 === 0}
                      framing={preset.framing}
                      paused={carouselPaused || prefersReducedMotion}
                    />
                  </div>
                  <div className="mt-5 flex items-start justify-between gap-4">
                    <div>
                      <p className="text-[12px] font-medium text-[#86868B]">{preset.styleLabel}</p>
                      <h3 className="apple-display mt-1 text-[22px] font-semibold text-[#F5F5F7]">
                        {preset.title}
                      </h3>
                      <p className="mt-1.5 text-[14px] leading-snug text-[#86868B]">
                        {preset.tagline}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemixPreset(preset);
                      }}
                      className="studio-btn shrink-0 rounded-full border border-white/[0.14] bg-[#111114] px-3.5 py-1.5 text-[12px] font-medium text-[#F5F5F7] hover:border-white/[0.28] hover:bg-white/[0.08]"
                    >
                      Load Look
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Floating Translucent Pill Control Bar (Dots + Pause/Play) */}
          <div className="mt-6 flex justify-center">
            <div className="inline-flex items-center gap-4 rounded-full border border-white/[0.12] bg-[#111114]/90 px-4 py-2 backdrop-blur-xl">
              <div className="flex items-center gap-2">
                {SHOWCASE_PRESETS.map((preset, idx) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-label={`View ${preset.title}`}
                    onClick={() => setActiveSlide(idx)}
                    className={`h-2 rounded-full transition-all duration-200 ${
                      activeSlide === idx
                        ? 'w-7 bg-[#F5F5F7]'
                        : 'w-2 bg-white/[0.26] hover:bg-white/[0.45]'
                    }`}
                  />
                ))}
              </div>
              <span className="h-4 w-px bg-white/[0.12]" />
              <button
                type="button"
                aria-label={carouselPaused ? 'Play showcase reel' : 'Pause showcase reel'}
                onClick={() => setCarouselPaused((prev) => !prev)}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.08] text-[#F5F5F7] transition-colors hover:bg-white/[0.16]"
              >
                {carouselPaused ? (
                  <Play className="h-3.5 w-3.5 stroke-[1.5]" />
                ) : (
                  <Pause className="h-3.5 w-3.5 stroke-[1.5]" />
                )}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. "Design · Everything to see here." Interactive + Accordion Reveal */}
      <section
        id="chapter-design"
        data-reveal-chapter
        className="border-t border-white/[0.08] bg-[#0B0B0D]/60 py-24 sm:py-32"
      >
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-[13px] font-medium text-[#86868B]">Design</p>
            <h2 className="apple-display mt-2 text-[36px] font-bold leading-tight text-[#F5F5F7] sm:text-[52px]">
              Everything to see here.
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Left Pill Accordions with Rotating + */}
            <div className="space-y-3 lg:col-span-5">
              {DESIGN_FEATURES.map((feat) => {
                const isOpen = feat.id === activeFeatureId;
                return (
                  <div
                    key={feat.id}
                    className={`rounded-2xl border transition-all duration-200 ${
                      isOpen
                        ? 'border-white/[0.22] bg-[#111114]'
                        : 'border-white/[0.1] bg-[#111114]/65 hover:border-white/[0.18]'
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setActiveFeatureId(feat.id)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                    >
                      <span className="text-[15px] font-semibold text-[#F5F5F7]">
                        {feat.label}
                      </span>
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/[0.16] transition-transform duration-200 ${
                          isOpen ? 'rotate-45 bg-[#F5F5F7] text-[#000000]' : 'text-[#F5F5F7]'
                        }`}
                      >
                        <Plus className="h-3.5 w-3.5 stroke-[1.5]" />
                      </span>
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-5 text-[14px] leading-relaxed text-[#86868B]">
                        <p className="font-medium text-[#F5F5F7]/90">{feat.headline}</p>
                        <p className="mt-1.5">{feat.summary}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Right Live Crossfading Feature Stage */}
            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-[26px] border border-white/[0.12] bg-[#111114] p-4 sm:p-5">
                <div className="aspect-video overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0B0B0D]">
                  <RiggedStageCanvas
                    key={activeDesignFeature.id}
                    roomId={activeDesignFeature.roomId}
                    roomName={activeDesignFeature.label}
                    propId={activeDesignFeature.propId}
                    pose={
                      activeDesignFeature.id === 'character-chroma'
                        ? 'pointing'
                        : activeDesignFeature.id === 'auto-studio'
                        ? 'standing'
                        : activeDesignFeature.id === 'timeline-shortcuts'
                        ? 'walking'
                        : 'shocked'
                    }
                    expression={
                      activeDesignFeature.id === 'local-exports'
                        ? 'laughing'
                        : activeDesignFeature.id === 'timeline-shortcuts'
                        ? 'talking'
                        : 'pointing'
                    }
                    shirtColor="#0071E3"
                    hairColor="#1e293b"
                    callout={activeDesignFeature.callout}
                    dualCast={activeDesignFeature.dualCast}
                    framing={activeDesignFeature.framing}
                    paused={prefersReducedMotion}
                  />
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 px-1 text-[13px] text-[#86868B]">
                  <span>{activeDesignFeature.label}</span>
                  <span>Live 60 fps canvas preview</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Giant 3-Column Apple Stat Strip */}
      <section
        id="chapter-compare"
        data-reveal-chapter
        className="border-y border-white/[0.12] bg-[#000000] py-20 sm:py-24"
      >
        <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-5 text-center sm:grid-cols-3 sm:gap-8 sm:px-8">
          <div className="sm:border-r sm:border-white/[0.1] sm:pr-6">
            <div className="apple-display text-[56px] font-bold leading-none text-[#F5F5F7] sm:text-[72px]">
              0
            </div>
            <p className="mt-3 text-[14px] font-medium text-[#86868B]">
              Paid APIs required
            </p>
          </div>
          <div className="sm:border-r sm:border-white/[0.1] sm:pr-6">
            <div className="apple-display text-[56px] font-bold leading-none text-[#F5F5F7] sm:text-[72px]">
              7
            </div>
            <p className="mt-3 text-[14px] font-medium text-[#86868B]">
              Automatic camera cuts
            </p>
          </div>
          <div>
            <div className="apple-display text-[56px] font-bold leading-none text-[#F5F5F7] sm:text-[72px]">
              60 fps
            </div>
            <p className="mt-3 text-[14px] font-medium text-[#86868B]">
              Local MP4 & SRT export
            </p>
          </div>
        </div>
      </section>

      {/* 6. "Offline vs. API Mode" Segmented Tab Switcher */}
      <section
        id="chapter-modes"
        data-reveal-chapter
        className="py-24 sm:py-32"
      >
        <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
          <div className="text-center">
            <p className="text-[13px] font-medium text-[#86868B]">Workflow Flexibility</p>
            <h2 className="apple-display mt-2 text-[36px] font-bold leading-tight text-[#F5F5F7] sm:text-[52px]">
              Offline vs. API Mode.
            </h2>
          </div>

          <div className="mt-10 flex justify-center">
            <div
              role="tablist"
              aria-label="Workflow modes"
              className="inline-flex flex-wrap justify-center gap-1 rounded-full border border-white/[0.12] bg-[#111114] p-1.5"
            >
              {MODE_TABS.map((tab) => {
                const selected = tab.id === modeTab;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setModeTab(tab.id)}
                    className={`rounded-full px-4 py-2 text-[13px] font-medium transition-colors duration-200 ${
                      selected
                        ? 'bg-[#F5F5F7] text-[#000000]'
                        : 'text-[#86868B] hover:text-[#F5F5F7]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 items-center gap-8 rounded-[26px] border border-white/[0.12] bg-[#0B0B0D] p-6 sm:p-10 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-6">
              <span className="inline-block rounded-full border border-white/[0.14] bg-[#111114] px-3 py-1 text-[11px] font-medium text-[#86868B]">
                {activeModeObj.badge}
              </span>
              <h3 className="apple-display text-[28px] font-bold leading-tight text-[#F5F5F7] sm:text-[34px]">
                {activeModeObj.title}
              </h3>
              <p className="text-[15px] leading-relaxed text-[#86868B]">
                {activeModeObj.body}
              </p>
              <ul className="space-y-2.5 pt-2">
                {activeModeObj.bullets.map((line) => (
                  <li
                    key={line}
                    className="flex items-start gap-2.5 text-[14px] text-[#F5F5F7]/90"
                  >
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl border border-white/[0.1] bg-[#111114] p-5">
                <div className="space-y-3">
                  {modeTab === 'offline' && (
                    <>
                      <div className="flex items-center justify-between rounded-xl border border-white/[0.1] bg-[#0B0B0D] px-4 py-3">
                        <span className="text-[13px] font-medium text-[#F5F5F7]">1. Story Blueprint Engine</span>
                        <span className="text-[12px] text-[#86868B]">Local · Instant</span>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-white/[0.1] bg-[#0B0B0D] px-4 py-3">
                        <span className="text-[13px] font-medium text-[#F5F5F7]">2. Vector Cast + Room SVG</span>
                        <span className="text-[12px] text-[#86868B]">Sanitized · IndexedDB</span>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-[#0071E3]/50 bg-[#0071E3]/10 px-4 py-3">
                        <span className="text-[13px] font-medium text-[#F5F5F7]">3. 60 fps Canvas Export</span>
                        <span className="text-[12px] text-[#0071E3]">MP4 · ZIP · SRT</span>
                      </div>
                    </>
                  )}
                  {modeTab === 'api' && (
                    <>
                      <div className="flex items-center justify-between rounded-xl border border-[#0071E3]/50 bg-[#0071E3]/10 px-4 py-3">
                        <span className="text-[13px] font-medium text-[#F5F5F7]">OpenRouter :free Models</span>
                        <span className="text-[12px] text-[#0071E3]">z-ai/glm-5.3:free</span>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-white/[0.1] bg-[#0B0B0D] px-4 py-3">
                        <span className="text-[13px] font-medium text-[#F5F5F7]">Backup & Auto-Failover</span>
                        <span className="text-[12px] text-[#86868B]">gemma-4-31b-it:free · openrouter/free</span>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-white/[0.1] bg-[#0B0B0D] px-4 py-3">
                        <span className="text-[13px] font-medium text-[#F5F5F7]">Google Gemini Free Tier</span>
                        <span className="text-[12px] text-[#86868B]">Verified via Test Key</span>
                      </div>
                    </>
                  )}
                  {modeTab === 'voice' && (
                    <>
                      <div className="flex items-center justify-between rounded-xl border border-white/[0.1] bg-[#0B0B0D] px-4 py-3">
                        <span className="text-[13px] font-medium text-[#F5F5F7]">Studio Mic Recorder</span>
                        <span className="text-[12px] text-[#86868B]">Web Audio Cleanup</span>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-white/[0.1] bg-[#0B0B0D] px-4 py-3">
                        <span className="text-[13px] font-medium text-[#F5F5F7]">MP3 Track Import</span>
                        <span className="text-[12px] text-[#86868B]">Per-Scene Audio Sync</span>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-[#0071E3]/50 bg-[#0071E3]/10 px-4 py-3">
                        <span className="text-[13px] font-medium text-[#F5F5F7]">Natural Voice Picker</span>
                        <span className="text-[12px] text-[#0071E3]">145 WPM Lip-Sync</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Clean Footer CTA + Concise FAQ Accordion */}
      <footer
        data-reveal-chapter
        className="border-t border-white/[0.12] bg-[#0B0B0D]/70 py-24 sm:py-32"
      >
        <div className="mx-auto max-w-[920px] px-5 sm:px-8">
          <div className="text-center">
            <h2 className="apple-display text-[40px] font-bold leading-tight text-[#F5F5F7] sm:text-[60px]">
              Start animating now.
            </h2>
            <p className="mx-auto mt-4 max-w-[50ch] text-[16px] text-[#86868B]">
              Open the editor to build your first scene or test your free API key in under a minute.
            </p>
            <div className="mt-8">
              <button
                type="button"
                onClick={onEnterStudio}
                className="studio-btn inline-flex items-center gap-2 rounded-full bg-[#0071E3] px-7 py-3 text-[15px] font-medium text-white hover:bg-[#0077ED]"
              >
                <span>Open Studio</span>
                <ArrowRight className="h-4 w-4 stroke-[1.5]" />
              </button>
            </div>
          </div>

          <div id="chapter-faq" className="mt-20 border-t border-white/[0.12] scroll-mt-16">
            {FAQS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="border-b border-white/[0.12]">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 py-5 text-left"
                  >
                    <span className="text-[15px] font-medium text-[#F5F5F7] sm:text-[16px]">
                      {item.q}
                    </span>
                    <Plus
                      className={`h-4 w-4 shrink-0 stroke-[1.5] text-[#86868B] transition-transform duration-200 ${
                        isOpen ? 'rotate-45 text-[#F5F5F7]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-5 text-[14px] leading-relaxed text-[#86868B]">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 text-[12px] text-[#86868B]">
            <span>InkFrame Studio</span>
            <span>Client-side 2D Animation & Storyboard Engine</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
