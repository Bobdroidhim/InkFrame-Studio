import { MusicTrackMoodId, SceneMoodId, TimelineScene } from '../types/studio';

/**
 * Built-In Web Audio SFX, Tension Riser & Multi-Mood Auto-Ducked BGM Synthesizer.
 * Generates zero-asset cinematic whooshes, whip-pans, bass sub-drops, tension risers,
 * rain atmosphere, and 3 studio soundtracks (Dark Piano, Epic Synth, Mystery Lo-Fi)
 * with automatic dialogue ducking — routed both to live playback AND MediaRecorder export.
 */

function createNoiseBuffer(audioCtx: BaseAudioContext, seconds = 2.5): AudioBuffer {
  const sampleRate = audioCtx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * seconds));
  const buffer = audioCtx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.950 * b2 + white * 0.048;
    data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.08) * 1.4));
  }
  return buffer;
}

export function triggerWhoosh(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
  whenSec: number,
  volume = 0.25,
  whipStyle = false
): void {
  if (volume <= 0.001) return;
  try {
    const noise = audioCtx.createBufferSource();
    noise.buffer = createNoiseBuffer(audioCtx, 0.55);

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(whipStyle ? 2.4 : 1.4, whenSec);
    filter.frequency.setValueAtTime(whipStyle ? 340 : 220, whenSec);
    filter.frequency.exponentialRampToValueAtTime(whipStyle ? 2400 : 1650, whenSec + 0.12);
    filter.frequency.exponentialRampToValueAtTime(240, whenSec + (whipStyle ? 0.3 : 0.42));

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, whenSec);
    gain.gain.linearRampToValueAtTime((whipStyle ? 0.36 : 0.28) * volume, whenSec + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.0001, whenSec + (whipStyle ? 0.34 : 0.46));

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(destination);

    noise.start(whenSec);
    noise.stop(whenSec + 0.5);
  } catch {
    // Ignore audio scheduling errors safely
  }
}

export function triggerBassBoom(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
  whenSec: number,
  volume = 0.45
): void {
  if (volume <= 0.001) return;
  try {
    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, whenSec);
    osc.frequency.exponentialRampToValueAtTime(28, whenSec + 0.68);

    const punch = audioCtx.createOscillator();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(240, whenSec);
    punch.frequency.exponentialRampToValueAtTime(52, whenSec + 0.14);

    const punchGain = audioCtx.createGain();
    punchGain.gain.setValueAtTime(0.0001, whenSec);
    punchGain.gain.linearRampToValueAtTime(0.24 * volume, whenSec + 0.008);
    punchGain.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.16);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, whenSec);
    gain.gain.linearRampToValueAtTime(0.52 * volume, whenSec + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.88);

    osc.connect(gain);
    gain.connect(destination);
    punch.connect(punchGain);
    punchGain.connect(destination);

    osc.start(whenSec);
    osc.stop(whenSec + 0.9);
    punch.start(whenSec);
    punch.stop(whenSec + 0.18);
  } catch {
    // Ignore audio scheduling errors safely
  }
}

export function triggerTensionRiser(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
  endAtSec: number,
  durationSec = 1.25,
  volume = 0.28
): void {
  const startSec = Math.max(audioCtx.currentTime, endAtSec - durationSec);
  const actualDur = endAtSec - startSec;
  if (actualDur < 0.25 || volume <= 0.001) return;
  try {
    const noise = audioCtx.createBufferSource();
    noise.buffer = createNoiseBuffer(audioCtx, actualDur + 0.2);

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(3.2, startSec);
    filter.frequency.setValueAtTime(190, startSec);
    filter.frequency.exponentialRampToValueAtTime(2400, endAtSec);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, startSec);
    gain.gain.exponentialRampToValueAtTime(0.24 * volume, endAtSec - 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, endAtSec + 0.05);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(destination);

    noise.start(startSec);
    noise.stop(endAtSec + 0.08);
  } catch {
    // Ignore audio scheduling errors safely
  }
}

export function triggerTensionHeartbeat(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
  endAtSec: number,
  volume = 0.34
): void {
  if (volume <= 0.001) return;
  try {
    // Double-thump heartbeat pulse leading right into a dramatic twist reveal
    const beats = [endAtSec - 1.55, endAtSec - 1.32, endAtSec - 0.72, endAtSec - 0.5];
    beats.forEach((t, idx) => {
      if (t < audioCtx.currentTime) return;
      const osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx % 2 === 0 ? 78 : 66, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.16);
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime((idx % 2 === 0 ? 0.36 : 0.24) * volume, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  } catch {
    // Ignore audio scheduling errors safely
  }
}

export function triggerSparkChime(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
  whenSec: number,
  volume = 0.25
): void {
  if (volume <= 0.001) return;
  try {
    [880, 1318.5].forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, whenSec + idx * 0.045);
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.0001, whenSec + idx * 0.045);
      gain.gain.linearRampToValueAtTime(0.14 * volume, whenSec + idx * 0.045 + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, whenSec + idx * 0.045 + 0.42);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(whenSec + idx * 0.045);
      osc.stop(whenSec + idx * 0.045 + 0.46);
    });

    // Subtle high-band electric crackle burst for anime awakening energy
    const noise = audioCtx.createBufferSource();
    noise.buffer = createNoiseBuffer(audioCtx, 0.28);
    const hp = audioCtx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2800, whenSec);
    const nGain = audioCtx.createGain();
    nGain.gain.setValueAtTime(0.0001, whenSec);
    nGain.gain.linearRampToValueAtTime(0.12 * volume, whenSec + 0.02);
    nGain.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.22);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(destination);
    noise.start(whenSec);
    noise.stop(whenSec + 0.24);
  } catch {
    // Ignore audio scheduling errors safely
  }
}

const PROGRESSIONS: Record<MusicTrackMoodId, number[][]> = {
  'dark-piano': [
    [146.83, 174.61, 220.0, 293.66], // Dm
    [116.54, 146.83, 174.61, 233.08], // Bb
    [130.81, 174.61, 220.0, 261.63], // F/C
    [130.81, 164.81, 196.0, 261.63], // C
  ],
  'epic-synth': [
    [130.81, 155.56, 196.0, 261.63], // Cm
    [103.83, 130.81, 155.56, 207.65], // Ab
    [116.54, 146.83, 174.61, 233.08], // Bb
    [123.47, 146.83, 196.0, 246.94], // G/B
  ],
  'lofi-mystery': [
    [164.81, 196.0, 246.94, 293.66], // Em7
    [130.81, 164.81, 196.0, 246.94], // Cmaj7
    [146.83, 174.61, 220.0, 261.63], // Dm7
    [123.47, 146.83, 185.0, 220.0], // Bm7
  ],
};

function scheduleMelodicPluck(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
  freq: number,
  whenSec: number,
  gainLevel: number,
  mood: MusicTrackMoodId,
  decaySec = 1.85
): void {
  try {
    const osc = audioCtx.createOscillator();
    osc.type = mood === 'epic-synth' ? 'sawtooth' : mood === 'lofi-mystery' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, whenSec);

    const overtone = audioCtx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * (mood === 'lofi-mystery' ? 1.5 : 2), whenSec);

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(mood === 'epic-synth' ? 2100 : 1500, whenSec);
    filter.frequency.exponentialRampToValueAtTime(360, whenSec + decaySec);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, whenSec);
    gain.gain.linearRampToValueAtTime(gainLevel, whenSec + (mood === 'epic-synth' ? 0.012 : 0.025));
    gain.gain.exponentialRampToValueAtTime(0.0001, whenSec + decaySec);

    const otGain = audioCtx.createGain();
    otGain.gain.value = mood === 'lofi-mystery' ? 0.18 : 0.25;

    osc.connect(filter);
    overtone.connect(otGain);
    otGain.connect(filter);
    filter.connect(gain);
    gain.connect(destination);

    osc.start(whenSec);
    overtone.start(whenSec);
    osc.stop(whenSec + decaySec + 0.05);
    overtone.stop(whenSec + decaySec + 0.05);
  } catch {
    // Ignore scheduling issues
  }
}

export function scheduleEmotionalBgm(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
  startAtSec: number,
  totalDurationSec: number,
  bgmVolume = 0.34,
  scenes: TimelineScene[] = [],
  bgmMood: MusicTrackMoodId = 'dark-piano'
): void {
  if (bgmVolume <= 0.005 || totalDurationSec <= 0.5) return;

  const baseVol = Math.max(0, Math.min(1, bgmVolume));
  const master = audioCtx.createGain();
  master.gain.setValueAtTime(0.0001, startAtSec);
  master.gain.linearRampToValueAtTime(baseVol, startAtSec + 0.9);
  master.connect(destination);

  // Auto-ducking envelope around each scene's spoken narration so dialogue stays clear,
  // then gently swelling BGM back up during pauses between scenes!
  let duckCursor = 0;
  scenes.forEach((s) => {
    const dur = Math.max(1, s.durationSec);
    const hasSpokenText = Boolean(s.audioUrl) || s.narration.trim().length > 10;
    const tScene = startAtSec + duckCursor;
    if (hasSpokenText && dur > 2.2) {
      const ducked = Math.max(0.04, baseVol * 0.58);
      master.gain.setTargetAtTime(ducked, tScene + 0.22, 0.18);
      master.gain.setTargetAtTime(baseVol, tScene + Math.max(0.6, dur - 0.65), 0.22);
    } else {
      master.gain.setTargetAtTime(baseVol * 1.05, tScene + 0.1, 0.2);
    }
    duckCursor += dur;
  });

  master.gain.setValueAtTime(baseVol, startAtSec + Math.max(1.5, totalDurationSec - 1.4));
  master.gain.linearRampToValueAtTime(0.0001, startAtSec + totalDurationSec + 0.4);

  const chordDur = bgmMood === 'epic-synth' ? 2.8 : bgmMood === 'lofi-mystery' ? 4.2 : 3.6;
  const stepsPerBar = bgmMood === 'epic-synth' ? 8 : 4;
  const beatDur = chordDur / stepsPerBar;
  const chordCount = Math.ceil(totalDurationSec / chordDur);
  const chords = PROGRESSIONS[bgmMood] ?? PROGRESSIONS['dark-piano'];

  const getIntensityAt = (offsetSec: number): number => {
    let cursor = 0;
    for (const s of scenes) {
      const dur = Math.max(1, s.durationSec);
      if (offsetSec <= cursor + dur) {
        if (s.expression === 'god-mode' || s.mood === 'power') return 1.35;
        if (s.mood === 'storm' || s.mood === 'embers' || s.cameraMotion === 'shake' || s.cameraMotion === 'crash-zoom') return 1.18;
        if (s.mood === 'calm') return 0.72;
        return 0.95;
      }
      cursor += dur;
    }
    return 1.0;
  };

  for (let c = 0; c < chordCount; c++) {
    const t0 = startAtSec + c * chordDur;
    const relOffset = c * chordDur;
    if (relOffset >= totalDurationSec) break;
    const chord = chords[c % chords.length];
    const intensity = getIntensityAt(relOffset);

    chord.slice(0, 3).forEach((freq, i) => {
      try {
        const osc = audioCtx.createOscillator();
        osc.type = i === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(i === 0 ? freq * 0.5 : freq, t0);
        osc.detune.setValueAtTime((i - 1) * 6, t0);

        const lpf = audioCtx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.setValueAtTime((bgmMood === 'epic-synth' ? 480 : 320) * intensity, t0);

        const g = audioCtx.createGain();
        const peak = (i === 0 ? 0.08 : 0.045) * intensity;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.7);
        g.gain.setValueAtTime(peak * 0.85, t0 + chordDur - 0.7);
        g.gain.linearRampToValueAtTime(0.0001, t0 + chordDur + 0.15);

        osc.connect(lpf);
        lpf.connect(g);
        g.connect(master);

        osc.start(t0);
        osc.stop(t0 + chordDur + 0.25);
      } catch {
        // Ignore safely
      }
    });

    const pattern = bgmMood === 'epic-synth' ? [0, 2, 1, 3, 0, 2, 3, 1] : [0, 2, 3, 2];
    pattern.forEach((noteIdx, step) => {
      const noteTime = t0 + step * beatDur;
      if (relOffset + step * beatDur >= totalDurationSec - 0.3) return;
      const baseFreq = chord[noteIdx % chord.length] * (step % 4 === 2 ? 2 : 1);
      scheduleMelodicPluck(
        audioCtx,
        master,
        baseFreq,
        noteTime,
        0.11 * intensity,
        bgmMood,
        bgmMood === 'epic-synth' ? 0.75 : 1.95
      );
    });
  }
}

export function isDramaticScene(scene: TimelineScene): boolean {
  return (
    scene.cameraMotion === 'shake' ||
    scene.cameraMotion === 'crash-zoom' ||
    scene.expression === 'god-mode' ||
    scene.expression === 'shocked' ||
    scene.expression === 'angry' ||
    scene.mood === 'power' ||
    scene.mood === 'storm' ||
    scene.transitionType === 'flash-white' ||
    scene.transitionType === 'flash-red'
  );
}

/**
 * Schedules full timeline SFX (whooshes, whip-pans, risers, bass sub-drops, rain bed)
 * and auto-ducked procedural BGM onto an AudioContext destination.
 */
export function scheduleSfxForTimeline(
  audioCtx: AudioContext,
  destination: AudioNode,
  scenes: TimelineScene[],
  sfxVolume: number,
  totalDurationSec: number,
  options: { enableBgm?: boolean; bgmVolume?: number; bgmMood?: MusicTrackMoodId } = {}
): void {
  const now = audioCtx.currentTime;

  if (options.enableBgm !== false && (options.bgmVolume ?? 0.34) > 0.005) {
    scheduleEmotionalBgm(
      audioCtx,
      destination,
      now,
      totalDurationSec,
      options.bgmVolume ?? 0.34,
      scenes,
      options.bgmMood ?? 'dark-piano'
    );
  }

  if (sfxVolume <= 0.005) return;

  const master = audioCtx.createGain();
  master.gain.value = Math.max(0, Math.min(1, sfxVolume));
  master.connect(destination);

  const hasRainMood = scenes.some((s) => s.mood === 'rain' || s.mood === 'storm');
  const rainNoise = audioCtx.createBufferSource();
  rainNoise.buffer = createNoiseBuffer(audioCtx, 3.0);
  rainNoise.loop = true;

  const rainFilter = audioCtx.createBiquadFilter();
  rainFilter.type = hasRainMood ? 'bandpass' : 'lowpass';
  rainFilter.frequency.value = hasRainMood ? 1350 : 420;
  rainFilter.Q.value = hasRainMood ? 0.65 : 0.9;

  const rainGain = audioCtx.createGain();
  rainGain.gain.setValueAtTime(0.0001, now);
  rainGain.gain.linearRampToValueAtTime(hasRainMood ? 0.13 : 0.045, now + 0.6);
  rainGain.gain.setValueAtTime(hasRainMood ? 0.13 : 0.045, now + Math.max(1, totalDurationSec - 0.5));
  rainGain.gain.linearRampToValueAtTime(0.0001, now + totalDurationSec + 0.4);

  rainNoise.connect(rainFilter);
  rainFilter.connect(rainGain);
  rainGain.connect(master);
  rainNoise.start(now);
  rainNoise.stop(now + totalDurationSec + 0.5);

  let cursor = 0;
  scenes.forEach((scene, idx) => {
    const startAt = now + cursor;
    const cue = scene.sfxCue;
    if (cue !== 'none') {
      if (idx > 0 || cue === 'whoosh') {
        const isWhip = scene.transitionType === 'panel-wipe' || scene.transitionType === 'zoom-through';
        triggerWhoosh(audioCtx, master, startAt, isWhip ? 0.85 : 0.72, isWhip);
      }
      if (cue === 'boom' || isDramaticScene(scene)) {
        if (idx > 0 && cursor > 1.2) {
          triggerTensionRiser(audioCtx, master, startAt, 1.25, 0.58);
          triggerTensionHeartbeat(audioCtx, master, startAt, 0.65);
        }
        triggerBassBoom(audioCtx, master, startAt + 0.02, 0.88);
      }
      if (cue === 'spark') {
        triggerSparkChime(audioCtx, master, startAt + 0.03, 0.7);
      }
    }
    cursor += Math.max(1, scene.durationSec);
  });
}

/**
 * Live Web Audio SFX + Emotional BGM controller used during interactive Timeline playback.
 */
export class LiveSfxController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private bedSource: AudioBufferSourceNode | null = null;
  private bedFilter: BiquadFilterNode | null = null;
  private chordTimer: number | null = null;
  private chordIdx = 0;
  private volume = 0.55;
  private bgmEnabled = true;
  private bgmMood: MusicTrackMoodId = 'dark-piano';
  private active = false;

  public start(
    volume: number,
    mood: SceneMoodId = 'dramatic',
    bgmEnabled = true,
    bgmVolume = 0.34,
    bgmMood: MusicTrackMoodId = 'dark-piano'
  ): void {
    this.volume = volume;
    this.bgmEnabled = bgmEnabled;
    this.bgmMood = bgmMood;
    if (this.active) {
      this.setVolume(volume);
      this.setMood(mood);
      return;
    }
    try {
      this.ctx = new AudioContext();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = Math.max(0, Math.min(1, volume));
      this.masterGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = bgmEnabled ? Math.max(0, Math.min(1, bgmVolume * 0.65)) : 0;
      this.bgmGain.connect(this.ctx.destination);

      const rainNoise = this.ctx.createBufferSource();
      rainNoise.buffer = createNoiseBuffer(this.ctx, 3.0);
      rainNoise.loop = true;

      const filter = this.ctx.createBiquadFilter();
      const isRain = mood === 'rain' || mood === 'storm';
      filter.type = isRain ? 'bandpass' : 'lowpass';
      filter.frequency.value = isRain ? 1350 : 420;
      filter.Q.value = isRain ? 0.65 : 0.9;

      const bedGain = this.ctx.createGain();
      bedGain.gain.value = isRain ? 0.12 : 0.04;

      rainNoise.connect(filter);
      filter.connect(bedGain);
      bedGain.connect(this.masterGain);
      rainNoise.start();

      this.bedSource = rainNoise;
      this.bedFilter = filter;
      this.active = true;

      const intervalMs = bgmMood === 'epic-synth' ? 2800 : 3800;
      const playNextBar = () => {
        if (!this.ctx || !this.bgmGain || !this.bgmEnabled) return;
        const t0 = this.ctx.currentTime + 0.05;
        const chords = PROGRESSIONS[this.bgmMood] ?? PROGRESSIONS['dark-piano'];
        const chord = chords[this.chordIdx % chords.length];
        this.chordIdx++;

        chord.slice(0, 2).forEach((freq, i) => {
          if (!this.ctx || !this.bgmGain) return;
          const osc = this.ctx.createOscillator();
          osc.type = i === 0 ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(i === 0 ? freq * 0.5 : freq, t0);
          const lpf = this.ctx.createBiquadFilter();
          lpf.type = 'lowpass';
          lpf.frequency.value = this.bgmMood === 'epic-synth' ? 440 : 320;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(i === 0 ? 0.07 : 0.04, t0 + 0.6);
          g.gain.linearRampToValueAtTime(0.0001, t0 + intervalMs / 1000);
          osc.connect(lpf);
          lpf.connect(g);
          g.connect(this.bgmGain);
          osc.start(t0);
          osc.stop(t0 + intervalMs / 1000 + 0.1);
        });

        const stepSec = intervalMs / 1000 / 4;
        [0, 2, 3, 2].forEach((nIdx, step) => {
          if (!this.ctx || !this.bgmGain) return;
          const freq = chord[nIdx % chord.length] * (step === 2 ? 2 : 1);
          scheduleMelodicPluck(this.ctx, this.bgmGain, freq, t0 + step * stepSec, 0.095, this.bgmMood, 1.8);
        });
      };

      playNextBar();
      this.chordTimer = window.setInterval(playNextBar, intervalMs);
    } catch {
      this.active = false;
    }
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
    if (this.bgmGain && this.ctx && this.bgmEnabled) {
      this.bgmGain.gain.setTargetAtTime(this.volume * 0.55, this.ctx.currentTime, 0.08);
    }
  }

  public setMood(mood: SceneMoodId = 'dramatic'): void {
    if (!this.bedFilter || !this.ctx) return;
    const isRain = mood === 'rain' || mood === 'storm';
    this.bedFilter.type = isRain ? 'bandpass' : 'lowpass';
    this.bedFilter.frequency.setTargetAtTime(isRain ? 1350 : 420, this.ctx.currentTime, 0.25);
  }

  public playCutCues(scene: TimelineScene): void {
    if (!this.ctx || !this.masterGain || this.volume <= 0.005) return;
    const now = this.ctx.currentTime;
    const cue = scene.sfxCue;
    if (cue !== 'none') {
      const isWhip = scene.transitionType === 'panel-wipe' || scene.transitionType === 'zoom-through';
      triggerWhoosh(this.ctx, this.masterGain, now, isWhip ? 0.85 : 0.7, isWhip);
      if (cue === 'boom' || isDramaticScene(scene)) {
        triggerBassBoom(this.ctx, this.masterGain, now + 0.015, 0.88);
      }
      if (cue === 'spark') {
        triggerSparkChime(this.ctx, this.masterGain, now + 0.02, 0.72);
      }
    }
    this.setMood(scene.sfxCue === 'rain' ? 'rain' : scene.mood ?? 'dramatic');
  }

  public stop(): void {
    if (this.chordTimer !== null) {
      window.clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
    try {
      this.bedSource?.stop();
    } catch {
      // Already stopped
    }
    this.bedSource = null;
    this.bedFilter = null;
    this.masterGain = null;
    this.bgmGain = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.active = false;
  }
}
