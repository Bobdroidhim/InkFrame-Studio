/**
 * Voice Engine, Web Audio Normalization, Chroma-Key Cutout, and YouTube Thumbnail Generator
 */

export function getRankedBrowserVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  return [...voices].sort((a, b) => {
    const scoreA = getVoiceQualityScore(a);
    const scoreB = getVoiceQualityScore(b);
    return scoreB - scoreA;
  });
}

function getVoiceQualityScore(v: SpeechSynthesisVoice): number {
  let score = 0;
  const name = (v.name || '').toLowerCase();
  const lang = (v.lang || '').toLowerCase();
  if (lang.includes('en')) score += 50;
  if (name.includes('natural') || name.includes('neural')) score += 100;
  if (name.includes('online') || name.includes('enhanced')) score += 40;
  if (name.includes('microsoft') || name.includes('google') || name.includes('apple')) score += 30;
  if (name.includes('andrew') || name.includes('aria') || name.includes('ava') || name.includes('guy') || name.includes('jenny')) score += 45;
  if (v.default) score += 10;
  return score;
}

export function speakNaturalNarration(
  text: string,
  options: {
    voiceName?: string;
    rate?: number;
    pitch?: number;
    onBoundary?: (charIndex: number) => void;
    onEnd?: () => void;
  } = {}
): SpeechSynthesisUtterance | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  window.speechSynthesis.cancel();

  const voices = getRankedBrowserVoices();
  const selectedVoice = voices.find((v) => v.name === options.voiceName) || voices[0];
  
  const utter = new SpeechSynthesisUtterance(text.trim());
  if (selectedVoice) utter.voice = selectedVoice;
  utter.rate = Math.max(0.7, Math.min(1.4, options.rate ?? 1.0));
  utter.pitch = Math.max(0.5, Math.min(1.5, options.pitch ?? 1.0));

  if (options.onBoundary) {
    utter.onboundary = (e) => {
      if (e.charIndex !== undefined) options.onBoundary?.(e.charIndex);
    };
  }
  if (options.onEnd) {
    utter.onend = () => options.onEnd?.();
  }

  window.speechSynthesis.speak(utter);
  return utter;
}

export async function processAudioWithWebAudioCleanup(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

  // Simple Web Audio normalization / gain adjustment
  const offlineCtx = new OfflineAudioContext(
    audioBuffer.numberOfChannels,
    audioBuffer.length,
    audioBuffer.sampleRate
  );
  const source = offlineCtx.createBufferSource();
  source.buffer = audioBuffer;

  const gainNode = offlineCtx.createGain();
  gainNode.gain.value = 1.15; // gentle boost

  source.connect(gainNode);
  gainNode.connect(offlineCtx.destination);
  source.start(0);

  const renderedBuffer = await offlineCtx.startRendering();
  
  // Convert AudioBuffer to WAV / MP3 Data URL
  const wavBytes = audioBufferToWav(renderedBuffer);
  const blob = new Blob([wavBytes], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

function audioBufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const numOfChan = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const result = buffer.length * numOfChan * 2 + 44;
  const out = new ArrayBuffer(result);
  const view = new DataView(out);

  let offset = 0;
  function writeString(str: string) {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset++, str.charCodeAt(i));
    }
  }

  writeString('RIFF');
  view.setUint32(offset, 36 + buffer.length * numOfChan * 2, true); offset += 4;
  writeString('WAVE');
  writeString('fmt ');
  view.setUint32(offset, 16, true); offset += 4;
  view.setUint16(offset, format, true); offset += 2;
  view.setUint16(offset, numOfChan, true); offset += 2;
  view.setUint32(offset, sampleRate, true); offset += 4;
  view.setUint32(offset, sampleRate * numOfChan * (bitDepth / 8), true); offset += 4;
  view.setUint16(offset, numOfChan * (bitDepth / 8), true); offset += 2;
  view.setUint16(offset, bitDepth, true); offset += 2;
  writeString('data');
  view.setUint32(offset, buffer.length * numOfChan * 2, true); offset += 4;

  for (let i = 0; i < buffer.length; i++) {
    for (let channel = 0; channel < numOfChan; channel++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(channel)[i]));
      const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
      view.setInt16(offset, intSample, true);
      offset += 2;
    }
  }

  return out;
}

export async function chromaKeyRemoveBackground(
  imageUrl: string,
  tolerance = 45
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 512;
      canvas.height = img.naturalHeight || 512;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(imageUrl);
        return;
      }
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;

      // Detect background color (sample top-left corner)
      const rBg = data[0];
      const gBg = data[1];
      const bBg = data[2];
      const isChromaGreen = gBg > 180 && rBg < 100 && bBg < 100;
      const isWhiteBg = rBg > 240 && gBg > 240 && bBg > 240;

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        if (isChromaGreen) {
          if (g > r + tolerance && g > b + tolerance && g > 100) {
            data[i + 3] = 0; // transparent
          }
        } else if (isWhiteBg) {
          if (r > 230 && g > 230 && b > 230) {
            data[i + 3] = 0;
          }
        } else {
          // general tolerance from top-left pixel
          const diff = Math.abs(r - rBg) + Math.abs(g - gBg) + Math.abs(b - bBg);
          if (diff < tolerance * 1.5) {
            data[i + 3] = 0;
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(imageUrl);
    img.src = imageUrl;
  });
}

export async function generateYouTubeThumbnail(
  sourceCanvasOrImage: HTMLCanvasElement | HTMLImageElement,
  titleText: string
): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Draw background image/frame
  ctx.drawImage(sourceCanvasOrImage, 0, 0, 1280, 720);

  // Dark vignette gradient overlay for high-contrast cinematic look
  const grad = ctx.createLinearGradient(0, 0, 0, 720);
  grad.addColorStop(0, 'rgba(0,0,0,0.1)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.2)');
  grad.addColorStop(1, 'rgba(0,0,0,0.85)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 720);

  // Bold YouTube thumbnail title text
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetX = 4;
  ctx.shadowOffsetY = 4;

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 68px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';

  const words = (titleText || 'EPIC 2D ANIMATION FILM').toUpperCase().split(' ');
  let line = '';
  let y = 520;
  const maxWidth = 1120;

  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + ' ';
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && n > 0) {
      ctx.fillText(line, 80, y);
      line = words[n] + ' ';
      y += 80;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line, 80, y);

  // Accent badge
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(80, 420, 240, 50);
  ctx.fillStyle = '#0c0d10';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.shadowBlur = 0;
  ctx.fillText('4K MASTERPIECE', 105, 453);

  return canvas.toDataURL('image/png');
}
