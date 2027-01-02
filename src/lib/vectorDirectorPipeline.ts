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
import { NARRATOR_PRESETS } from './constants';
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

type VectorCameraFraming = NonNullable<TimelineScene['cameraFraming']>;

const VALID_FRAMING: VectorCameraFraming[] = [
  'wide',
  'medium',
  'close-up',
  'over-the-shoulder',
  'low-angle',
  'two-shot',
  'prop-insert',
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
  return Math.max(2.8, Math.round(((words / 145) * 60) * 10) / 10);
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
  } else if (/office|boss|ceo|exec|manager|job|company|billion/.test(lower)) {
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
      description: 'Bright building corridor with doors, lockers, and wall signs',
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

function inferTopicProfile(prompt: string): {
  kind: 'school' | 'money' | 'power' | 'tech' | 'scifi' | 'everyday';
  keyProp: string;
  secondaryProp: string;
  thirdProp: string;
  actionNoun: string;
} {
  const lower = prompt.toLowerCase();
  if (/school|class|exam|teacher|homework|grade|college|test/.test(lower)) {
    return { kind: 'school', keyProp: 'book', secondaryProp: 'chalkboard', thirdProp: 'note', actionNoun: 'pop quiz' };
  }
  if (/money|rich|billion|million|bank|job|boss|office|work|rent|auction|ledger/.test(lower)) {
    return { kind: 'money', keyProp: 'briefcase', secondaryProp: 'money-bag', thirdProp: 'laptop', actionNoun: 'ledger audit' };
  }
  if (/sunrise|planet|cathedral|memory|magic|curse|world|superpower|doctor|clinic|sleep|dream|fly|invisible|mind|lie/.test(lower)) {
    return { kind: 'power', keyProp: 'note', secondaryProp: 'megaphone', thirdProp: 'laptop', actionNoun: 'sudden twist' };
  }
  if (/phone|app|ai|robot|game|screen|hacker|wifi|internet|video/.test(lower)) {
    return { kind: 'tech', keyProp: 'laptop', secondaryProp: 'phone', thirdProp: 'note', actionNoun: 'glitch alert' };
  }
  return { kind: 'everyday', keyProp: 'coffee-cup', secondaryProp: 'note', thirdProp: 'trophy', actionNoun: 'strange twist' };
}

function mapRoomIdToBackgroundPreset(roomId: string): string {
  const lower = (roomId || '').toLowerCase();
  if (/exam|doctor|clinic|hospital|medical/.test(lower)) return 'hospital-corridor';
  if (/school|hall|class|locker|office|boardroom|court/.test(lower)) return 'highschool-hallway';
  if (/bedroom|room|hq|apartment|loft|penthouse|home|studio/.test(lower)) return 'penthouse-glass';
  if (/rooftop|roof|balcony/.test(lower)) return 'night-rooftop';
  if (/street|alley|downtown|city|park|station/.test(lower)) return 'cyber-alley';
  return 'suburban-street';
}

function inferSmartFraming(params: {
  rawFraming?: string;
  expression: ExpressionId;
  pose: VectorCharacterPose;
  hasPartner: boolean;
  hasProp: boolean;
  index: number;
  prevFraming?: VectorCameraFraming;
}): VectorCameraFraming {
  let picked: VectorCameraFraming;
  if (
    params.rawFraming &&
    VALID_FRAMING.includes(params.rawFraming as VectorCameraFraming)
  ) {
    picked = params.rawFraming as VectorCameraFraming;
  } else if (params.pose === 'low-angle-feet') {
    picked = 'low-angle';
  } else if (params.hasProp && params.index % 5 === 2) {
    picked = 'prop-insert';
  } else if (params.expression === 'shocked' || params.expression === 'angry') {
    picked = 'close-up';
  } else if (params.hasPartner && params.index % 3 === 1) {
    picked = params.index % 2 === 0 ? 'two-shot' : 'over-the-shoulder';
  } else if (params.index % 4 === 0 || params.pose === 'walking') {
    picked = 'wide';
  } else {
    picked = 'medium';
  }

  // Guarantee no two consecutive scenes share the exact same camera framing
  if (params.prevFraming && picked === params.prevFraming) {
    const candidates: VectorCameraFraming[] = [
      ...(params.hasPartner ? (['two-shot', 'over-the-shoulder'] as VectorCameraFraming[]) : []),
      ...(params.hasProp ? (['prop-insert'] as VectorCameraFraming[]) : []),
      'close-up',
      'medium',
      'wide',
      'low-angle',
    ];
    picked =
      candidates.find((c) => c !== params.prevFraming) ||
      VALID_FRAMING[(VALID_FRAMING.indexOf(picked) + 1) % VALID_FRAMING.length];
  }
  return picked;
}

function summarizePromptPreservingEnd(raw: string, maxLen = 148): string {
  const clean = raw.replace(/^what if\s+/i, '').replace(/\s+/g, ' ').replace(/[?.!]+$/, '').trim();
  if (!clean) return 'one ordinary moment flips your entire day upside down';
  if (clean.length <= maxLen) return clean;
  // Keep both opening hook and final clause so critical ending nouns (e.g. "before sunrise...") are never lost
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length >= 2) {
    const tail = sentences[sentences.length - 1];
    if (tail.length <= maxLen) {
      const headBudget = maxLen - tail.length - 3;
      if (headBudget > 24) {
        const head = sentences[0].slice(0, headBudget).replace(/\s+\S*$/, '');
        return `${head} — ${tail}`;
      }
      return tail;
    }
  }
  const headPart = clean.slice(0, Math.floor(maxLen * 0.48)).replace(/\s+\S*$/, '');
  const tailPart = clean.slice(-Math.floor(maxLen * 0.44)).replace(/^\S*\s+/, '');
  return `${headPart} ... ${tailPart}`;
}

function buildLocalVectorBatch(params: {
  bible: VectorStoryBible;
  startIndex: number;
  count: number;
  totalScenes: number;
  prompt: string;
}): RawVectorSceneSpec[] {
  const { bible, startIndex, count, totalScenes, prompt } = params;
  const fullHookTopic = summarizePromptPreservingEnd(prompt, 148);
  const hero = bible.cast[0]?.id || 'hero';
  const friend = bible.cast[1]?.id || hero;
  const authority = bible.cast[2]?.id || friend;
  const friendName = bible.cast[1]?.name || 'your friend';
  const authorityName = bible.cast[2]?.name || 'the warden';
  const heroName = bible.protagonistName || 'Kai';
  const topic = inferTopicProfile(prompt);

  const beats: Array<{
    title: string;
    narration: string;
    pose: VectorCharacterPose;
    otherPose?: VectorCharacterPose;
    otherCast?: string;
    speakerRole?: 'hero' | 'other';
    prop: string;
    framing: VectorCameraFraming;
    camera: CameraMotionId;
    expr: ExpressionId;
    otherExpr?: ExpressionId;
    lookAt: VectorScenePlacement['lookAt'];
    callout?: string;
    sfx: 'whoosh' | 'boom' | 'rain' | 'spark' | 'none';
  }> = [
    {
      title: 'The Opening Twist',
      narration: `${fullHookTopic.charAt(0).toUpperCase()}${fullHookTopic.slice(1)} — and everyone overlooked ${heroName} until right now.`,
      pose: 'shocked',
      prop: topic.secondaryProp,
      framing: 'wide',
      camera: 'crash-zoom',
      expr: 'shocked',
      lookAt: 'prop',
      callout: 'WAIT WHAT?!',
      sfx: 'boom',
    },
    {
      title: 'Quick Reality Check',
      narration: `You blink twice and scan the room carefully, hoping nobody else noticed what just happened.`,
      pose: 'pointing',
      otherPose: 'standing',
      otherCast: friend,
      speakerRole: 'hero',
      prop: topic.keyProp,
      framing: 'two-shot',
      camera: 'zoom-in',
      expr: 'talking',
      otherExpr: 'neutral',
      lookAt: 'prop',
      sfx: 'whoosh',
    },
    {
      title: 'Whispered Reaction',
      narration: `${friendName} leans close and whispers that people nearby are already talking about that slip-up.`,
      pose: 'standing',
      otherPose: 'pointing',
      otherCast: friend,
      speakerRole: 'other',
      prop: topic.thirdProp,
      framing: 'over-the-shoulder',
      camera: 'pan-right',
      expr: 'shocked',
      otherExpr: 'talking',
      lookAt: 'speaker',
      callout: 'SERIOUSLY?!',
      sfx: 'whoosh',
    },
    {
      title: 'No Time to Hesitate',
      narration: `Every footstep echoes across the floor while you hurry toward the nearest open exit.`,
      pose: 'low-angle-feet',
      prop: 'none',
      framing: 'low-angle',
      camera: 'zoom-in',
      expr: 'neutral',
      lookAt: 'movement',
      sfx: 'whoosh',
    },
    {
      title: 'Blocked at the Door',
      narration: `${authorityName} steps straight across your path and demands to know what you are doing in here.`,
      pose: 'standing',
      otherPose: 'pointing',
      otherCast: authority,
      speakerRole: 'other',
      prop: topic.keyProp,
      framing: 'medium',
      camera: 'pull-out',
      expr: 'angry',
      otherExpr: 'angry',
      lookAt: 'speaker',
      callout: 'EXPLAIN THIS',
      sfx: 'spark',
    },
    {
      title: 'Awkward Realization',
      narration: `Your stomach drops the exact second you realize this whole misunderstanding just got ten times worse.`,
      pose: 'shocked',
      prop: topic.thirdProp,
      framing: 'prop-insert',
      camera: 'shake',
      expr: 'angry',
      lookAt: 'prop',
      callout: 'OH NO...',
      sfx: 'boom',
    },
    {
      title: 'Sketching Plan B',
      narration: `You step aside for a moment and piece together a risky last-second save on the spot.`,
      pose: 'sitting',
      otherPose: 'standing',
      otherCast: friend,
      speakerRole: 'hero',
      prop: 'note',
      framing: 'two-shot',
      camera: 'pan-left',
      expr: 'pointing',
      otherExpr: 'neutral',
      lookAt: 'prop',
      callout: 'GENIUS PLAN',
      sfx: 'spark',
    },
    {
      title: 'Testing the Plan',
      narration: `Your first cover story rings way too awkward and draws every single eye straight toward you.`,
      pose: 'pointing',
      prop: topic.secondaryProp,
      framing: 'close-up',
      camera: 'crash-zoom',
      expr: 'shocked',
      lookAt: 'prop',
      callout: 'TOO LOUD!',
      sfx: 'boom',
    },
    {
      title: 'Face-to-Face Standoff',
      narration: `${authorityName} locks eyes with you across the room, waiting for one honest explanation.`,
      pose: 'standing',
      otherPose: 'pointing',
      otherCast: authority,
      speakerRole: 'other',
      prop: topic.kind === 'money' ? 'briefcase' : 'note',
      framing: 'over-the-shoulder',
      camera: 'zoom-in',
      expr: 'neutral',
      otherExpr: 'talking',
      lookAt: 'speaker',
      sfx: 'whoosh',
    },
    {
      title: 'Bold Move Forward',
      narration: `Instead of freezing up, ${heroName} takes a steady breath and walks straight through the doorway.`,
      pose: 'walking',
      prop: topic.keyProp,
      framing: 'wide',
      camera: 'pan-right',
      expr: 'pointing',
      lookAt: 'movement',
      sfx: 'whoosh',
    },
    {
      title: 'Unlikely Breakthrough',
      narration: `Right when things look completely doomed, one lucky detail flips the whole room in your favor.`,
      pose: 'pointing',
      otherPose: 'shocked',
      otherCast: friend,
      speakerRole: 'hero',
      prop: 'trophy',
      framing: 'prop-insert',
      camera: 'crash-zoom',
      expr: 'laughing',
      otherExpr: 'shocked',
      lookAt: 'prop',
      callout: 'CLUTCH WIN!',
      sfx: 'spark',
    },
    {
      title: 'After the Turning Point',
      narration: `You finally catch your breath as the awkward tension clears and everyone laughs it off.`,
      pose: 'standing',
      otherPose: 'standing',
      otherCast: friend,
      speakerRole: 'hero',
      prop: 'coffee-cup',
      framing: 'wide',
      camera: 'pull-out',
      expr: 'talking',
      otherExpr: 'neutral',
      lookAt: 'speaker',
      sfx: 'none',
    },
    {
      title: 'Messages Pouring In',
      narration: `Before long, dozens of messages light up your phone asking how on earth you pulled that off.`,
      pose: 'sitting',
      prop: 'phone',
      framing: 'prop-insert',
      camera: 'zoom-in',
      expr: 'laughing',
      lookAt: 'prop',
      callout: '40 NEW MSGS',
      sfx: 'spark',
    },
    {
      title: 'Final Clue on the Steps',
      narration: `Stepping back outside, you spot one unexpected detail waiting quietly right in front of you.`,
      pose: 'low-angle-feet',
      prop: 'note',
      framing: 'low-angle',
      camera: 'zoom-in',
      expr: 'shocked',
      lookAt: 'prop',
      callout: 'WAIT A SEC',
      sfx: 'whoosh',
    },
    {
      title: 'Counting the Cost',
      narration: `After all that chaos, one thing is obvious—tomorrow calls for a much smarter playbook.`,
      pose: 'sitting',
      otherPose: 'standing',
      otherCast: authority,
      speakerRole: 'other',
      prop: topic.keyProp,
      framing: 'two-shot',
      camera: 'pull-out',
      expr: 'sad',
      otherExpr: 'talking',
      lookAt: 'speaker',
      sfx: 'none',
    },
    {
      title: 'Rule Number One',
      narration: `From today onward, you double-check every sign on the door before stepping into any new room.`,
      pose: 'pointing',
      prop: 'briefcase',
      framing: 'medium',
      camera: 'zoom-in',
      expr: 'talking',
      lookAt: 'center',
      callout: 'LESSON LEARNED',
      sfx: 'spark',
    },
  ];

  const cyclePrefixes = [
    '',
    'Moments later, the ripple reaches deeper: ',
    'Before the dust even settles, ',
    'In the very next twist, ',
  ];

  const out: RawVectorSceneSpec[] = [];
  for (let i = 0; i < count; i++) {
    const globalIdx = startIndex + i;
    const isFirst = globalIdx === 0;
    const isLast = globalIdx === totalScenes - 1;
    const cycle = Math.floor(globalIdx / beats.length);
    const template = beats[globalIdx % beats.length];
    const room = bible.rooms[(globalIdx + cycle) % Math.max(1, bible.rooms.length)];

    let narration = template.narration;
    if (isFirst) {
      narration = `What if ${fullHookTopic}? You freeze for one split second—and everything spirals from there.`;
    } else if (isLast) {
      narration = `In the end, ${heroName} turns an unbelievable mistake into a comeback nobody forgets.`;
    } else if (cycle > 0) {
      const prefix = cyclePrefixes[cycle % cyclePrefixes.length];
      narration = `${prefix}${narration.charAt(0).toLowerCase()}${narration.slice(1)}`;
    }

    const heroPose: VectorCharacterPose = isLast ? 'standing' : template.pose;
    const heroExpr: ExpressionId = isLast ? 'talking' : template.expr;
    const framing: VectorCameraFraming = isLast ? 'wide' : template.framing;
    const heroTalking = template.speakerRole !== 'other' || !template.otherCast;

    const placements: VectorScenePlacement[] = [
      {
        castId: hero,
        pose: heroPose,
        xPercent: template.otherCast ? -16 : 0,
        scale: framing === 'low-angle' ? 1.15 : 1,
        flip: false,
        talking: heroTalking,
        expression: heroExpr,
        lookAt: isLast ? 'center' : !heroTalking ? 'speaker' : template.lookAt,
      },
    ];
    if (template.otherCast && framing !== 'low-angle' && framing !== 'close-up' && framing !== 'prop-insert') {
      placements.push({
        castId: template.otherCast,
        pose: template.otherPose || 'standing',
        xPercent: 22,
        scale: 0.96,
        flip: true,
        talking: !heroTalking,
        expression: template.otherExpr ?? (heroTalking ? 'neutral' : 'talking'),
        lookAt: heroTalking ? 'speaker' : 'center',
      });
    }

    out.push({
      chapterTitle: isFirst
        ? 'The Opening Twist'
        : isLast
        ? 'The Aftermath'
        : cycle > 0
        ? `${template.title} · Pt ${cycle + 1}`
        : template.title,
      narration,
      roomId: room.id,
      cameraFraming: framing,
      cameraMotion: isLast ? 'pull-out' : template.camera,
      propId: template.prop,
      propLabel: template.prop.replace(/-/g, ' '),
      callout: isLast ? undefined : template.callout,
      sfxCue: isLast ? 'spark' : template.sfx,
      placements,
    });
  }
  return out;
}

interface RawVectorSceneSpec {
  chapterTitle: string;
  narration: string;
  roomId: string;
  cameraFraming?: VectorCameraFraming;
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
  rooms: VectorRoomAsset[],
  prevFraming?: VectorCameraFraming
): TimelineScene {
  const narration = (raw.narration || 'You stare at the room in front of you, wondering what comes next.').trim();
  const durationSec = durationFrom145Wpm(narration);
  const room =
    rooms.find((r) => r.id === raw.roomId) ?? rooms[index % Math.max(1, rooms.length)];
  const roomUrl = room?.dataUrl || svgMarkupToDataUrl(generateSafeVectorRoomSvg('bedroom-hq', 'Bedroom'));

  const validCastIds = new Set(bible.cast.map((c) => c.id));
  const rawPlacements = Array.isArray(raw.placements) && raw.placements.length > 0
    ? raw.placements
    : [{ castId: bible.cast[0]?.id || 'hero', pose: 'standing' as VectorCharacterPose, xPercent: 0, talking: true, expression: 'talking' as ExpressionId }];

  const propId = (raw.propId || 'none').trim().toLowerCase();
  const hasPartner = rawPlacements.length > 1;
  // Guarantee exactly one active speaker when multiple characters are framed together
  let speakerAssigned = false;
  const placements: VectorScenePlacement[] = rawPlacements.slice(0, 3).map((p, idx) => {
    const pose = VALID_POSES.includes(p.pose) ? p.pose : 'standing';
    const wantsSpeak = p.talking !== undefined ? Boolean(p.talking) : idx === 0;
    const isSpeakingHere = wantsSpeak && !speakerAssigned;
    if (isSpeakingHere) speakerAssigned = true;

    const lookAt: VectorScenePlacement['lookAt'] =
      p.lookAt ||
      (pose === 'walking'
        ? 'movement'
        : !isSpeakingHere && hasPartner
        ? 'speaker'
        : idx === 0 && propId !== 'none' && index % 2 === 0
        ? 'prop'
        : hasPartner
        ? 'speaker'
        : 'center');
    return {
      castId: validCastIds.has(p.castId) ? p.castId : bible.cast[0]?.id || 'hero',
      pose,
      xPercent: typeof p.xPercent === 'number' ? Math.max(-34, Math.min(34, p.xPercent)) : idx === 0 ? -14 : 20,
      yOffsetPercent: typeof p.yOffsetPercent === 'number' ? p.yOffsetPercent : 0,
      scale: typeof p.scale === 'number' ? Math.max(0.65, Math.min(1.3, p.scale)) : 1,
      flip: Boolean(p.flip ?? idx > 0),
      talking: isSpeakingHere,
      expression: VALID_EXPRESSIONS.includes(p.expression as ExpressionId) ? p.expression : isSpeakingHere ? 'talking' : 'neutral',
      armAngleDeg: p.armAngleDeg,
      headTiltDeg: p.headTiltDeg,
      lookAt,
      lookX: p.lookX,
    };
  });
  if (placements.length > 0 && !placements.some((p) => p.talking)) {
    placements[0] = { ...placements[0], talking: true };
  }

  const primaryExpr = placements[0]?.expression || 'talking';
  const framing = inferSmartFraming({
    rawFraming: raw.cameraFraming,
    expression: primaryExpr,
    pose: placements[0]?.pose || 'standing',
    hasPartner,
    hasProp: propId !== 'none',
    index,
    prevFraming,
  });
  const camMotion = VALID_CAMERAS.includes(raw.cameraMotion as CameraMotionId)
    ? raw.cameraMotion!
    : 'zoom-in';
  const sfxCue = VALID_SFX.includes(raw.sfxCue as 'whoosh' | 'boom' | 'rain' | 'spark' | 'none')
    ? raw.sfxCue!
    : 'whoosh';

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

  const derivedMotion =
    placements[0]?.pose === 'walking'
      ? index % 2 === 0
        ? 'walk-left-right'
        : 'walk-right-left'
      : framing === 'close-up'
      ? 'close-up-step-in'
      : framing === 'wide'
      ? 'step-back'
      : 'stand-idle';

  return {
    id: `vscene-${Date.now()}-${index}`,
    chapterNumber: index + 1,
    actNumber: act?.actNumber ?? actIdx + 1,
    chapterTitle: (raw.chapterTitle || `Beat ${index + 1}`).trim(),
    narration,
    expression: primaryExpr,
    backgroundPreset: mapRoomIdToBackgroundPreset(room?.id || ''),
    backgroundUrl: roomUrl,
    spriteUrl: roomUrl,
    spriteOpenUrl: roomUrl,
    durationSec,
    cameraMotion: camMotion,
    cameraFraming: framing,
    characterMotion: derivedMotion,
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
    {"id":"hero","name":"Kai","role":"hero","skinColor":"#fde2c8","hairColor":"#1e293b","hairStyle":"shaggy","shirtColor":"#0071E3","pantsColor":"#1e293b","shoeColor":"#f43f5e","accessory":"none","eyeStyle":"sharp"},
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
                  shirtColor: c.shirtColor || '#0071E3',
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
          if (!bible) {
            throw new Error(
              `The active ${settings.activeTextProvider} model returned invalid story JSON.`
            );
          }
        } else {
          throw new Error(
            `The active ${settings.activeTextProvider} model did not return valid rooms JSON.`
          );
        }
      } catch (aiErr) {
        const msg = aiErr instanceof Error ? aiErr.message : String(aiErr);
        callbacks?.onStepState?.(0, 'error', `AI Bible error: ${msg}`);
        throw new Error(
          `AI Story Bible failed (${settings.activeTextProvider}): ${msg}`
        );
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
          const batchSys = `You are a viral storytime vector animation director. Return ONLY a JSON array of exactly ${batchCount} distinct scenes:
[
  {
    "chapterTitle": "3-5 word scene title",
    "narration": "punchy second-person 'you...' narration, 11-18 words (~145 wpm)",
    "roomId": "one of: ${roomList}",
            "cameraFraming": "wide"|"medium"|"close-up"|"over-the-shoulder"|"low-angle"|"two-shot"|"prop-insert",
    "cameraMotion": "zoom-in"|"pull-out"|"crash-zoom"|"pan-left"|"pan-right"|"shake"|"static",
    "propId": "exam-table"|"radio-notes"|"brick-castle"|"note"|"phone"|"money-bag"|"laptop"|"book"|"trophy"|"coffee-cup"|"megaphone"|"briefcase"|"chalkboard"|"none",
    "callout": "optional 2-3 word comic stamp or empty",
    "sfxCue": "whoosh"|"boom"|"rain"|"spark"|"none",
    "placements": [
      {"castId":"${bible.cast[0]?.id || 'hero'}","pose":"standing"|"sitting"|"lying-down"|"pointing"|"shocked"|"walking"|"low-angle-feet","xPercent":-16,"flip":false,"talking":true,"expression":"talking"|"shocked"|"angry"|"sad"|"pointing"|"laughing","lookAt":"center"|"left"|"right"|"prop"|"speaker"|"movement"}
    ]
  }
]
Cast available: ${castList}. Never repeat consecutive cameraFraming—alternate wide, medium, close-up, two-shot, prop-insert, over-the-shoulder, and low-angle cuts naturally.`;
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
          } else {
            throw new Error(`Invalid scene batch JSON returned by ${settings.activeTextProvider}.`);
          }
        } catch (batchErr) {
          await persistCheckpoint();
          const msg = batchErr instanceof Error ? batchErr.message : String(batchErr);
          callbacks?.onStepState?.(2, 'error', `Batch ${b + 1} paused: ${msg}`);
          throw new Error(`AI Scene Batch ${b + 1}/${totalBatches} failed: ${msg}`);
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

      let prevFraming: VectorCameraFraming | undefined =
        existingScenes[existingScenes.length - 1]?.cameraFraming;
      const hydrated = finalBatch.map((spec, offset) => {
        const nextScene = hydrateVectorScene(
          spec,
          startIndex + offset,
          totalScenes,
          bible,
          rooms,
          prevFraming
        );
        prevFraming = nextScene.cameraFraming;
        return nextScene;
      });
      existingScenes.push(...hydrated);

      checkpoint.vectorScenes = existingScenes;
      checkpoint.vectorCompletedBatches = b + 1;
      checkpoint.vectorTotalBatches = totalBatches;
      await persistCheckpoint();

      if (b < totalBatches - 1 && canUseAiText) {
        await sleepWithAbort(Math.min(2500, rateLimitDelayMs), signal);
      }
    }

    // Keep 1m builds cleanly scaled near ~60s total runtime
    if (lengthMinutes <= 1 && existingScenes.length > 0) {
      const currentTotal = existingScenes.reduce((s, sc) => s + sc.durationSec, 0);
      if (currentTotal > 0 && Math.abs(currentTotal - 60) > 4) {
        const factor = 60 / currentTotal;
        for (let idx = 0; idx < existingScenes.length; idx++) {
          existingScenes[idx] = {
            ...existingScenes[idx],
            durationSec: Math.max(3.2, Math.min(6.8, Math.round(existingScenes[idx].durationSec * factor * 10) / 10)),
          };
        }
      }
      checkpoint.vectorScenes = existingScenes;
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
      const sys = `Re-roll ONE fresh storytime scene JSON (no markdown) with a DIFFERENT pose, camera framing, and punchy gag:
{
  "chapterTitle": "3-5 word title",
  "narration": "punchy second-person 'you...' beat (12-20 words)",
  "roomId": "one of: ${roomList}",
  "cameraFraming": "wide"|"medium"|"close-up"|"over-the-shoulder"|"low-angle"|"two-shot"|"prop-insert",
  "cameraMotion": "zoom-in"|"pull-out"|"crash-zoom"|"pan-left"|"pan-right"|"shake",
  "propId": "exam-table"|"radio-notes"|"brick-castle"|"note"|"phone"|"money-bag"|"laptop"|"book"|"trophy"|"coffee-cup"|"megaphone"|"briefcase"|"chalkboard"|"none",
  "callout": "optional 2-3 word comic stamp",
  "sfxCue": "whoosh"|"boom"|"rain"|"spark"|"none",
  "placements": [{"castId":"${cast[0]?.id || 'hero'}","pose":"standing"|"sitting"|"lying-down"|"pointing"|"shocked"|"walking"|"low-angle-feet","xPercent":-12,"flip":false,"talking":true,"expression":"talking"|"shocked"|"angry"|"sad"|"pointing"|"laughing","lookAt":"speaker"|"prop"|"movement"|"center"}]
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
          rooms,
          scene.cameraFraming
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
  const rollSeed = (Date.now() + scene.chapterNumber * 7) % 13;
  const pose = VALID_POSES[(VALID_POSES.indexOf(scene.vectorPlacements?.[0]?.pose || 'standing') + 1 + (rollSeed % 3)) % VALID_POSES.length];
  const framing = VALID_FRAMING[(VALID_FRAMING.indexOf(scene.cameraFraming || 'medium') + 1) % VALID_FRAMING.length];
  const propCycle = ['exam-table', 'radio-notes', 'note', 'phone', 'money-bag', 'laptop', 'book', 'trophy', 'coffee-cup', 'megaphone', 'briefcase', 'chalkboard', 'brick-castle'];
  const nextProp = propCycle[(propCycle.indexOf(scene.vectorPropId || 'note') + 1 + (rollSeed % 4)) % propCycle.length];
  const nextCam = VALID_CAMERAS[(VALID_CAMERAS.indexOf(scene.cameraMotion) + 1) % VALID_CAMERAS.length];
  const nextExpr = VALID_EXPRESSIONS[(VALID_EXPRESSIONS.indexOf(scene.expression) + 1) % VALID_EXPRESSIONS.length];

  const nextNarration = scene.narration.trim() || 'You freeze mid-step as a totally unexpected detail turns the entire room upside down.';
  const nextPropSvg = generateSafeVectorPropSvg(nextProp, nextProp);
  const placements: VectorScenePlacement[] =
    scene.vectorPlacements && scene.vectorPlacements.length > 0
      ? scene.vectorPlacements.map((p, idx) =>
          idx === 0
            ? {
                ...p,
                pose,
                expression: nextExpr,
                xPercent: pose === 'low-angle-feet' ? 0 : p.xPercent,
                lookAt: pose === 'walking' ? 'movement' : 'prop',
              }
            : p
        )
      : [
          {
            castId: cast[0]?.id || 'hero',
            pose,
            xPercent: 0,
            talking: true,
            expression: nextExpr,
            lookAt: 'prop',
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
    durationSec: durationFrom145Wpm(nextNarration),
    propOrCallout: nextExpr === 'shocked' ? 'NO WAY!' : nextProp === 'trophy' ? 'CLUTCH WIN!' : scene.propOrCallout,
  };
}
