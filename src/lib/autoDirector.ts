import {
  CameraMotionId,
  CharacterMotionId,
  SceneMoodId,
  SceneTransitionId,
  TimelineScene,
} from '../types/studio';

const CAMERA_POOL: CameraMotionId[] = [
  'zoom-in',
  'pan-right',
  'pull-out',
  'pan-left',
  'crash-zoom',
  'static',
];

const CHAR_MOTION_POOL: CharacterMotionId[] = [
  'enter-left',
  'close-up-step-in',
  'walk-right-left',
  'enter-right',
  'walk-left-right',
  'step-back',
  'dash-run',
  'exit-right',
];

function pickCalloutForNarration(text: string, idx: number, total: number): string | undefined {
  const lower = text.toLowerCase();
  if (idx === 0) return undefined;
  if (/\b(wait what|impossible|what just happened|no way|freeze|froze)\b/.test(lower)) {
    return 'WAIT WHAT?!';
  }
  if (/\b(secret|truth|revealed|billionaire|god|hidden|disguise|actually)\b/.test(lower)) {
    return 'SECRET REVEALED';
  }
  if (/\b(too late|time ran out|over|finished|done for|goodbye)\b/.test(lower)) {
    return 'TOO LATE';
  }
  if (/\b(betray|lied|stole|backstab|trap)\b/.test(lower)) {
    return 'BETRAYAL';
  }
  if (/\b(run|chase|escape|dash|sprint|rush)\b/.test(lower)) {
    return 'NO ESCAPE';
  }
  if (idx === total - 1) return 'TO BE CONTINUED';
  return undefined;
}

/**
 * 100% Free Pro Auto-Director: analyzes every scene's narration & mood to assign
 * non-repeating camera cuts, dynamic character movement choreography, twist callouts,
 * impact transitions, SFX cues, and natural ~145 wpm durations.
 */
export function autoDirectScenes(scenes: TimelineScene[]): TimelineScene[] {
  let prevCam: CameraMotionId | null = null;
  let prevMotion: CharacterMotionId | null = null;

  return scenes.map((scene, idx) => {
    const lower = scene.narration.toLowerCase();
    const isAction = /\b(run|dash|sprint|chase|fight|slam|punch|explode|shatter|strike|lightning|crash|fast)\b/.test(lower);
    const isTwist = /\b(wait what|secret|truth|impossible|shock|sudden|revealed|froze|billionaire|god|betray|never knew)\b/.test(lower);
    const isSad = /\b(cry|tears|alone|sorry|empty|quiet|lost|cold|hurt|broken|silence)\b/.test(lower);
    const isNightRain = /\b(rain|storm|thunder|midnight|night|dark|alley|neon|wet)\b/.test(lower);

    let cameraMotion: CameraMotionId;
    if (isAction) {
      cameraMotion = prevCam === 'crash-zoom' ? 'shake' : 'crash-zoom';
    } else if (isTwist) {
      cameraMotion = prevCam === 'shake' ? 'crash-zoom' : 'shake';
    } else if (isSad) {
      cameraMotion = prevCam === 'pull-out' ? 'zoom-in' : 'pull-out';
    } else {
      cameraMotion = CAMERA_POOL[idx % CAMERA_POOL.length];
      if (cameraMotion === prevCam) {
        cameraMotion = CAMERA_POOL[(idx + 1) % CAMERA_POOL.length];
      }
    }
    prevCam = cameraMotion;

    let characterMotion: CharacterMotionId;
    if (idx === 0) {
      characterMotion = 'enter-left';
    } else if (idx === scenes.length - 1) {
      characterMotion = 'exit-right';
    } else if (isAction) {
      characterMotion = prevMotion === 'dash-run' ? 'walk-left-right' : 'dash-run';
    } else if (isTwist) {
      characterMotion = prevMotion === 'step-back' ? 'close-up-step-in' : 'step-back';
    } else {
      characterMotion = CHAR_MOTION_POOL[idx % CHAR_MOTION_POOL.length];
      if (characterMotion === prevMotion) {
        characterMotion = CHAR_MOTION_POOL[(idx + 2) % CHAR_MOTION_POOL.length];
      }
    }
    prevMotion = characterMotion;

    let transitionType: SceneTransitionId = scene.transitionType || 'crossfade';
    if (isTwist) transitionType = 'flash-white';
    else if (isAction) transitionType = idx % 2 === 0 ? 'zoom-through' : 'panel-wipe';
    else if (isSad) transitionType = 'crossfade';
    else transitionType = idx % 3 === 0 ? 'panel-wipe' : 'crossfade';

    const mood: SceneMoodId = scene.expression === 'god-mode' || scene.powerAura
      ? 'power'
      : isNightRain
      ? /\b(storm|thunder|lightning)\b/.test(lower)
        ? 'storm'
        : 'rain'
      : isAction
      ? 'embers'
      : isSad
      ? 'calm'
      : 'dramatic';

    const sfxCue: TimelineScene['sfxCue'] = isTwist
      ? 'boom'
      : isAction
      ? 'spark'
      : mood === 'rain' || mood === 'storm'
      ? 'rain'
      : 'whoosh';

    const words = scene.narration.trim().split(/\s+/).filter(Boolean).length;
    const naturalDur = scene.audioUrl
      ? scene.durationSec
      : Math.max(3.6, Math.min(18, Math.round((words / 152) * 60 * 10) / 10));

    const autoStamp = pickCalloutForNarration(scene.narration, idx, scenes.length);

    return {
      ...scene,
      chapterNumber: idx + 1,
      cameraMotion,
      characterMotion,
      cameraFraming: isTwist ? 'close-up' : isSad ? 'wide' : idx % 4 === 0 ? 'wide' : 'medium',
      transitionType,
      mood,
      sfxCue,
      durationSec: naturalDur,
      powerAura: scene.powerAura || scene.expression === 'god-mode' || (isTwist && /\b(power|god|awaken|lightning|energy)\b/.test(lower)),
      propOrCallout: autoStamp ?? scene.propOrCallout,
      flipHorizontal:
        characterMotion === 'enter-right' || characterMotion === 'walk-right-left'
          ? false
          : scene.flipHorizontal,
    };
  });
}

export function applyIFNationDirectorPreset(scenes: TimelineScene[]): {
  scenes: TimelineScene[];
  colorGrade: 'cyber-noir';
  autoSpeedLines: true;
  autoChapterCards: true;
  autoOutroCard: true;
  autoBgmEnabled: true;
  bgmMood: 'dark-piano';
  paperGrainInkContrast: true;
} {
  return {
    scenes: autoDirectScenes(scenes),
    colorGrade: 'cyber-noir',
    autoSpeedLines: true,
    autoChapterCards: true,
    autoOutroCard: true,
    autoBgmEnabled: true,
    bgmMood: 'dark-piano',
    paperGrainInkContrast: true,
  };
}

