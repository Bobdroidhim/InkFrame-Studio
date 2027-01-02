import {
  ApiSettings,
  AssetResolutionTier,
  AvatarConfig,
  CameraMotionId,
  CharacterMotionId,
  ExpressionId,
  HandDrawnStyleId,
  MusicTrackMoodId,
  NarratorPresetId,
  SceneMoodId,
  SceneTransitionId,
  StoryProject,
  StudioAsset,
  TimelineScene,
} from '../types/studio';
import {
  BACKGROUND_PRESETS,
  HAND_DRAWN_STYLES,
  NARRATOR_PRESETS,
  resolveBackgroundUrl,
} from './constants';
import {
  buildAnimeCharacterPortraitPrompt,
  buildCharacterAnchor,
  CLEAN_2D_BG_WRAPPER,
  CLEAN_2D_CHAR_WRAPPER,
  CLEAN_2D_NEGATIVE_PROMPT,
  computeStorySeed,
  getResolutionDimensions,
  preloadImageWithCors,
  resolveFreeImageWithFallback,
} from './animeImageEngine';
import {
  buildLocalStoryBlueprint,
  generateImageWithProvider,
  generateOpenAITTS,
  generateTextWithProvider,
  isQuotaOrLimitZeroError,
  shouldUseTextOnlyFreeTier,
} from './providers';
import {
  AutoBuildBeat,
  AutoBuildCheckpoint,
  AutoBuildLocation,
  PosePackKey,
  StructuredBeatPlan,
  blobToDataUrl,
  getCachedMedia,
  putCachedMedia,
  saveAutoBuildCheckpoint,
} from './indexedDb';
import { buildAvatarPoseDataUrl } from '../components/AnimeHeroSprite';

export const POSE_PACK_SPECS: Array<{
  key: PosePackKey;
  label: string;
  promptDetail: string;
}> = [
  {
    key: 'neutral',
    label: 'Neutral',
    promptDetail: 'calm composed neutral expression, relaxed standing bust pose',
  },
  {
    key: 'talking',
    label: 'Talking / Smirk',
    promptDetail: 'confident talking smirk expression, slightly parted mouth mid-speech',
  },
  {
    key: 'shocked',
    label: 'Shocked',
    promptDetail: 'wide shocked eyes with tiny pupils, gasp open mouth, dramatic anime sweat drop',
  },
  {
    key: 'sad',
    label: 'Sad',
    promptDetail: 'worried upturned eyebrows, sorrowful downcast eyes, melancholic quiet expression',
  },
  {
    key: 'pointing',
    label: 'Action / Pointing',
    promptDetail: 'decisive action expression with one arm extended pointing forward dramatically',
  },
  {
    key: 'laughing',
    label: 'Laughing',
    promptDetail: 'joyful bright laughing expression, squinted happy eyes, wide cheerful laugh',
  },
];

export interface AutoBuildProgressUpdate {
  stepIndex: 0 | 1 | 2 | 3 | 4; // 0-indexed across Steps 1..5
  overallPercent: number;
  currentItemLabel: string;
  etaSeconds: number | null;
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new Error('Build cancelled by user.');
  }
}

export async function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  throwIfAborted(signal);
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new Error('Build cancelled by user.'));
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isTransientRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/limit:\s*0/i.test(msg)) return false; // Hard zero billing limit; do not stall retrying
  return /429|503|rate[- ]?limit|too many requests|temporarily unavailable|overloaded/i.test(msg);
}

export async function withExponentialBackoff<T>(
  task: () => Promise<T>,
  options: {
    maxRetries?: number;
    baseDelayMs?: number;
    signal?: AbortSignal;
    onRetryWait?: (waitSec: number, attempt: number) => void;
  } = {}
): Promise<T> {
  const maxRetries = options.maxRetries ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 1800;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    throwIfAborted(options.signal);
    try {
      return await task();
    } catch (err) {
      lastError = err;
      if (attempt >= maxRetries || !isTransientRateLimitError(err)) {
        throw err;
      }
      const waitMs = Math.min(24_000, baseDelayMs * Math.pow(2, attempt));
      options.onRetryWait?.(Math.ceil(waitMs / 1000), attempt + 1);
      await sleepAbortable(waitMs, options.signal);
    }
  }
  throw lastError;
}

export async function predecodeImageUrl(url: string): Promise<HTMLImageElement | null> {
  const img = await preloadImageWithCors(url, 18_000);
  if (img && typeof img.decode === 'function') {
    await img.decode().catch(() => {});
  }
  return img;
}

/**
 * Removes solid #00FF00 chroma green (or flat uniform corner background) from an AI sprite
 * and saves a crisp transparent PNG data URL safe for offline IndexedDB storage and Canvas composition.
 */
export async function chromaKeyToTransparentDataUrl(
  sourceUrl: string,
  maxSize = 768
): Promise<string> {
  const img = await predecodeImageUrl(sourceUrl);
  if (!img) return sourceUrl;

  const scale = Math.min(1, maxSize / Math.max(img.width || maxSize, img.height || maxSize));
  const w = Math.max(64, Math.round((img.width || 512) * scale));
  const h = Math.max(64, Math.round((img.height || 512) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceUrl;

  ctx.drawImage(img, 0, 0, w, h);
  try {
    const frame = ctx.getImageData(0, 0, w, h);
    const data = frame.data;

    // Sample four outer corners to detect solid backdrop color when present
    const cornerIndices = [
      0,
      (w - 1) * 4,
      (h - 1) * w * 4,
      ((h - 1) * w + (w - 1)) * 4,
    ];
    let avgR = 0;
    let avgG = 0;
    let avgB = 0;
    let opaqueCorners = 0;
    for (const idx of cornerIndices) {
      if (data[idx + 3] > 20) {
        avgR += data[idx];
        avgG += data[idx + 1];
        avgB += data[idx + 2];
        opaqueCorners++;
      }
    }

    if (opaqueCorners > 0) {
      avgR /= opaqueCorners;
      avgG /= opaqueCorners;
      avgB /= opaqueCorners;
      const isChromaGreen = avgG > 140 && avgG > avgR * 1.25 && avgG > avgB * 1.25;
      const isFlatCornerBg =
        isChromaGreen ||
        (Math.abs(data[cornerIndices[0]] - avgR) < 24 &&
          Math.abs(data[cornerIndices[0] + 1] - avgG) < 24 &&
          Math.abs(data[cornerIndices[0] + 2] - avgB) < 24);

      if (isChromaGreen || isFlatCornerBg) {
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          if (isChromaGreen && g > 135 && g > r * 1.28 && g > b * 1.28) {
            const spill = Math.min(1, Math.max(0, (g - Math.max(r, b)) / 65));
            data[i + 3] = spill > 0.4 ? 0 : Math.round(data[i + 3] * (1 - spill));
          } else {
            const dist = Math.hypot(r - avgR, g - avgG, b - avgB);
            if (dist < 26) {
              data[i + 3] = 0;
            } else if (dist < 42) {
              data[i + 3] = Math.round(data[i + 3] * ((dist - 26) / 16));
            }
          }
        }
        ctx.putImageData(frame, 0, 0);
      }
    }
    return canvas.toDataURL('image/png');
  } catch {
    return sourceUrl;
  }
}

export async function imageUrlToCachedDataUrl(
  sourceUrl: string,
  maxWidth = 1280
): Promise<string> {
  if (!sourceUrl) return sourceUrl;
  if (sourceUrl.startsWith('data:image/')) return sourceUrl;
  const img = await predecodeImageUrl(sourceUrl);
  if (!img) return sourceUrl;

  const scale = Math.min(1, maxWidth / Math.max(1, img.width || maxWidth));
  const w = Math.max(1, Math.round((img.width || maxWidth) * scale));
  const h = Math.max(1, Math.round((img.height || 720) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceUrl;
  ctx.drawImage(img, 0, 0, w, h);
  try {
    return canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return sourceUrl;
  }
}

function normalizePose(raw: unknown): ExpressionId {
  const v = String(raw || '').toLowerCase();
  if (v.includes('god') || v.includes('power') || v.includes('aura')) return 'god-mode';
  if (v.includes('laugh') || v.includes('smile') || v.includes('grin') || v.includes('happy')) {
    return 'laughing';
  }
  if (v.includes('point') || v.includes('action') || v.includes('attack') || v.includes('finger')) {
    return 'pointing';
  }
  if (v.includes('shock') || v.includes('gasp') || v.includes('surpris')) return 'shocked';
  if (v.includes('sad') || v.includes('worr') || v.includes('fear')) return 'sad';
  if (v.includes('angr') || v.includes('mad') || v.includes('rage')) return 'angry';
  if (v.includes('talk') || v.includes('smirk') || v.includes('speak')) return 'talking';
  return 'neutral';
}

function normalizeCameraPreset(raw: unknown): AutoBuildBeat['cameraPreset'] {
  const v = String(raw || '').toLowerCase();
  if (v.includes('close')) return 'close-up';
  if (v.includes('wide')) return 'wide';
  if (v.includes('punch') || v.includes('crash')) return 'punch-zoom';
  if (v.includes('shake') || v.includes('impact')) return 'subtle-shake';
  if (v.includes('slow') || v.includes('zoom') || v.includes('push')) return 'slow-zoom';
  return 'medium';
}

function normalizeSfxCue(raw: unknown, pose: ExpressionId, cam: AutoBuildBeat['cameraPreset']): AutoBuildBeat['sfxCue'] {
  const v = String(raw || '').toLowerCase();
  if (v === 'whoosh' || v === 'boom' || v === 'rain' || v === 'spark' || v === 'none') {
    return v;
  }
  if (v.includes('boom') || v.includes('impact') || v.includes('thud')) return 'boom';
  if (v.includes('rain') || v.includes('storm')) return 'rain';
  if (v.includes('spark') || v.includes('power') || v.includes('chime')) return 'spark';
  if (v.includes('whoosh') || v.includes('swipe')) return 'whoosh';
  if (cam === 'punch-zoom' || cam === 'subtle-shake' || pose === 'shocked') return 'boom';
  if (pose === 'god-mode' || pose === 'pointing') return 'spark';
  return 'whoosh';
}

function extractJsonObject(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('Response did not contain a valid JSON object.');
  }
}

function validateAndNormalizeBeatPlan(
  parsedRaw: unknown,
  fallbackPrompt: string,
  fallbackHeroName: string,
  lengthMinutes: number
): { ok: true; plan: StructuredBeatPlan } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!parsedRaw || typeof parsedRaw !== 'object') {
    return { ok: false, errors: ['Root JSON payload must be an object.'] };
  }
  const obj = parsedRaw as Record<string, unknown>;
  const videoTitle = String(obj.videoTitle ?? obj.title ?? '').trim() || fallbackPrompt.slice(0, 72);

  const heroObj = (obj.hero && typeof obj.hero === 'object' ? obj.hero : {}) as Record<string, unknown>;
  const heroName = String(heroObj.name ?? obj.heroName ?? fallbackHeroName ?? 'Kai').trim() || 'Kai';
  const heroOutfit =
    String(heroObj.outfit ?? 'high-collar dark tactical hoodie with glowing trim').trim();
  const heroColorDesc =
    String(heroObj.colorDescription ?? heroObj.colors ?? 'slate charcoal, cobalt eyes, amber accent').trim();

  const rawLocations = Array.isArray(obj.locations) ? obj.locations : [];
  const locMap = new Map<string, AutoBuildLocation>();
  rawLocations.forEach((loc, idx) => {
    if (!loc || typeof loc !== 'object') return;
    const item = loc as Record<string, unknown>;
    const rawId = String(item.id ?? item.locationId ?? `loc-${idx + 1}`)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-');
    if (!rawId || locMap.has(rawId)) return;
    locMap.set(rawId, {
      id: rawId,
      name: String(item.name ?? `Location ${idx + 1}`).trim(),
      description:
        String(item.description ?? item.visualDescription ?? `moody dark anime ${rawId}`).trim(),
    });
  });

  if (locMap.size === 0) {
    errors.push('"locations" must contain at least 1 unique location object with id, name, description.');
  }

  const rawBeats = Array.isArray(obj.beats) ? obj.beats : [];
  if (rawBeats.length < 3) {
    errors.push('"beats" must be a non-empty array with at least 3 beat objects.');
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const fallbackLocIds = Array.from(locMap.keys());
  const beats: AutoBuildBeat[] = [];
  rawBeats.forEach((rawBeat, idx) => {
    if (!rawBeat || typeof rawBeat !== 'object') return;
    const b = rawBeat as Record<string, unknown>;
    const narration = String(b.narration ?? b.text ?? '').trim();
    if (!narration) return;

    const rawLoc = String(b.locationId ?? b.location ?? '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
    const locationId = locMap.has(rawLoc)
      ? rawLoc
      : fallbackLocIds[idx % fallbackLocIds.length];
    const pose = normalizePose(b.pose ?? b.expression ?? b.emotion);
    const cameraPreset = normalizeCameraPreset(b.cameraPreset ?? b.camera ?? b.cameraMotion);
    const sfxCue = normalizeSfxCue(b.sfxCue ?? b.sfx, pose, cameraPreset);
    const rawDur = Number(b.durationSec ?? b.duration);
    const durationSec =
      Number.isFinite(rawDur) && rawDur >= 2.5
        ? lengthMinutes <= 6
          ? Math.max(3, Math.min(6, Math.round(rawDur * 10) / 10))
          : Math.max(3, Math.min(45, Math.round(rawDur * 10) / 10))
        : 4.5;

    const propRaw = String(b.propOrCallout ?? b.callout ?? b.prop ?? '').trim();

    beats.push({
      narration,
      durationSec,
      locationId,
      pose,
      cameraPreset,
      propOrCallout: propRaw ? propRaw.slice(0, 42) : undefined,
      sfxCue,
    });
  });

  if (beats.length < 3) {
    return { ok: false, errors: ['At least 3 beats with non-empty narration text are required.'] };
  }

  // Scale beat durations cleanly for 1m (~60s) and long runtimes (> 6m)
  const targetTotalSec = Math.max(30, lengthMinutes * 60);
  const currentTotalSec = beats.reduce((sum, b) => sum + b.durationSec, 0);
  if ((lengthMinutes <= 1 || lengthMinutes > 6) && currentTotalSec > 0) {
    const scaleRatio = targetTotalSec / currentTotalSec;
    const minDur = lengthMinutes <= 1 ? 3.2 : 4;
    const maxDur = lengthMinutes <= 1 ? 6.4 : 85;
    beats.forEach((b) => {
      b.durationSec = Math.max(minDur, Math.min(maxDur, Math.round(b.durationSec * scaleRatio * 10) / 10));
    });
  }

  return {
    ok: true,
    plan: {
      videoTitle,
      hero: {
        name: heroName,
        outfit: heroOutfit,
        colorDescription: heroColorDesc,
      },
      locations: Array.from(locMap.values()),
      beats,
      usedAi: true,
    },
  };
}

export function buildLocalStructuredBeatPlan(params: {
  prompt: string;
  title?: string;
  heroName: string;
  lengthMinutes: number;
  avatarConfig: AvatarConfig;
  characterAnchor: string;
  seed: number;
}): StructuredBeatPlan {
  const { prompt, title, heroName, lengthMinutes, avatarConfig, characterAnchor, seed } = params;
  const cleanTitle =
    title?.trim() ||
    (prompt.trim().length <= 72
      ? prompt.trim()
      : `${prompt.trim().slice(0, 68).replace(/\s+\S*$/, '')}...`) ||
    'What If You Were a God, But Raised by Humans?';
  const cleanHero = heroName.trim() || 'Kai';

  const baseScenes = buildLocalStoryBlueprint(
    cleanTitle,
    cleanHero,
    lengthMinutes,
    avatarConfig,
    characterAnchor,
    seed,
    prompt
  );

  // Deduplicate presets referenced by the blueprint into unique locations
  const uniquePresetIds = Array.from(new Set(baseScenes.map((s) => s.backgroundPreset))).slice(0, 6);
  const locations: AutoBuildLocation[] = uniquePresetIds.map((presetId) => {
    const preset = BACKGROUND_PRESETS.find((b) => b.id === presetId) ?? BACKGROUND_PRESETS[0];
    return {
      id: preset.id,
      name: preset.name,
      description: preset.promptDetail,
    };
  });

  // Produce crisp 3-6s beats when <= 5m, or balanced long-form beats
  const camCycle: AutoBuildBeat['cameraPreset'][] = [
    'wide',
    'medium',
    'punch-zoom',
    'slow-zoom',
    'close-up',
    'subtle-shake',
  ];
  const poseCycle: ExpressionId[] = [
    'neutral',
    'talking',
    'shocked',
    'sad',
    'pointing',
    'laughing',
  ];

  const desiredFastBeats =
    lengthMinutes <= 1 ? Math.min(12, Math.max(8, baseScenes.length)) : lengthMinutes <= 3 ? 22 : lengthMinutes <= 5 ? 30 : baseScenes.length;

  const cleanTopic = cleanTitle.replace(/^what if\s+/i, '').replace(/[?.!]+$/, '').trim() || 'your life changed overnight';
  const topicWords = prompt.trim().replace(/^what if\s+/i, '').replace(/[?.!]+$/, '').trim() || cleanTopic;
  const uniqueContinuationBeats: Array<{
    text: string;
    pose: ExpressionId;
    cam: AutoBuildBeat['cameraPreset'];
    callout?: string;
    sfx: AutoBuildBeat['sfxCue'];
  }> = [
    {
      text: `You replay the moment twice in your head to be sure ${topicWords.slice(0, 72)} isn't a prank.`,
      pose: 'shocked',
      cam: 'close-up',
      callout: 'NOT A PRANK',
      sfx: 'boom',
    },
    {
      text: `Your closest friend tries to test the new reality out loud and immediately regrets it.`,
      pose: 'talking',
      cam: 'medium',
      callout: 'BAD IDEA',
      sfx: 'whoosh',
    },
    {
      text: `Before long, everyone nearby seems caught up in ${cleanHero}'s strange new situation.`,
      pose: 'neutral',
      cam: 'wide',
      sfx: 'whoosh',
    },
    {
      text: `Someone slides a handwritten note across the desk before you can say another word.`,
      pose: 'pointing',
      cam: 'punch-zoom',
      callout: 'READ THIS',
      sfx: 'boom',
    },
    {
      text: `Every shortcut you used to rely on breaks at the exact moment it matters most.`,
      pose: 'sad',
      cam: 'slow-zoom',
      sfx: 'rain',
    },
    {
      text: `You spot the single detail everyone else missed hiding right in plain sight.`,
      pose: 'pointing',
      cam: 'close-up',
      callout: 'THE CLUE',
      sfx: 'spark',
    },
    {
      text: `Someone steps right into the doorway demanding an honest explanation on the spot.`,
      pose: 'angry',
      cam: 'subtle-shake',
      callout: 'EXPLAIN NOW',
      sfx: 'boom',
    },
    {
      text: `You stop overthinking and lay out the boldest plan you have ever tried on the spot.`,
      pose: 'talking',
      cam: 'medium',
      sfx: 'whoosh',
    },
    {
      text: `Silence falls over the room while the plan either saves everything or blows up.`,
      pose: 'neutral',
      cam: 'slow-zoom',
      callout: 'HOLD BREATH',
      sfx: 'rain',
    },
    {
      text: `Against every odd, the twist flips in your favor right at the decisive moment.`,
      pose: 'laughing',
      cam: 'wide',
      callout: 'PLOT TWIST',
      sfx: 'spark',
    },
    {
      text: `Word spreads fast that ${cleanHero} broke the cycle before anyone else even tried.`,
      pose: 'talking',
      cam: 'medium',
      sfx: 'spark',
    },
    {
      text: `You step back outside into the fresh air, knowing the story is only just getting started.`,
      pose: 'neutral',
      cam: 'wide',
      sfx: 'whoosh',
    },
    {
      text: `A brand-new message lights up your pocket screen with one unanswered question.`,
      pose: 'shocked',
      cam: 'punch-zoom',
      callout: 'PART TWO?',
      sfx: 'boom',
    },
    {
      text: `Neighbors start asking how you stayed calm when the entire block lost its nerve.`,
      pose: 'laughing',
      cam: 'medium',
      sfx: 'whoosh',
    },
    {
      text: `You tuck the evidence away somewhere nobody will think to check until next week.`,
      pose: 'pointing',
      cam: 'close-up',
      callout: 'LOCKED AWAY',
      sfx: 'spark',
    },
    {
      text: `Tomorrow morning looks ordinary again, except now you know the real rules.`,
      pose: 'neutral',
      cam: 'slow-zoom',
      sfx: 'whoosh',
    },
    {
      text: `One careless word in the hallway threatens to undo everything you just rebuilt.`,
      pose: 'sad',
      cam: 'subtle-shake',
      callout: 'CLOSE CALL',
      sfx: 'boom',
    },
    {
      text: `You glance at the exit, count to three, and decide to face the crowd head-on.`,
      pose: 'angry',
      cam: 'close-up',
      sfx: 'whoosh',
    },
    {
      text: `Turns out the person chasing you was trying to protect the exact same secret.`,
      pose: 'shocked',
      cam: 'medium',
      callout: 'UNEXPECTED ALLY',
      sfx: 'spark',
    },
    {
      text: `Together you rewrite the ending so nobody else wakes up trapped in the same loop.`,
      pose: 'talking',
      cam: 'wide',
      sfx: 'spark',
    },
  ];

  const beats: AutoBuildBeat[] = [];
  for (let i = 0; i < desiredFastBeats; i++) {
    const hasBase = i < baseScenes.length;
    const src = hasBase ? baseScenes[i] : undefined;
    const ext = !hasBase ? uniqueContinuationBeats[(i - baseScenes.length) % uniqueContinuationBeats.length] : undefined;
    const loc = src
      ? locations.find((l) => l.id === src.backgroundPreset) ?? locations[i % locations.length]
      : locations[i % locations.length];

    const pose: ExpressionId = src
      ? i === 0
        ? 'neutral'
        : i === Math.floor(desiredFastBeats * 0.72)
        ? 'pointing'
        : i === desiredFastBeats - 1
        ? 'talking'
        : src.expression === 'god-mode' || src.expression === 'angry'
        ? 'shocked'
        : poseCycle[i % poseCycle.length]
      : ext!.pose;

    const cam: AutoBuildBeat['cameraPreset'] = src
      ? src.cameraMotion === 'crash-zoom'
        ? 'punch-zoom'
        : src.cameraMotion === 'shake'
        ? 'subtle-shake'
        : camCycle[i % camCycle.length]
      : ext!.cam;

    const dur =
      lengthMinutes <= 1
        ? Number(Math.max(3.6, Math.min(6.4, 60 / desiredFastBeats + (i % 3 === 0 ? -0.4 : i % 3 === 1 ? 0.4 : 0))).toFixed(1))
        : lengthMinutes <= 5
        ? Number((3.6 + (i % 4) * 0.6).toFixed(1))
        : Math.max(4.5, src?.durationSec ?? 5.2);

    const callout = src
      ? cam === 'punch-zoom'
        ? 'WAIT WHAT?!'
        : cam === 'subtle-shake'
        ? 'IMPACT!'
        : pose === 'pointing'
        ? 'READ THIS'
        : undefined
      : ext!.callout;

    const narration = src
      ? src.narration
      : i >= baseScenes.length + uniqueContinuationBeats.length
      ? `Chapter ${i + 1}: ${ext!.text}`
      : ext!.text;

    beats.push({
      narration,
      durationSec: dur,
      locationId: loc.id,
      pose,
      cameraPreset: cam,
      propOrCallout: callout,
      sfxCue: src
        ? cam === 'subtle-shake' || cam === 'punch-zoom'
          ? 'boom'
          : src.mood === 'rain' || src.mood === 'storm'
          ? 'rain'
          : pose === 'pointing' || pose === 'laughing'
          ? 'spark'
          : 'whoosh'
        : ext!.sfx,
    });
  }

  return {
    videoTitle: cleanTitle,
    hero: {
      name: cleanHero,
      outfit: avatarConfig.outfitStyle || 'hoodie',
      colorDescription: characterAnchor,
    },
    locations,
    beats,
    usedAi: false,
  };
}

export async function generateStructuredBeatPlan(params: {
  prompt: string;
  heroName: string;
  lengthMinutes: number;
  avatarConfig: AvatarConfig;
  characterAnchor: string;
  seed: number;
  settings: ApiSettings;
  rateLimitDelayMs: number;
  signal?: AbortSignal;
  onStatus?: (msg: string) => void;
}): Promise<StructuredBeatPlan> {
  const {
    prompt,
    heroName,
    lengthMinutes,
    avatarConfig,
    characterAnchor,
    seed,
    settings,
    rateLimitDelayMs,
    signal,
    onStatus,
  } = params;

  const canUseAiText = !settings.freeBrowserMode && settings.activeTextProvider !== 'browser';
  if (!canUseAiText) {
    onStatus?.('Offline Mode: compiling Built-in Story Blueprint into fast beats...');
    await sleepAbortable(180, signal);
    return buildLocalStructuredBeatPlan({
      prompt,
      heroName,
      lengthMinutes,
      avatarConfig,
      characterAnchor,
      seed,
    });
  }

  const targetBeats =
    lengthMinutes <= 1 ? 12 : lengthMinutes <= 3 ? 20 : lengthMinutes <= 5 ? 28 : 36;
  const maxUniqueLocs = Math.min(6, Math.max(3, Math.ceil(targetBeats / 4)));

  const systemPrompt = `You are a lead 2D anime YouTube animation director.
Return ONLY valid raw JSON (no markdown commentary) strictly matching this schema:
{
  "videoTitle": "string",
  "hero": { "name": "string", "outfit": "short outfit description", "colorDescription": "hair, eyes, palette colors" },
  "locations": [ { "id": "short-kebab-id", "name": "Location Name", "description": "vivid 16:9 anime scenery without characters" } ],
  "beats": [
    {
      "narration": "punchy 1-2 sentence narration for this beat",
      "durationSec": 4.2,
      "locationId": "must match an id from locations",
      "pose": "neutral|talking|shocked|sad|pointing|laughing",
      "cameraPreset": "wide|medium|close-up|slow-zoom|punch-zoom|subtle-shake",
      "propOrCallout": "optional short manga callout e.g. 'NO WAY!' or omit",
      "sfxCue": "whoosh|boom|rain|spark|none"
    }
  ]
}
Rules:
1. Reuse ${maxUniqueLocs} unique locations across all ${targetBeats} beats so backgrounds stay cohesive and zero API calls are wasted.
2. Make beats fast 3 to 6 second visual cuts (durationSec between 3.0 and 6.0).
3. Vary pose across neutral, talking, shocked, sad, pointing, and laughing to showcase expressive anime acting.`;

  const userPrompt = `Story Prompt: ${prompt.trim()}
Suggested Hero Name: ${heroName.trim() || 'Kai'}
Target Runtime: ${lengthMinutes} minute(s)
Generate exactly ${targetBeats} fast visual beats and up to ${maxUniqueLocs} unique locations.`;

  try {
    onStatus?.(`Calling ${settings.activeTextProvider.toUpperCase()} for structured Beat Plan JSON...`);
    const raw = await withExponentialBackoff(
      () => generateTextWithProvider(settings, systemPrompt, userPrompt),
      {
        maxRetries: 2,
        baseDelayMs: Math.max(1200, rateLimitDelayMs),
        signal,
        onRetryWait: (sec, attempt) =>
          onStatus?.(`Script AI rate-limited — exponential backoff retry #${attempt} in ${sec}s...`),
      }
    );
    throwIfAborted(signal);

    let parsed: unknown = null;
    let firstErrors: string[] = [];
    try {
      parsed = extractJsonObject(raw);
      const checked = validateAndNormalizeBeatPlan(parsed, prompt, heroName, lengthMinutes);
      if (checked.ok) return checked.plan;
      firstErrors = checked.errors;
    } catch (parseErr) {
      firstErrors = [parseErr instanceof Error ? parseErr.message : 'Malformed JSON syntax'];
    }

    // Automatic 1-shot JSON Repair Pass
    onStatus?.(`Repairing malformed Script AI JSON (${firstErrors[0]})...`);
    await sleepAbortable(Math.min(2500, rateLimitDelayMs), signal);
    const repairRaw = await withExponentialBackoff(
      () =>
        generateTextWithProvider(
          settings,
          'Fix the malformed JSON below so it strictly validates against the beat-plan schema. Return ONLY raw valid JSON.',
          `Validation errors:\n- ${firstErrors.join('\n- ')}\n\nOriginal output:\n${raw.slice(0, 6000)}`
        ),
      {
        maxRetries: 1,
        baseDelayMs: Math.max(1200, rateLimitDelayMs),
        signal,
      }
    );
    const repairedParsed = extractJsonObject(repairRaw);
    const repairedCheck = validateAndNormalizeBeatPlan(
      repairedParsed,
      prompt,
      heroName,
      lengthMinutes
    );
    if (repairedCheck.ok) return repairedCheck.plan;
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  onStatus?.('Script AI fallback: generating structured local beat plan...');
  return buildLocalStructuredBeatPlan({
    prompt,
    heroName,
    lengthMinutes,
    avatarConfig,
    characterAnchor,
    seed,
  });
}

function mapCameraPresetToMotion(preset: AutoBuildBeat['cameraPreset']): {
  cameraMotion: CameraMotionId;
  cameraFraming: 'wide' | 'medium' | 'close-up';
} {
  switch (preset) {
    case 'wide':
      return { cameraMotion: 'pull-out', cameraFraming: 'wide' };
    case 'close-up':
      return { cameraMotion: 'zoom-in', cameraFraming: 'close-up' };
    case 'punch-zoom':
      return { cameraMotion: 'crash-zoom', cameraFraming: 'close-up' };
    case 'subtle-shake':
      return { cameraMotion: 'shake', cameraFraming: 'medium' };
    case 'slow-zoom':
      return { cameraMotion: 'zoom-in', cameraFraming: 'medium' };
    case 'medium':
    default:
      return { cameraMotion: 'pan-right', cameraFraming: 'medium' };
  }
}

export function mapBeatPoseToPackKey(pose: ExpressionId): PosePackKey {
  if (pose === 'laughing') return 'laughing';
  if (pose === 'pointing') return 'pointing';
  if (pose === 'shocked') return 'shocked';
  if (pose === 'sad') return 'sad';
  if (pose === 'talking') return 'talking';
  if (pose === 'angry' || pose === 'god-mode') return 'pointing';
  return 'neutral';
}

export interface RunAutoBuildOrchestratorParams {
  prompt: string;
  buildMode: 'quick' | 'complete-ai';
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
  referenceImage: string | null;
  settings: ApiSettings;
  storyBase: StoryProject;
  initialCheckpoint?: AutoBuildCheckpoint | null;
  signal?: AbortSignal;
  onProgress: (info: AutoBuildProgressUpdate) => void;
  onStepState: (stepIdx: 0 | 1 | 2 | 3 | 4, status: 'idle' | 'running' | 'done' | 'error', detail: string) => void;
  onPoseReady: (pose: PosePackKey, url: string) => void;
  onLocationReady: (locationId: string, url: string) => void;
  onCheckpointSaved: (checkpoint: AutoBuildCheckpoint) => void;
}

export async function runAutoBuildOrchestrator(
  params: RunAutoBuildOrchestratorParams
): Promise<{
  project: StoryProject;
  createdAssets: StudioAsset[];
  voiceMode: 'openai-tts' | 'device-fallback';
}> {
  const {
    prompt,
    buildMode,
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
    referenceImage,
    settings,
    storyBase,
    initialCheckpoint,
    signal,
    onProgress,
    onStepState,
    onPoseReady,
    onLocationReady,
    onCheckpointSaved,
  } = params;

  const style = HAND_DRAWN_STYLES.find((s) => s.id === styleId) ?? HAND_DRAWN_STYLES[0];
  const narrator = NARRATOR_PRESETS.find((n) => n.id === narratorPreset) ?? NARRATOR_PRESETS[0];
  const { genWidth, genHeight } = getResolutionDimensions(preferredQuality);
  const usePollinationsFallback = shouldUseTextOnlyFreeTier(settings);
  const allowPaidImages =
    !settings.freeBrowserMode &&
    settings.activeImageProvider !== 'browser' &&
    !usePollinationsFallback;

  const checkpoint: AutoBuildCheckpoint = initialCheckpoint
    ? {
        ...initialCheckpoint,
        posePack: { ...initialCheckpoint.posePack },
        locationBackgrounds: { ...initialCheckpoint.locationBackgrounds },
        audioByBeatIndex: { ...initialCheckpoint.audioByBeatIndex },
        createdAssets: [...(initialCheckpoint.createdAssets || [])],
      }
    : {
        id: 'active',
        prompt,
        buildMode,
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
        updatedAt: Date.now(),
      };

  const persistCheckpoint = async () => {
    checkpoint.updatedAt = Date.now();
    await saveAutoBuildCheckpoint(checkpoint);
    onCheckpointSaved({ ...checkpoint });
  };

  // =========================================================================
  // STEP 1: Script & Visual Beat Plan
  // =========================================================================
  if (checkpoint.completedStep < 1 || !checkpoint.beatPlan) {
    onStepState(0, 'running', 'Generating strict JSON beat plan & unique locations...');
    onProgress({
      stepIndex: 0,
      overallPercent: 6,
      currentItemLabel: 'Step 1/5 · Scripting fast visual beats...',
      etaSeconds: allowPaidImages ? 35 : 8,
    });

    const anchor =
      storyBase.characterAnchor?.trim() || buildCharacterAnchor(avatarConfig, heroName);
    const plan = await generateStructuredBeatPlan({
      prompt,
      heroName,
      lengthMinutes,
      avatarConfig,
      characterAnchor: anchor,
      seed: consistentSeed,
      settings,
      rateLimitDelayMs,
      signal,
      onStatus: (msg) => onStepState(0, 'running', msg),
    });

    checkpoint.beatPlan = plan;
    checkpoint.completedStep = 1;
    await persistCheckpoint();
  }

  const beatPlan = checkpoint.beatPlan!;
  const lockedAvatarAnchor = buildCharacterAnchor(avatarConfig, beatPlan.hero.name || heroName);
  const heroAnchor = `${lockedAvatarAnchor}, ${beatPlan.hero.outfit}, ${beatPlan.hero.colorDescription}`;
  onStepState(
    0,
    'done',
    `${beatPlan.beats.length} beats · ${beatPlan.locations.length} unique locations (${beatPlan.usedAi ? 'AI JSON' : 'Story Blueprint'})`
  );

  // =========================================================================
  // STEP 2: Reusable Character Pose Pack (Consistency Lock — 6 Poses)
  // =========================================================================
  // Replay already-saved poses into UI immediately on resume
  for (const spec of POSE_PACK_SPECS) {
    const existing = checkpoint.posePack[spec.key];
    if (existing) onPoseReady(spec.key, existing);
  }

  if (checkpoint.completedStep < 2) {
    onStepState(1, 'running', 'Generating locked 6-pose Hero Pose Pack...');
    let poseQuotaBlocked = false;

    for (let i = 0; i < POSE_PACK_SPECS.length; i++) {
      throwIfAborted(signal);
      const spec = POSE_PACK_SPECS[i];
      if (checkpoint.posePack[spec.key]) {
        onPoseReady(spec.key, checkpoint.posePack[spec.key]!);
        continue;
      }

      const existingProjectPose =
        storyBase.consistentSeed === consistentSeed ? storyBase.posePack?.[spec.key] : undefined;
      const indexedCachedPose = await getCachedMedia(`pose:${consistentSeed}:${spec.key}`);
      const reusablePose = existingProjectPose || indexedCachedPose;

      if (reusablePose) {
        await predecodeImageUrl(reusablePose);
        checkpoint.posePack[spec.key] = reusablePose;
        onPoseReady(spec.key, reusablePose);
        await persistCheckpoint();
        continue;
      }

      const pct = 18 + Math.round((i / POSE_PACK_SPECS.length) * 24);
      onProgress({
        stepIndex: 1,
        overallPercent: pct,
        currentItemLabel: `Step 2/5 · Pose ${i + 1}/6: ${spec.label}`,
        etaSeconds: allowPaidImages || usePollinationsFallback ? (POSE_PACK_SPECS.length - i) * 3 : 2,
      });
      onStepState(1, 'running', `Generating pose ${i + 1}/6: ${spec.label}...`);

      let poseUrl = '';
      const styleAddendum = style.id === 'manhwa' ? '' : `, ${style.promptAddendum}`;
      const posePrompt = `${buildAnimeCharacterPortraitPrompt({
        characterAnchor: heroAnchor,
        expression: spec.key,
        customPose: `${spec.promptDetail}, seed lock ${consistentSeed}`,
        backgroundMode: 'chroma',
      })}${styleAddendum}`;

      if (allowPaidImages && !poseQuotaBlocked) {
        try {
          if (i > 0) await sleepAbortable(rateLimitDelayMs, signal);
          const rawUrl = await withExponentialBackoff(
            () =>
              generateImageWithProvider(settings, posePrompt, {
                aspectRatio: '1:1',
                referenceImageDataUrl: referenceImage || checkpoint.posePack.neutral || null,
                resolutionTier: '1080p',
                negativePrompt: CLEAN_2D_NEGATIVE_PROMPT,
                seed: consistentSeed,
              }),
            {
              maxRetries: 2,
              baseDelayMs: Math.max(1500, rateLimitDelayMs),
              signal,
              onRetryWait: (sec) =>
                onStepState(1, 'running', `429 rate-limit on ${spec.label} — retrying in ${sec}s...`),
            }
          );
          poseUrl = await chromaKeyToTransparentDataUrl(rawUrl, 640);
        } catch (err) {
          if (signal?.aborted) throw err;
          if (isQuotaOrLimitZeroError(err)) poseQuotaBlocked = true;
        }
      } else if (!settings.freeBrowserMode && usePollinationsFallback && !poseQuotaBlocked) {
        // Render Pose 1 cleanly and reuse cel sprites for remaining poses to avoid 429 stalls.
        try {
          const fallbackCel = await buildAvatarPoseDataUrl(avatarConfig, spec.key, 512);
          if (i === 0) {
            const resolved = await resolveFreeImageWithFallback(
              posePrompt,
              consistentSeed,
              fallbackCel,
              {
                width: 512,
                height: 512,
                negativePrompt: CLEAN_2D_NEGATIVE_PROMPT,
                allowSolidBg: true,
                skipCooldownWait: true,
                signal,
                onQueueStatus: (st) => {
                  if (st.message) onStepState(1, 'running', `Pose ${spec.label} · ${st.message}`);
                },
              }
            );
            if (!resolved.isFallback && !resolved.rateLimited) {
              poseUrl = await chromaKeyToTransparentDataUrl(resolved.url, 640);
            } else {
              poseUrl = fallbackCel;
              if (resolved.rateLimited) poseQuotaBlocked = true;
            }
          } else {
            poseUrl = fallbackCel;
          }
        } catch {
          poseQuotaBlocked = true;
        }
      }

      if (!poseUrl) {
        poseUrl = await buildAvatarPoseDataUrl(avatarConfig, spec.key, 512);
      }

      await predecodeImageUrl(poseUrl);
      await putCachedMedia(`pose:${consistentSeed}:${spec.key}`, poseUrl, 'image');
      checkpoint.posePack[spec.key] = poseUrl;

      const assetId = `pose-${consistentSeed}-${spec.key}`;
      if (!checkpoint.createdAssets.some((a) => a.id === assetId)) {
        checkpoint.createdAssets.unshift({
          id: assetId,
          type: 'sprite',
          name: `${beatPlan.hero.name} · ${spec.label}`,
          url: poseUrl,
          expression: spec.key,
          backgroundMode: 'transparent',
          source: allowPaidImages ? 'ai' : 'canvas',
          createdAt: Date.now(),
        });
      }

      onPoseReady(spec.key, poseUrl);
      await persistCheckpoint();
    }

    checkpoint.completedStep = 2;
    await persistCheckpoint();
  }
  onStepState(1, 'done', '6 locked Hero poses ready & transparent');

  // =========================================================================
  // STEP 3: Unique Scene Backgrounds (Deduplicated — No Wasted Calls)
  // =========================================================================
  const usedLocIds = new Set(beatPlan.beats.map((b) => b.locationId));
  const uniqueLocations = beatPlan.locations.filter((l) => usedLocIds.has(l.id));
  const locsToRender = uniqueLocations.length > 0 ? uniqueLocations : beatPlan.locations;

  for (const loc of locsToRender) {
    const existingBg = checkpoint.locationBackgrounds[loc.id];
    if (existingBg) onLocationReady(loc.id, existingBg);
  }

  if (checkpoint.completedStep < 3) {
    onStepState(2, 'running', `Generating ${locsToRender.length} unique locations (deduplicated)...`);
    let bgQuotaBlocked = false;

    for (let i = 0; i < locsToRender.length; i++) {
      throwIfAborted(signal);
      const loc = locsToRender[i];
      if (checkpoint.locationBackgrounds[loc.id]) {
        onLocationReady(loc.id, checkpoint.locationBackgrounds[loc.id]);
        continue;
      }

      const pct = 44 + Math.round((i / Math.max(1, locsToRender.length)) * 28);
      onProgress({
        stepIndex: 2,
        overallPercent: pct,
        currentItemLabel: `Step 3/5 · Location ${i + 1}/${locsToRender.length}: ${loc.name}`,
        etaSeconds: allowPaidImages ? (locsToRender.length - i) * 3 : 2,
      });
      onStepState(2, 'running', `Rendering unique backdrop ${i + 1}/${locsToRender.length}: ${loc.name}...`);

      const exactPreset = BACKGROUND_PRESETS.find((b) => b.id === loc.id);
      const presetFallback = exactPreset ?? BACKGROUND_PRESETS[i % BACKGROUND_PRESETS.length];
      const fallbackUrl = resolveBackgroundUrl(exactPreset ? exactPreset.id : loc.id) || resolveBackgroundUrl(presetFallback.id);
      const styleAddendum = style.id === 'manhwa' ? '' : ` ${style.promptAddendum}`;
      const bgPrompt = `${CLEAN_2D_BG_WRAPPER}.${styleAddendum} Wide 16:9 background: ${loc.description}. Clean lower-center negative space for foreground character sprite.`;

      let bgUrl = '';

      if (allowPaidImages && !bgQuotaBlocked) {
        try {
          if (i > 0) await sleepAbortable(rateLimitDelayMs, signal);
          const rawBg = await withExponentialBackoff(
            () =>
              generateImageWithProvider(settings, bgPrompt, {
                aspectRatio: '16:9',
                resolutionTier: preferredQuality,
                negativePrompt: CLEAN_2D_NEGATIVE_PROMPT,
                seed: consistentSeed + 100 + i * 19,
              }),
            {
              maxRetries: 2,
              baseDelayMs: Math.max(1500, rateLimitDelayMs),
              signal,
              onRetryWait: (sec) =>
                onStepState(2, 'running', `429 limit on ${loc.name} — backing off ${sec}s...`),
            }
          );
          bgUrl = await imageUrlToCachedDataUrl(rawBg, genWidth);
        } catch (err) {
          if (signal?.aborted) throw err;
          if (isQuotaOrLimitZeroError(err)) bgQuotaBlocked = true;
        }
      } else if (!settings.freeBrowserMode && usePollinationsFallback && !bgQuotaBlocked) {
        const resolved = await resolveFreeImageWithFallback(
          bgPrompt,
          consistentSeed + 100 + i * 19,
          fallbackUrl,
          {
            width: genWidth,
            height: genHeight,
            negativePrompt: CLEAN_2D_NEGATIVE_PROMPT,
            signal,
            onQueueStatus: (st) => {
              if (st.message) {
                onStepState(2, 'running', `Location ${i + 1}/${locsToRender.length} · ${st.message}`);
              }
            },
          }
        );
        if (!resolved.isFallback && !resolved.rateLimited) {
          bgUrl = await imageUrlToCachedDataUrl(resolved.url, genWidth);
        } else if (resolved.rateLimited) {
          bgQuotaBlocked = true;
        }
      }

      if (!bgUrl) {
        bgUrl = await imageUrlToCachedDataUrl(fallbackUrl, 1280);
      }

      await predecodeImageUrl(bgUrl);
      await putCachedMedia(`loc:${consistentSeed}:${loc.id}`, bgUrl, 'image');
      checkpoint.locationBackgrounds[loc.id] = bgUrl;

      const assetId = `loc-${consistentSeed}-${loc.id}`;
      if (!checkpoint.createdAssets.some((a) => a.id === assetId)) {
        checkpoint.createdAssets.unshift({
          id: assetId,
          type: 'background',
          name: `${loc.name} (${preferredQuality.toUpperCase()})`,
          url: bgUrl,
          prompt: bgPrompt,
          resolution: preferredQuality,
          source: allowPaidImages ? 'ai' : 'starter',
          createdAt: Date.now(),
        });
      }

      onLocationReady(loc.id, bgUrl);
      await persistCheckpoint();
    }

    checkpoint.completedStep = 3;
    await persistCheckpoint();
  }
  onStepState(2, 'done', `${locsToRender.length} unique backgrounds cached & pre-decoded`);

  // =========================================================================
  // STEP 4: Voiceover Audio Generation (OpenAI TTS MP3 -> IndexedDB or Device Fallback)
  // =========================================================================
  const hasOpenAiKey = Boolean(settings.openaiKey.trim());
  let voiceMode: 'openai-tts' | 'device-fallback' = hasOpenAiKey ? 'openai-tts' : 'device-fallback';

  if (checkpoint.completedStep < 4) {
    if (hasOpenAiKey) {
      onStepState(3, 'running', `Generating OpenAI TTS narration MP3s (0/${beatPlan.beats.length})...`);
      for (let i = 0; i < beatPlan.beats.length; i++) {
        throwIfAborted(signal);
        if (checkpoint.audioByBeatIndex[i]) continue;

        const beat = beatPlan.beats[i];
        const pct = 74 + Math.round((i / Math.max(1, beatPlan.beats.length)) * 18);
        onProgress({
          stepIndex: 3,
          overallPercent: pct,
          currentItemLabel: `Step 4/5 · Voiceover beat ${i + 1}/${beatPlan.beats.length}`,
          etaSeconds: Math.max(1, beatPlan.beats.length - i),
        });
        onStepState(
          3,
          'running',
          `Generating MP3 voiceover ${i + 1}/${beatPlan.beats.length} (${narrator.openaiVoice})...`
        );

        try {
          if (i > 0) await sleepAbortable(Math.min(1800, rateLimitDelayMs), signal);
          const blob = await withExponentialBackoff(
            () =>
              generateOpenAITTS(
                settings.openaiKey,
                beat.narration,
                narrator.openaiVoice,
                narrator.rate
              ),
            {
              maxRetries: 2,
              baseDelayMs: Math.max(1200, rateLimitDelayMs),
              signal,
              onRetryWait: (sec) =>
                onStepState(3, 'running', `TTS rate-limited on beat ${i + 1} — retrying in ${sec}s...`),
            }
          );
          const dataUrl = await blobToDataUrl(blob);
          if (dataUrl) {
            await putCachedMedia(`audio:${consistentSeed}:${i}`, dataUrl, 'audio');
            checkpoint.audioByBeatIndex[i] = dataUrl;
            await persistCheckpoint();
          }
        } catch (err) {
          if (signal?.aborted) throw err;
          if (isQuotaOrLimitZeroError(err) && i === 0) {
            voiceMode = 'device-fallback';
            break;
          }
        }
      }
    } else {
      onProgress({
        stepIndex: 3,
        overallPercent: 86,
        currentItemLabel: 'Step 4/5 · Device live voiceover + Web Audio SFX configured',
        etaSeconds: 1,
      });
      await sleepAbortable(150, signal);
    }

    checkpoint.voiceMode = voiceMode;
    checkpoint.completedStep = 4;
    await persistCheckpoint();
  } else {
    voiceMode = checkpoint.voiceMode || (hasOpenAiKey ? 'openai-tts' : 'device-fallback');
  }

  const generatedAudioCount = Object.keys(checkpoint.audioByBeatIndex).length;
  onStepState(
    3,
    'done',
    generatedAudioCount > 0
      ? `${generatedAudioCount}/${beatPlan.beats.length} MP3 voice tracks cached in IndexedDB`
      : 'Device live voice preview active (optional MP3 upload / OpenAI key)'
  );

  // =========================================================================
  // STEP 5: Auto-Assemble 4-Track Timeline & Pre-Warm Decode Cache
  // =========================================================================
  onStepState(4, 'running', 'Assembling 4-track Timeline & pre-decoding media...');
  onProgress({
    stepIndex: 4,
    overallPercent: 94,
    currentItemLabel: 'Step 5/5 · Populating Background, Character, Subtitles & Audio tracks...',
    etaSeconds: 1,
  });

  const neutralFallbackPose =
    checkpoint.posePack.neutral || (await buildAvatarPoseDataUrl(avatarConfig, 'neutral', 512));

  const scenes: TimelineScene[] = beatPlan.beats.map((beat, idx) => {
    const poseKey = mapBeatPoseToPackKey(beat.pose);
    const spriteUrl = checkpoint.posePack[poseKey] || neutralFallbackPose;
    const bgUrl =
      checkpoint.locationBackgrounds[beat.locationId] ||
      Object.values(checkpoint.locationBackgrounds)[0] ||
      resolveBackgroundUrl('night-rooftop');
    const locObj = beatPlan.locations.find((l) => l.id === beat.locationId);
    const { cameraMotion, cameraFraming } = mapCameraPresetToMotion(beat.cameraPreset);
    const isGod = beat.pose === 'god-mode';
    const mood: SceneMoodId = isGod
      ? 'power'
      : beat.sfxCue === 'rain'
      ? 'rain'
      : beat.pose === 'angry'
      ? 'embers'
      : beat.pose === 'sad'
      ? 'calm'
      : 'dramatic';
    const transitionType: SceneTransitionId =
      beat.cameraPreset === 'punch-zoom'
        ? 'panel-wipe'
        : beat.cameraPreset === 'subtle-shake'
        ? 'flash-white'
        : beat.pose === 'shocked'
        ? 'zoom-through'
        : 'crossfade';

    return {
      id: `scene-${Date.now()}-${idx}-${consistentSeed % 997}`,
      chapterNumber: idx + 1,
      chapterTitle: locObj?.name || `Scene ${idx + 1}`,
      narration: beat.narration,
      expression: beat.pose,
      backgroundPreset:
        BACKGROUND_PRESETS.find((b) => b.id === beat.locationId)?.id || 'night-rooftop',
      backgroundUrl: bgUrl,
      spriteUrl,
      spriteOpenUrl: spriteUrl,
      resolutionTag: preferredQuality,
      durationSec: beat.durationSec,
      cameraMotion,
      cameraFraming,
      propOrCallout: beat.propOrCallout,
      sfxCue: beat.sfxCue,
      characterX: 0,
      characterScale: 1,
      flipHorizontal: false,
      lipSync: true,
      audioUrl: checkpoint.audioByBeatIndex[idx],
      cameraNote: `${beat.cameraPreset} · ${locObj?.name || beat.locationId}`,
      powerAura: isGod,
      visualPrompt: locObj?.description,
      mood,
      transitionType,
      locationId: beat.locationId,
      useVectorArt: false,
      characterMotion: (
        [
          'enter-left',
          'walk-left-right',
          'close-up-step-in',
          'step-back',
          'dash-run',
          'enter-right',
          'walk-right-left',
          'stand-idle',
          'exit-right',
        ] as CharacterMotionId[]
      )[idx % 9],
    };
  });

  // Pre-warm decode cache across all assembled URLs so Stage switches zero-flash
  const allDecodeUrls = Array.from(
    new Set([
      ...scenes.map((s) => s.backgroundUrl),
      ...scenes.map((s) => s.spriteUrl),
    ])
  ).filter(Boolean);
  await Promise.allSettled(allDecodeUrls.map((u) => predecodeImageUrl(u)));

  const project: StoryProject = {
    ...storyBase,
    title: beatPlan.videoTitle,
    protagonistName: beatPlan.hero.name,
    lengthMinutes,
    styleId,
    narratorPreset,
    subtitleStyle: storyBase.subtitleStyle || 'youtube',
    characterAnchor: heroAnchor,
    consistentSeed,
    autoBuildMode: buildMode,
    completeAiPrompt: buildMode === 'complete-ai' ? prompt : storyBase.completeAiPrompt,
    preferredQuality,
    rateLimitDelayMs,
    posePack: { ...checkpoint.posePack },
    sfxVolume: storyBase.sfxVolume ?? 0.55,
    autoBgmEnabled,
    bgmVolume: storyBase.bgmVolume ?? 0.34,
    bgmMood,
    cinematicBars,
    autoChapterCards,
    autoSpeedLines,
    autoOutroCard,
    paperGrainInkContrast: storyBase.paperGrainInkContrast !== false,
    scenes,
    updatedAt: Date.now(),
  };

  checkpoint.completedStep = 5;
  await persistCheckpoint();

  onProgress({
    stepIndex: 4,
    overallPercent: 100,
    currentItemLabel: `Complete · ${scenes.length} beats ready on 4-track Timeline`,
    etaSeconds: 0,
  });
  onStepState(4, 'done', `${scenes.length} scenes assembled onto all 4 tracks`);

  return {
    project,
    createdAssets: checkpoint.createdAssets,
    voiceMode,
  };
}
