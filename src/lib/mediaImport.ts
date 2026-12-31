export interface ImportedMediaResult {
  ok: true;
  mediaKind: 'image' | 'video';
  url: string;
  thumbnailUrl: string;
  fileName: string;
  cleanName: string;
}

export interface ImportedMediaError {
  ok: false;
  error: string;
}

export const ACCEPTED_MEDIA_ACCEPT =
  '.png,.jpg,.jpeg,.webp,.mp4,.webm,image/png,image/jpeg,image/webp,video/mp4,video/webm';

const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const VIDEO_MIME_TYPES = new Set(['video/mp4', 'video/webm']);
const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp)$/i;
const VIDEO_EXT_REGEX = /\.(mp4|webm)$/i;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_VIDEO_BYTES = 180 * 1024 * 1024; // 180 MB

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file contents.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

function captureVideoPosterFrame(videoObjectUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    let settled = false;

    const cleanup = () => {
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
    };

    const finish = (poster: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(poster);
    };

    const timer = window.setTimeout(() => finish(''), 4500);

    const drawFrame = () => {
      try {
        const w = video.videoWidth || 1280;
        const h = video.videoHeight || 720;
        const scale = Math.min(1, 720 / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(160, Math.round(w * scale));
        canvas.height = Math.max(90, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          finish(canvas.toDataURL('image/jpeg', 0.86));
          return;
        }
      } catch {
        // Fallback below if canvas capture fails
      }
      finish('');
    };

    video.onloadeddata = () => {
      if (video.duration > 0.25) {
        try {
          video.currentTime = Math.min(0.4, video.duration * 0.15);
          video.onseeked = drawFrame;
          return;
        } catch {
          // Fall through to immediate draw
        }
      }
      drawFrame();
    };

    video.onerror = () => finish('');
    video.src = videoObjectUrl;
  });
}

export function cleanMediaFileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return base || 'Imported Media';
}

export async function importLocalMediaFile(
  file: File
): Promise<ImportedMediaResult | ImportedMediaError> {
  const lowerType = (file.type || '').toLowerCase();
  const isImage = IMAGE_MIME_TYPES.has(lowerType) || IMAGE_EXT_REGEX.test(file.name);
  const isVideo = VIDEO_MIME_TYPES.has(lowerType) || VIDEO_EXT_REGEX.test(file.name);

  if (!isImage && !isVideo) {
    return {
      ok: false,
      error: `Unsupported file "${file.name}". Drop or select PNG, JPG, WebP, MP4, or WebM files.`,
    };
  }

  if (file.size === 0) {
    return {
      ok: false,
      error: `"${file.name}" is empty (0 bytes).`,
    };
  }

  if (isImage && file.size > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      error: `Image "${file.name}" exceeds the 25 MB limit.`,
    };
  }

  if (isVideo && file.size > MAX_VIDEO_BYTES) {
    return {
      ok: false,
      error: `Video "${file.name}" exceeds the 180 MB limit.`,
    };
  }

  try {
    if (isImage) {
      const dataUrl = await readFileAsDataUrl(file);
      return {
        ok: true,
        mediaKind: 'image',
        url: dataUrl,
        thumbnailUrl: dataUrl,
        fileName: file.name,
        cleanName: cleanMediaFileName(file.name),
      };
    }

    const objectUrl = URL.createObjectURL(file);
    const poster = await captureVideoPosterFrame(objectUrl);
    return {
      ok: true,
      mediaKind: 'video',
      url: objectUrl,
      thumbnailUrl: poster || objectUrl,
      fileName: file.name,
      cleanName: cleanMediaFileName(file.name),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : `Failed to import "${file.name}".`,
    };
  }
}
