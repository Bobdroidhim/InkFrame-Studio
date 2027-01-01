import {
  ApiSettings,
  AssetResolutionTier,
  AvatarConfig,
  CameraMotionId,
  ExpressionId,
  HairStyle,
  HandDrawnStyleId,
  MusicTrackMoodId,
  NarratorPresetId,
  SceneMoodId,
  StoryProject,
  StudioAsset,
  TimelineScene,
  VectorCastMember,
  VectorCharacterPose,
  VectorRoomAsset,
  VectorScenePlacement,
} from '../types/studio';
import { NARRATOR_PRESETS, estimateSceneDuration } from './constants';
import {
  AutoBuildCheckpoint,
  VectorStoryBible,
  blobToDataUrl,
  clearAutoBuildCheckpoint,
  putCachedMedia,
  saveAutoBuildCheckpoint,
} from './indexedDb';
import {
  generateOpenAITTS,
  generateTextWithProvider,
} from './providers';

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Build paused or cancelled.'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new Error('Build paused or cancelled.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
import {
  createDefaultVectorCast,
  generateSafeVectorPropSvg,
  generateSafeVectorRoomSvg,
  sanitizeSvgMarkup,
  svgMarkupToDataUrl,
} from './vectorPuppetEngine';

export interface VectorDirectorCallbacks {
  onStepState?: (stepIndex: 0 | 1 | 2 | 3 | 4, status: 'idle' | 'running' | 'done' | 'error', detail: string) => void;
  onProgress?: (info: {
    stepIndex: 0 | 1 | 2 | 3 | 4;
    overallPercent: number;
    currentItemLabel: string;
    etaSeconds: number | null;
  }) => void;
  onCheckpointSaved?: (checkpoint: AutoBuildCheckpoint) => void;
  onRoomsReady?: (rooms: VectorRoomAsset[]) => void;
}

const VALID_POSES: VectorCharacterPose[] = [
  'standing',
  'sitting',
  'lying-down',
  'pointing',
  'shocked',
  'walking',
  'low-angle-feet',
];

const VALID_FRAMING: Array<'wide' | 'medium' | 'close-up' | 'low-angle'> = [
  'wide',
  'medium',
  'close-up',
  'low-angle',
];

const VALID_CAMERAS: CameraMotionId[] = [
  'zoom-in',
  'pull-out',
  'crash-zoom',
  'pan-left',
  'pan-right',
  'shake',
  'static',
];

const VALID_EXPRESSIONS: ExpressionId[] = [
  'talking',
  'shocked',
  'angry',
  'sad',
  'pointing',
  'laughing',
  'neutral',
];

const VALID_SFX: Array<'whoosh' | 'boom' | 'rain' | 'spark' | 'none'> = [
  'whoosh',
  'boom',
  'rain',
  'spark',
  'none',
];

function computeVectorSceneCount(lengthMinutes: number): number {
  const m = Math.max(1, Math.min(180, Math.round(lengthMinutes || 1)));
  if (m <= 1) return 12;
  if (m <= 3) return 18;
  if (m <= 5) return 28;
  if (m <= 10) return 54;
  if (m <= 20) return 108;
  if (m <= 30) return 162;
  if (m <= 60) return 288;
  return 360;
}

function durationFrom145Wpm(narration: string): number {
  const words = narration.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(3.6, Math.round(((words / 145) * 60) * 10) / 10);
}

function normalizeHairStyle(val: string | undefined): HairStyle {
  const list: HairStyle[] = ['shaggy', 'spiky', 'curtains', 'swept', 'ponytail', 'twinbangs'];
  return list.includes(val as HairStyle) ? (val as HairStyle) : 'shaggy';
}

function mapMoodFromExpression(expr: ExpressionId, roomId: string): SceneMoodId {
  if (/night|rooftop|alley/.test(roomId)) return 'rain';
  if (expr === 'angry') return 'dramatic';
  if (expr === 'shocked') return 'dramatic';
  return 'calm';
}

/**
 * Calls the active free LLM (Gemini Flash or OpenRouter :free) with exponential backoff.
 */
async function callFreeAiWithBackoff(
  settings: ApiSettings,
  systemPrompt: string,
  userPrompt: string,
  signal?: AbortSignal,
  maxRetries = 3
): Promise<string> {
  let attempt = 0;
  let lastError: Error | null = null;
  while (attempt < maxRetries) {
    if (signal?.aborted) throw new Error('Build paused or cancelled.');
    try {
      return await generateTextWithProvider(settings, systemPrompt, userPrompt);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const msg = lastError.message.toLowerCase();
      // Try automatic fallback to openrouter/free if openrouter failed on specific free model
      if (settings.activeTextProvider === 'openrouter' && settings.openrouterTextModel !== 'openrouter/free') {
        try {
          return await generateTextWithProvider(
            { ...settings, openrouterTextModel: 'openrouter/free' },
            systemPrompt,
            userPrompt
          );
        } catch (fallbackErr) {
          lastError = fallbackErr instanceof Error ? fallbackErr : new Error(String(fallbackErr));
        }
      }
      const isTransient = /429|rate|limit|timeout|network|fetch|temporar|overloaded|503|502/.test(msg);
      if (!isTransient || attempt === maxRetries - 1) break;
      const waitMs = Math.min(12000, 1400 * Math.pow(2, attempt));
      await sleepWithAbort(waitMs, signal);
      attempt += 1;
    }
  }
  throw lastError ?? new Error('AI director request failed.');
}

function parseJsonSafe<T>(raw: string): T | null {
  try {
    const objMatch = raw.match(/\{[\s\S]*\}/);
    if (objMatch) return JSON.parse(objMatch[0]) as T;
    const arrMatch = raw.match(/\[[\s\S]*\]/);
    if (arrMatch) return JSON.parse(arrMatch[0]) as T;
  } catch {
    // ignore malformed json
  }
  return null;
}

function buildLocalVectorBible(
  prompt: string,
  heroName: string,
  lengthMinutes: number,
  avatarConfig: AvatarConfig
): VectorStoryBible {
  const cleanPrompt = prompt.trim() || 'What if every lie you told appeared floating over your head?';
  const shortTitle = cleanPrompt.length <= 120 ? cleanPrompt : `${cleanPrompt.slice(0, 110).replace(/\s+\S*$/, '')}...`;
  const lower = cleanPrompt.toLowerCase();
  const baseCast = createDefaultVectorCast(heroName, avatarConfig);

  if (/school|class|teacher|exam|student/.test(lower)) {
    baseCast[2].name = 'Mr. Sterling';
  } else if (/office|boss|job|company|billion/.test(lower)) {
    baseCast[2].name = 'Director Hale';
  }

  const rooms = [
    {
      id: 'bedroom-hq',
      name: 'Your Bedroom',
      description: 'Cozy storytime bedroom with window, posters, and bookshelf',
    },
    {
      id: 'hallway-school',
      name: 'Main Hallway',
      description: 'Bright school/building corridor with chalkboard and clock',
    },
    {
      id: 'exam-room',
      name: 'Clinic Exam Room',
      description: 'Clean white examination room with vision chart and cabinet',
    },
    {
      id: 'city-street',
      name: 'Downtown Street',
      description: 'Urban sidewalk outside under open sky and city buildings',
    },
  ];

  const actCount = lengthMinutes <= 2 ? 2 : lengthMinutes <= 10 ? 3 : lengthMinutes <= 25 ? 5 : 6;
  const actNames = [
    'The Weird Setup',
    'Everything Escalates',
    'Caught Off Guard',
    'The Risky Plan',
    'Chaos & Payoff',
    'New Normal',
  ];
  const acts = Array.from({ length: actCount }, (_, i) => ({
    actNumber: i + 1,
    title: actNames[i] || `Act ${i + 1}`,
    summary: `Act ${i + 1} escalation around "${shortTitle}"`,
  }));

  return {
    videoTitle: shortTitle,
    outline: `Second-person animated story exploring "${shortTitle}" with fast comedic & dramatic escalations.`,
    protagonistName: heroName.trim() || 'Kai',
    acts,
    cast: baseCast,
    rooms,
    usedAi: false,
  };
}

function buildLocalVectorBatch(params: {
  bible: VectorStoryBible;
  startIndex: number;
  count: number;
  totalScenes: number;
  prompt: string;
}): RawVectorSceneSpec[] {
  const { bible, startIndex, count, totalScenes, prompt } = params;
  const cleanHook = prompt.replace(/^what if\s+/i, '').replace(/[?.!]+$/, '').trim();
  const hero = bible.cast[0]?.id || 'hero';
  const friend = bible.cast[1]?.id || hero;
  const authority = bible.cast[2]?.id || hero;
  const heroName = bible.protagonistName || 'Kai';

  const gags: Array<{
    title: string;
    narration: string;
    pose: VectorCharacterPose;
    otherPose?: VectorCharacterPose;
    otherCast?: string;
    prop: string;
    framing: 'wide' | 'medium' | 'close-up' | 'low-angle';
    camera: CameraMotionId;
    expr: ExpressionId;
    callout?: string;
    sfx: 'whoosh' | 'boom' | 'rain' | 'spark' | 'none';
  }> = [
    {
      title: 'Wait—Did That Just Happen?',
      narration: `You wake up expecting a completely normal morning, until "${cleanHook}" hits your life out of nowhere.`,
      pose: 'shocked',
      otherPose: 'standing',
      otherCast: friend,
      prop: 'phone',
      framing: 'medium',
      camera: 'crash-zoom',
      expr: 'shocked',
      callout: 'WAIT WHAT?!',
      sfx: 'boom',
    },
    {
      title: 'Trying to Play It Cool',
      narration: `At first you try acting totally casual in front of ${bible.cast[1]?.name || 'your friend'}, even though your brain is spinning.`,
      pose: 'walking',
      otherPose: 'pointing',
      otherCast: friend,
      prop: 'radio-notes',
      framing: 'wide',
      camera: 'pan-right',
      expr: 'talking',
      sfx: 'whoosh',
    },
    {
      title: 'The Awkward Checkup',
      narration: `You hop onto the crinkly paper exam table hoping for a quick fix—and ${bible.cast[2]?.name || 'the expert'} just stares at the chart.`,
      pose: 'lying-down',
      otherPose: 'pointing',
      otherCast: authority,
      prop: 'exam-table',
      framing: 'medium',
      camera: 'zoom-in',
      expr: 'talking',
      callout: 'HUH?!',
      sfx: 'whoosh',
    },
    {
      title: 'Stepping Into Trouble',
      narration: `One wrong step down the corridor and every sneaker squeak echoes like a spotlight aimed directly at you, ${heroName}.`,
      pose: 'low-angle-feet',
      prop: 'note',
      framing: 'low-angle',
      camera: 'zoom-in',
      expr: 'neutral',
      sfx: 'whoosh',
    },
    {
      title: 'Building the Wild Backup Plan',
      narration: `So you grab whatever scraps are nearby and start mapping out the wildest, most absurd workaround anyone has ever tried.`,
      pose: 'pointing',
      otherPose: 'sitting',
      otherCast: friend,
      prop: 'brick-castle',
      framing: 'wide',
      camera: 'pan-left',
      expr: 'pointing',
      callout: 'GENIUS IDEA',
      sfx: 'spark',
    },
    {
      title: 'Caught Red-Handed',
      narration: `Right when you think the coast is finally clear, a glowing notification pops up on screen and ruins your poker face.`,
      pose: 'shocked',
      otherPose: 'standing',
      otherCast: authority,
      prop: 'laptop',
      framing: 'close-up',
      camera: 'shake',
      expr: 'angry',
      callout: 'BUSTED!',
      sfx: 'boom',
    },
    {
      title: 'Two Braincells Working Overtime',
      narration: `You sit down on the stool, staring at the sticky note on the desk, realizing there is zero turning back now.`,
      pose: 'sitting',
      prop: 'note',
      framing: 'medium',
      camera: 'pull-out',
      expr: 'sad',
      sfx: 'none',
    },
    {
      title: 'The Unexpected Payoff',
      narration: `Against every single odd stacked against you, the whole plan actually clicks into place right at the last second.`,
      pose: 'pointing',
      otherPose: 'shocked',
      otherCast: authority,
      prop: 'money-bag',
      framing: 'medium',
      camera: 'crash-zoom',
      expr: 'laughing',
      callout: 'IT WORKED!',
      sfx: 'spark',
    },
  ];

  const out: RawVectorSceneSpec[] = [];
  for (let i = 0; i < count; i++) {
    const globalIdx = startIndex + i;
    const isFirst = globalIdx === 0;
    const isLast = globalIdx === totalScenes - 1;
    const template = gags[(globalIdx * 3 + i) % gags.length];
    const room = bible.rooms[globalIdx % bible.rooms.length];

    let narration = template.narration;
    if (isFirst) {
      narration = `What if ${cleanHook}? On day one, you think it's a harmless joke—until everything spirals out of control.`;
    } else if (isLast) {
      narration = `By the end of it all, you finally master the chaos—and promise yourself you'll never underestimate day one again.`;
    }

    const placements: VectorScenePlacement[] = [
      {
        castId: hero,
        pose: isLast ? 'standing' : template.pose,
        xPercent: template.otherCast ? -16 : 0,
        scale: template.framing === 'low-angle' ? 1.15 : 1,
        flip: false,
        talking: true,
        expression: isLast ? 'talking' : template.expr,
      },
    ];
    if (template.otherCast && template.framing !== 'low-angle') {
      placements.push({
        castId: template.otherCast,
        pose: template.otherPose || 'standing',
        xPercent: 22,
        scale: 0.96,
        flip: true,
        talking: false,
        expression: template.expr === 'laughing' ? 'shocked' : 'talking',
      });
    }

    out.push({
      chapterTitle: isFirst
        ? 'The Day Everything Changed'
        : isLast
        ? 'The New Normal'
        : `${template.title} #${globalIdx + 1}`,
      narration,
      roomId: room.id,
      cameraFraming: template.framing,
      cameraMotion: template.camera,
      propId: template.prop,
      propLabel: template.prop.replace(/-/g, ' '),
      callout: template.callout,
      sfxCue: template.sfx,
      placements,
    });
  }
  return out;
}

interface RawVectorSceneSpec {
  chapterTitle: string;
  narration: string;
  roomId: string;
  cameraFraming?: 'wide' | 'medium' | 'close-up' | 'low-angle';
  cameraMotion?: CameraMotionId;
  propId?: string;
  propLabel?: string;
  propSvg?: string;
  callout?: string;
  sfxCue?: 'whoosh' | 'boom' | 'rain' | 'spark' | 'none';
  placements?: VectorScenePlacement[];
}

function hydrateVectorScene(
  raw: RawVectorSceneSpec,
  index: number,
  totalScenes: number,
  bible: VectorStoryBible,
  rooms: VectorRoomAsset[]
): TimelineScene {
  const narration = (raw.narration || 'You stare at the scene in front of you, wondering what comes next.').trim();
  const durationSec = durationFrom145Wpm(narration);
  const room =
    rooms.find((r) => r.id === raw.roomId) ?? rooms[index % Math.max(1, rooms.length)];
  const roomUrl = room?.dataUrl || svgMarkupToDataUrl(generateSafeVectorRoomSvg('bedroom-hq', 'Bedroom'));

  const validCastIds = new Set(bible.cast.map((c) => c.id));
  const rawPlacements = Array.isArray(raw.placements) && raw.placements.length > 0
    ? raw.placements
    : [{ castId: bible.cast[0]?.id || 'hero', pose: 'standing' as VectorCharacterPose, xPercent: 0, talking: true, expression: 'talking' as ExpressionId }];

  const placements: VectorScenePlacement[] = rawPlacements.slice(0, 3).map((p, idx) => ({
    castId: validCastIds.has(p.castId) ? p.castId : bible.cast[0]?.id || 'hero',
    pose: VALID_POSES.includes(p.pose) ? p.pose : 'standing',
    xPercent: typeof p.xPercent === 'number' ? Math.max(-34, Math.min(34, p.xPercent)) : idx === 0 ? -14 : 20,
    yOffsetPercent: typeof p.yOffsetPercent === 'number' ? p.yOffsetPercent : 0,
    scale: typeof p.scale === 'number' ? Math.max(0.65, Math.min(1.3, p.scale)) : 1,
    flip: Boolean(p.flip ?? idx > 0),
    talking: p.talking !== undefined ? Boolean(p.talking) : idx === 0,
    expression: VALID_EXPRESSIONS.includes(p.expression as ExpressionId) ? p.expression : 'talking',
    armAngleDeg: p.armAngleDeg,
    headTiltDeg: p.headTiltDeg,
  }));

  const primaryExpr = placements[0]?.expression || 'talking';
  const framing = VALID_FRAMING.includes(raw.cameraFraming as 'wide' | 'medium' | 'close-up' | 'low-angle')
    ? raw.cameraFraming!
    : placements[0]?.pose === 'low-angle-feet'
    ? 'low-angle'
    : 'medium';
  const camMotion = VALID_CAMERAS.includes(raw.cameraMotion as CameraMotionId)
    ? raw.cameraMotion!
    : 'zoom-in';
  const sfxCue = VALID_SFX.includes(raw.sfxCue as 'whoosh' | 'boom' | 'rain' | 'spark' | 'none')
    ? raw.sfxCue!
    : 'whoosh';

  const propId = (raw.propId || 'none').trim().toLowerCase();
  const safePropSvg = raw.propSvg
    ? sanitizeSvgMarkup(raw.propSvg, { defaultViewBox: '0 0 320 220', transparentBg: true })
    : propId !== 'none'
    ? generateSafeVectorPropSvg(propId, raw.propLabel || propId)
    : undefined;

  const actIdx = Math.min(
    Math.max(0, bible.acts.length - 1),
    Math.floor((index / Math.max(1, totalScenes)) * Math.max(1, bible.acts.length))
  );
  const act = bible.acts[actIdx];

  return {
    id: `vscene-${Date.now()}-${index}`,
    chapterNumber: index + 1,
    actNumber: act?.actNumber ?? actIdx + 1,
    chapterTitle: (raw.chapterTitle || `Beat ${index + 1}`).trim(),
    narration,
    expression: primaryExpr,
    backgroundPreset: 'suburban-street',
    backgroundUrl: roomUrl,
    spriteUrl: roomUrl,
    spriteOpenUrl: roomUrl,
    durationSec,
    cameraMotion: camMotion,
    cameraFraming: framing,
    characterX: placements[0]?.xPercent ?? 0,
    characterScale: placements[0]?.scale ?? 1,
    flipHorizontal: Boolean(placements[0]?.flip),
    lipSync: true,
    cameraNote: `${act ? `Act ${act.actNumber} · ${act.title}` : `Act ${actIdx + 1}`} · Vector Puppet (${framing})`,
    mood: mapMoodFromExpression(primaryExpr, room?.id || ''),
    transitionType:
      primaryExpr === 'shocked' ? 'flash-white' : primaryExpr === 'angry' ? 'flash-red' : 'crossfade',
    propOrCallout: raw.callout?.trim() || undefined,
    sfxCue,
    locationId: room?.id,
    renderMode: 'vector-puppet',
    useVectorArt: true,
    vectorRoomSvg: room?.svgMarkup,
    vectorPropId: propId,
    vectorPropSvg: safePropSvg,
    vectorPlacements: placements,
  };
}

export async function runVectorDirectorPipeline(params: {
  prompt: string;
  heroName: string;
  lengthMinutes: number;
  styleId: HandDrawnStyleId;
  preferredQuality: AssetResolutionTier;
  narratorPreset: NarratorPresetId;
  bgmMood: MusicTrackMoodId;
  cinematicBars: boolean;
  autoChapterCards: boolean;
  autoSpeedLines: boolean;
  autoBgmEnabled: boolean;
  autoOutroCard: boolean;
  consistentSeed: number;
  rateLimitDelayMs: number;
  avatarConfig: AvatarConfig;
  settings: ApiSettings;
  storyBase: StoryProject;
  initialCheckpoint?: AutoBuildCheckpoint | null;
  signal?: AbortSignal;
  callbacks?: VectorDirectorCallbacks;
}): Promise<{ project: StoryProject; createdAssets: StudioAsset[]; voiceMode: 'openai-tts' | 'device-fallback' }> {
  const {
    prompt,
    heroName,
    lengthMinutes,
    styleId,
    preferredQuality,
    narratorPreset,
    bgmMood,
    cinematicBars,
    autoChapterCards,
    autoSpeedLines,
    autoBgmEnabled,
    autoOutroCard,
    consistentSeed,
    rateLimitDelayMs,
    avatarConfig,
    settings,
    storyBase,
    initialCheckpoint,
    signal,
    callbacks,
  } = params;

  const totalScenes = computeVectorSceneCount(lengthMinutes);
  const BATCH_SIZE = 9; // ~8-10 scenes per API call
  const totalBatches = Math.ceil(totalScenes / BATCH_SIZE);
  const canUseAiText = !settings.freeBrowserMode && settings.activeTextProvider !== 'browser';

  const checkpoint: AutoBuildCheckpoint = initialCheckpoint
    ? { ...initialCheckpoint, visualRenderMode: 'vector-puppet' }
    : {
        id: 'active',
        prompt,
        buildMode: storyBase.autoBuildMode || 'complete-ai',
        visualRenderMode: 'vector-puppet',
        lengthMinutes,
        styleId,
        preferredQuality,
        narratorPreset,
        bgmMood,
        rateLimitDelayMs,
        consistentSeed,
        completedStep: 0,
        posePack: {},
        locationBackgrounds: {},
        audioByBeatIndex: {},
        createdAssets: [],
        vectorCompletedBatches: 0,
        vectorTotalBatches: totalBatches,
        vectorScenes: [],
        updatedAt: Date.now(),
      };

  const persistCheckpoint = async () => {
    await saveAutoBuildCheckpoint(checkpoint);
    callbacks?.onCheckpointSaved?.({ ...checkpoint });
  };

  // =========================================================================
  // STEP A: Story Bible (Outline, Hero Cast, Unique Rooms, Chapter Acts)
  // =========================================================================
  if (!checkpoint.vectorBible || checkpoint.completedStep < 1) {
    callbacks?.onStepState?.(0, 'running', 'Step A: Creating Story Bible, Cast & Rooms...');
    callbacks?.onProgress?.({
      stepIndex: 0,
      overallPercent: 6,
      currentItemLabel: canUseAiText
        ? `Step A · Directing Story Bible with ${settings.activeTextProvider}...`
        : 'Step A · Building Storytime Vector Bible...',
      etaSeconds: 8,
    });

    let bible: VectorStoryBible | null = null;
    if (canUseAiText) {
      try {
        const sys = `You are an IFNation-style storytime animation director. Return ONLY valid JSON (no markdown) matching:
{
  "videoTitle": "punchy YouTube hook title",
  "outline": "2-sentence story arc summary",
  "protagonistName": "short hero name",
  "acts": [{"actNumber":1,"title":"short act title","summary":"1-sentence summary"}],
  "cast": [
    {"id":"hero","name":"Kai","role":"hero","skinColor":"#fde2c8","hairColor":"#1e293b","hairStyle":"shaggy","shirtColor":"#6366f1","pantsColor":"#1e293b","shoeColor":"#f43f5e","accessory":"none","eyeStyle":"sharp"},
    {"id":"friend","name":"Mina","role":"friend","skinColor":"#f9d5b7","hairColor":"#7c2d12","hairStyle":"ponytail","shirtColor":"#10b981","pantsColor":"#334155","shoeColor":"#ffffff","accessory":"glasses","eyeStyle":"soft"},
    {"id":"authority","name":"Doctor Vance","role":"authority","skinColor":"#ecc5a8","hairColor":"#475569","hairStyle":"swept","shirtColor":"#f8fafc","pantsColor":"#1e293b","shoeColor":"#0f172a","accessory":"glasses","eyeStyle":"determined"}
  ],
  "rooms": [
    {"id":"bedroom-hq","name":"Bedroom","description":"flat vector bedroom description"},
    {"id":"exam-room","name":"Exam Room","description":"doctor clinic room description"}
  ]
}
Keep cast to 3-4 distinct characters and rooms to 4-6 unique reusable locations.`;
        const raw = await callFreeAiWithBackoff(
          settings,
          sys,
          `Prompt: ${prompt}\nHero name: ${heroName}\nTarget runtime: ${lengthMinutes} minutes (${totalScenes} scenes).`,
          signal
        );
        const parsed = parseJsonSafe<Partial<VectorStoryBible>>(raw);
        if (parsed && Array.isArray(parsed.rooms) && parsed.rooms.length > 0) {
          const fallbackCast = createDefaultVectorCast(
            parsed.protagonistName || heroName,
            avatarConfig
          );
          const cleanCast: VectorCastMember[] =
            Array.isArray(parsed.cast) && parsed.cast.length > 0
              ? parsed.cast.slice(0, 4).map((c, idx) => ({
                  id: (c.id || fallbackCast[idx]?.id || `cast-${idx}`).toLowerCase().replace(/[^a-z0-9_-]/g, ''),
                  name: c.name || fallbackCast[idx]?.name || `Character ${idx + 1}`,
                  role: c.role || 'friend',
                  skinColor: c.skinColor || '#fde2c8',
                  hairColor: c.hairColor || '#1e293b',
                  hairStyle: normalizeHairStyle(c.hairStyle),
                  shirtColor: c.shirtColor || '#6366f1',
                  pantsColor: c.pantsColor || '#1e293b',
                  shoeColor: c.shoeColor || '#f43f5e',
                  accessory: c.accessory || 'none',
                  eyeStyle: c.eyeStyle || 'sharp',
                  outlineColor: '#111319',
                }))
              : fallbackCast;

          bible = {
            videoTitle: String(parsed.videoTitle || prompt).slice(0, 120),
            outline: String(parsed.outline || prompt),
            protagonistName: String(parsed.protagonistName || heroName || 'Kai'),
            acts:
              Array.isArray(parsed.acts) && parsed.acts.length > 0
                ? parsed.acts
                : buildLocalVectorBible(prompt, heroName, lengthMinutes, avatarConfig).acts,
            cast: cleanCast,
            rooms: parsed.rooms.slice(0, 6).map((r, i) => ({
              id: (r.id || `room-${i + 1}`).toLowerCase().replace(/[^a-z0-9_-]/g, ''),
              name: r.name || `Room ${i + 1}`,
              description: r.description || r.name || 'Clean flat vector interior',
            })),
            usedAi: true,
          };
        }
      } catch {
        // Fall back smoothly to deterministic storytime bible
      }
    }

    checkpoint.vectorBible = bible ?? buildLocalVectorBible(prompt, heroName, lengthMinutes, avatarConfig);
    checkpoint.vectorCast = checkpoint.vectorBible.cast;
    checkpoint.completedStep = 1;
    await persistCheckpoint();
    callbacks?.onStepState?.(
      0,
      'done',
      `Bible ready · ${checkpoint.vectorBible.cast.length} cast, ${checkpoint.vectorBible.rooms.length} rooms`
    );
  }

  const bible = checkpoint.vectorBible!;

  // =========================================================================
  // STEP B: Reusable Vector Room Assets (Generated Once & Strictly Sanitized)
  // =========================================================================
  if (!checkpoint.vectorRooms || checkpoint.vectorRooms.length === 0 || checkpoint.completedStep < 2) {
    callbacks?.onStepState?.(1, 'running', `Step B: Building ${bible.rooms.length} clean SVG rooms...`);
    const builtRooms: VectorRoomAsset[] = [];

    for (let i = 0; i < bible.rooms.length; i++) {
      if (signal?.aborted) throw new Error('Build paused.');
      const r = bible.rooms[i];
      callbacks?.onProgress?.({
        stepIndex: 1,
        overallPercent: 14 + Math.round(((i + 1) / bible.rooms.length) * 14),
        currentItemLabel: `Step B · Vectorizing room "${r.name}" (${i + 1}/${bible.rooms.length})`,
        etaSeconds: Math.max(2, (bible.rooms.length - i) * 2),
      });

      let svgMarkup = generateSafeVectorRoomSvg(r.id, r.name, r.description);
      if (canUseAiText && i < 4) {
        try {
          const svgSys = `Return ONLY a clean 16:9 <svg viewBox="0 0 1280 720" xmlns="http://www.w3.org/2000/svg">...</svg> flat vector cartoon room backdrop with uniform #111319 ink outlines (stroke-width 4-6), walls, floor, windows/props. Strictly NO scripts, NO event handlers, NO foreignObject, NO external URLs.`;
          const rawSvg = await callFreeAiWithBackoff(
            settings,
            svgSys,
            `Room: ${r.name} — ${r.description}`,
            signal,
            2
          );
          const sanitized = sanitizeSvgMarkup(rawSvg, { defaultViewBox: '0 0 1280 720' });
          // Ensure AI SVG actually drew background sky/walls rather than a tiny empty rect
          if (sanitized.length > 260 && /viewBox/i.test(sanitized)) {
            svgMarkup = sanitized;
          }
          await sleepWithAbort(Math.min(1200, rateLimitDelayMs), signal);
        } catch {
          // Keep clean built-in flat vector room SVG
        }
      }

      const dataUrl = svgMarkupToDataUrl(svgMarkup);
      checkpoint.locationBackgrounds[r.id] = dataUrl;
      builtRooms.push({
        id: r.id,
        name: r.name,
        description: r.description,
        svgMarkup,
        dataUrl,
      });
    }

    checkpoint.vectorRooms = builtRooms;
    checkpoint.completedStep = 2;
    await persistCheckpoint();
    callbacks?.onRoomsReady?.(builtRooms);
    callbacks?.onStepState?.(1, 'done', `${builtRooms.length} reusable sanitized SVG rooms ready`);
  }

  const rooms = checkpoint.vectorRooms!;
  callbacks?.onRoomsReady?.(rooms);

  // =========================================================================
  // STEP C: Resumable Batched Scenes (~8-10 Scenes / Batch, Saved After EVERY Batch)
  // =========================================================================
  const existingScenes: TimelineScene[] = Array.isArray(checkpoint.vectorScenes)
    ? [...checkpoint.vectorScenes]
    : [];
  const startBatch = checkpoint.vectorCompletedBatches ?? 0;

  if (checkpoint.completedStep < 3 || existingScenes.length < totalScenes) {
    callbacks?.onStepState?.(
      2,
      'running',
      `Step C: Batch ${Math.min(startBatch + 1, totalBatches)}/${totalBatches} (resumable)`
    );

    for (let b = startBatch; b < totalBatches; b++) {
      if (signal?.aborted) throw new Error('Build paused — progress saved to IndexedDB.');
      const startIndex = b * BATCH_SIZE;
      const batchCount = Math.min(BATCH_SIZE, totalScenes - startIndex);

      callbacks?.onProgress?.({
        stepIndex: 2,
        overallPercent: 30 + Math.round(((b + 0.5) / totalBatches) * 46),
        currentItemLabel: `Step C · Directing Batch ${b + 1}/${totalBatches} (Scenes ${startIndex + 1}–${startIndex + batchCount})`,
        etaSeconds: Math.max(2, (totalBatches - b) * 4),
      });

      let rawBatch: RawVectorSceneSpec[] | null = null;
      if (canUseAiText) {
        try {
          const castList = bible.cast.map((c) => `${c.id} (${c.name}, ${c.role})`).join(', ');
          const roomList = rooms.map((r) => `${r.id} (${r.name})`).join(', ');
          const lastBeat = existingScenes[existingScenes.length - 1]?.narration || 'Story beginning.';
          const batchSys = `You are a viral storytime vector animation director. Return ONLY a JSON array of exactly ${batchCount} scenes:
[
  {
    "chapterTitle": "3-5 word scene title",
    "narration": "punchy second-person 'you...' narration, 18-32 words (~145 wpm)",
    "roomId": "one of: ${roomList}",
    "cameraFraming": "wide"|"medium"|"close-up"|"low-angle",
    "cameraMotion": "zoom-in"|"pull-out"|"crash-zoom"|"pan-left"|"pan-right"|"shake"|"static",
    "propId": "exam-table"|"radio-notes"|"brick-castle"|"note"|"phone"|"money-bag"|"laptop"|"none",
    "callout": "optional 2-3 word comic stamp or empty",
    "sfxCue": "whoosh"|"boom"|"rain"|"spark"|"none",
    "placements": [
      {"castId":"${bible.cast[0]?.id || 'hero'}","pose":"standing"|"sitting"|"lying-down"|"pointing"|"shocked"|"walking"|"low-angle-feet","xPercent":-16,"flip":false,"talking":true,"expression":"talking"|"shocked"|"angry"|"sad"|"pointing"|"laughing"|"neutral"}
    ]
  }
]
Cast available: ${castList}. Vary poses and camera framing across every beat.`;
          const raw = await callFreeAiWithBackoff(
            settings,
            batchSys,
            `Video: "${bible.videoTitle}"\nOutline: ${bible.outline}\nBatch ${b + 1} of ${totalBatches} (Scenes ${startIndex + 1} to ${startIndex + batchCount} of ${totalScenes}).\nPrevious beat ended: "${lastBeat}"`,
            signal
          );
          const parsed = parseJsonSafe<RawVectorSceneSpec[]>(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            rawBatch = parsed.slice(0, batchCount);
            while (rawBatch.length < batchCount) {
              rawBatch.push(
                ...buildLocalVectorBatch({
                  bible,
                  startIndex: startIndex + rawBatch.length,
                  count: batchCount - rawBatch.length,
                  totalScenes,
                  prompt,
                })
              );
            }
          }
        } catch {
          // Graceful fallback to local batch so build never stalls
        }
      }

      const finalBatch =
        rawBatch ??
        buildLocalVectorBatch({
          bible,
          startIndex,
          count: batchCount,
          totalScenes,
          prompt,
        });

      const hydrated = finalBatch.map((spec, offset) =>
        hydrateVectorScene(spec, startIndex + offset, totalScenes, bible, rooms)
      );
      existingScenes.push(...hydrated);

      checkpoint.vectorScenes = existingScenes;
      checkpoint.vectorCompletedBatches = b + 1;
      checkpoint.vectorTotalBatches = totalBatches;
      await persistCheckpoint();

      if (b < totalBatches - 1 && canUseAiText) {
        await sleepWithAbort(Math.min(2500, rateLimitDelayMs), signal);
      }
    }

    checkpoint.completedStep = 3;
    await persistCheckpoint();
    callbacks?.onStepState?.(
      2,
      'done',
      `${existingScenes.length} vector beats directed (${totalBatches} batches saved)`
    );
  }

  // =========================================================================
  // STEP D: Voiceover Audio (OpenAI TTS if saved, otherwise 60fps Device Voice)
  // =========================================================================
  callbacks?.onStepState?.(3, 'running', 'Step D: Syncing voiceover narration track...');
  let voiceMode: 'openai-tts' | 'device-fallback' = 'device-fallback';
  const useOpenAiTts = !settings.freeBrowserMode && Boolean(settings.openaiKey.trim());
  const finalScenes = [...existingScenes];

  if (useOpenAiTts) {
    voiceMode = 'openai-tts';
    for (let i = 0; i < finalScenes.length; i++) {
      if (signal?.aborted) throw new Error('Build paused.');
      if (checkpoint.audioByBeatIndex[i]) {
        finalScenes[i] = { ...finalScenes[i], audioUrl: checkpoint.audioByBeatIndex[i] };
        continue;
      }
      callbacks?.onProgress?.({
        stepIndex: 3,
        overallPercent: 78 + Math.round(((i + 1) / finalScenes.length) * 16),
        currentItemLabel: `Step D · Generating voice ${i + 1}/${finalScenes.length}`,
        etaSeconds: Math.max(1, finalScenes.length - i),
      });
      try {
        const preset = NARRATOR_PRESETS.find((n) => n.id === narratorPreset) ?? NARRATOR_PRESETS[0];
        const audioBlob = await generateOpenAITTS(
          settings.openaiKey,
          finalScenes[i].narration,
          settings.openaiTtsVoice || preset.openaiVoice,
          preset.rate
        );
        const dataUrl = await blobToDataUrl(audioBlob);
        await putCachedMedia(`vtts:${consistentSeed}:${i}`, dataUrl, 'audio');
        checkpoint.audioByBeatIndex[i] = dataUrl;
        finalScenes[i] = { ...finalScenes[i], audioUrl: dataUrl };
        await persistCheckpoint();
      } catch {
        // Skip failed line gracefully
      }
      await sleepWithAbort(Math.min(1000, rateLimitDelayMs), signal);
    }
  } else {
    callbacks?.onProgress?.({
      stepIndex: 3,
      overallPercent: 90,
      currentItemLabel: 'Step D · Prepared live 60fps browser voiceover timing (145 wpm)',
      etaSeconds: 1,
    });
  }

  checkpoint.voiceMode = voiceMode;
  checkpoint.completedStep = 4;
  await persistCheckpoint();
  callbacks?.onStepState?.(
    3,
    'done',
    voiceMode === 'openai-tts' ? 'OpenAI studio MP3s ready' : 'Live 145 wpm voiceover ready'
  );

  // =========================================================================
  // STEP E: Assemble Final Vector Project
  // =========================================================================
  callbacks?.onStepState?.(4, 'running', 'Assembling 4-track Vector Puppet Timeline...');
  callbacks?.onProgress?.({
    stepIndex: 4,
    overallPercent: 100,
    currentItemLabel: `Vector Puppet film ready (${finalScenes.length} scenes)`,
    etaSeconds: 0,
  });

  const roomAssets: StudioAsset[] = rooms.map((r) => ({
    id: `vroom-${r.id}-${Date.now()}`,
    type: 'background',
    name: `${r.name} (Vector)`,
    url: r.dataUrl,
    source: 'canvas',
    createdAt: Date.now(),
  }));

  const totalMinutesActual = Math.max(
    1,
    Math.round(finalScenes.reduce((sum, s) => sum + s.durationSec, 0) / 60)
  );

  const project: StoryProject = {
    ...storyBase,
    title: bible.videoTitle,
    protagonistName: bible.protagonistName,
    lengthMinutes: totalMinutesActual,
    styleId,
    narratorPreset,
    bgmMood,
    cinematicBars,
    autoChapterCards,
    autoSpeedLines,
    autoBgmEnabled,
    autoOutroCard,
    consistentSeed,
    preferredQuality,
    rateLimitDelayMs,
    autoBuildMode: storyBase.autoBuildMode || 'complete-ai',
    visualRenderMode: 'vector-puppet',
    vectorCast: bible.cast,
    vectorRooms: rooms,
    completeAiPrompt: prompt,
    scenes: finalScenes,
    updatedAt: Date.now(),
  };

  checkpoint.completedStep = 5;
  await clearAutoBuildCheckpoint();
  callbacks?.onStepState?.(4, 'done', `${finalScenes.length} animated vector scenes assembled!`);

  return {
    project,
    createdAssets: roomAssets,
    voiceMode,
  };
}

/**
 * 1-click single-scene re-roll for Script/Timeline beats without rebuilding the entire film.
 */
export async function regenerateSingleVectorScene(params: {
  scene: TimelineScene;
  story: StoryProject;
  settings: ApiSettings;
}): Promise<TimelineScene> {
  const { scene, story, settings } = params;
  const cast = story.vectorCast && story.vectorCast.length > 0
    ? story.vectorCast
    : createDefaultVectorCast(story.protagonistName);
  const rooms: VectorRoomAsset[] =
    story.vectorRooms && story.vectorRooms.length > 0
      ? story.vectorRooms
      : [
          {
            id: scene.locationId || 'bedroom-hq',
            name: 'Story Room',
            description: 'Clean flat vector room',
            svgMarkup: scene.vectorRoomSvg || generateSafeVectorRoomSvg('bedroom-hq', 'Story Room'),
            dataUrl: scene.backgroundUrl,
          },
        ];

  const canUseAi = !settings.freeBrowserMode && settings.activeTextProvider !== 'browser';
  const bible: VectorStoryBible = {
    videoTitle: story.title,
    outline: story.completeAiPrompt || story.title,
    protagonistName: story.protagonistName,
    acts: [{ actNumber: scene.actNumber || 1, title: scene.chapterTitle, summary: scene.narration }],
    cast,
    rooms: rooms.map((r) => ({ id: r.id, name: r.name, description: r.description })),
    usedAi: canUseAi,
  };

  if (canUseAi) {
    try {
      const castList = cast.map((c) => `${c.id} (${c.name})`).join(', ');
      const roomList = rooms.map((r) => `${r.id} (${r.name})`).join(', ');
      const sys = `Re-roll ONE fresh storytime scene JSON (no markdown) with a DIFFERENT pose, camera angle, and punchy gag:
{
  "chapterTitle": "3-5 word title",
  "narration": "punchy second-person 'you...' beat (18-30 words)",
  "roomId": "one of: ${roomList}",
  "cameraFraming": "wide"|"medium"|"close-up"|"low-angle",
  "cameraMotion": "zoom-in"|"pull-out"|"crash-zoom"|"pan-left"|"pan-right"|"shake",
  "propId": "exam-table"|"radio-notes"|"brick-castle"|"note"|"phone"|"money-bag"|"laptop"|"none",
  "callout": "optional 2-3 word comic stamp",
  "sfxCue": "whoosh"|"boom"|"rain"|"spark"|"none",
  "placements": [{"castId":"${cast[0]?.id || 'hero'}","pose":"standing"|"sitting"|"lying-down"|"pointing"|"shocked"|"walking"|"low-angle-feet","xPercent":-12,"flip":false,"talking":true,"expression":"talking"|"shocked"|"angry"|"sad"|"pointing"|"laughing"}]
}
Cast: ${castList}`;
      const raw = await callFreeAiWithBackoff(
        settings,
        sys,
        `Story: "${story.title}"\nScene #${scene.chapterNumber} previous narration: "${scene.narration}"\nMake this beat funnier, punchier, and visually distinct.`,
        undefined,
        2
      );
      const parsed = parseJsonSafe<RawVectorSceneSpec>(raw);
      if (parsed && parsed.narration) {
        const hydrated = hydrateVectorScene(
          parsed,
          scene.chapterNumber - 1,
          story.scenes.length,
          bible,
          rooms
        );
        return {
          ...hydrated,
          id: scene.id,
          chapterNumber: scene.chapterNumber,
          audioUrl: undefined,
        };
      }
    } catch {
      // Smooth deterministic fallback below
    }
  }

  // Deterministic re-roll cycling through poses, props, and framings
  const rollSeed = (Date.now() + scene.chapterNumber * 7) % 8;
  const pose = VALID_POSES[(VALID_POSES.indexOf(scene.vectorPlacements?.[0]?.pose || 'standing') + 1 + (rollSeed % 3)) % VALID_POSES.length];
  const framing = VALID_FRAMING[(VALID_FRAMING.indexOf(scene.cameraFraming || 'medium') + 1) % VALID_FRAMING.length];
  const propCycle = ['exam-table', 'radio-notes', 'brick-castle', 'note', 'phone', 'money-bag', 'laptop'];
  const nextProp = propCycle[(propCycle.indexOf(scene.vectorPropId || 'note') + 1) % propCycle.length];
  const nextCam = VALID_CAMERAS[(VALID_CAMERAS.indexOf(scene.cameraMotion) + 1) % VALID_CAMERAS.length];
  const nextExpr = VALID_EXPRESSIONS[(VALID_EXPRESSIONS.indexOf(scene.expression) + 1) % VALID_EXPRESSIONS.length];

  const nextNarration = scene.narration.trim() || 'You freeze mid-step as a totally unexpected detail turns the entire room upside down.';
  const nextPropSvg = generateSafeVectorPropSvg(nextProp, nextProp);
  const placements: VectorScenePlacement[] =
    scene.vectorPlacements && scene.vectorPlacements.length > 0
      ? scene.vectorPlacements.map((p, idx) =>
          idx === 0
            ? { ...p, pose, expression: nextExpr, xPercent: pose === 'low-angle-feet' ? 0 : p.xPercent }
            : p
        )
      : [
          {
            castId: cast[0]?.id || 'hero',
            pose,
            xPercent: 0,
            talking: true,
            expression: nextExpr,
          },
        ];

  return {
    ...scene,
    renderMode: 'vector-puppet',
    useVectorArt: true,
    cameraFraming: framing,
    cameraMotion: nextCam,
    expression: nextExpr,
    vectorPropId: nextProp,
    vectorPropSvg: nextPropSvg,
    vectorPlacements: placements,
    durationSec: estimateSceneDuration(nextNarration),
    propOrCallout: nextExpr === 'shocked' ? 'NO WAY!' : nextProp === 'brick-castle' ? 'PLAN B' : scene.propOrCallout,
  };
}
