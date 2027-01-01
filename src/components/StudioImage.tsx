import { ImgHTMLAttributes, useEffect, useState } from 'react';
import {
  STARTER_BG_HALLWAY,
  STARTER_BG_NIGHT_ROOFTOP,
  STARTER_BG_STORMY,
  STARTER_BG_SUBURBAN,
} from '../lib/constants';

const decodedImageCache = new Set<string>();
const inFlightPredecodes = new Map<string, Promise<void>>();
const decodeSubscribers = new Map<string, Set<() => void>>();
let starterPredecodePromise: Promise<void> | null = null;

function notifyDecoded(url: string) {
  decodedImageCache.add(url);
  const subs = decodeSubscribers.get(url);
  if (subs) {
    subs.forEach((cb) => cb());
    decodeSubscribers.delete(url);
  }
}

function subscribeDecoded(url: string, cb: () => void): () => void {
  if (decodedImageCache.has(url)) {
    cb();
    return () => undefined;
  }
  let subs = decodeSubscribers.get(url);
  if (!subs) {
    subs = new Set();
    decodeSubscribers.set(url, subs);
  }
  subs.add(cb);
  return () => {
    const current = decodeSubscribers.get(url);
    if (current) {
      current.delete(cb);
      if (current.size === 0) decodeSubscribers.delete(url);
    }
  };
}

export function predecodeImageUrls(urls: Array<string | undefined | null>): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const pending = urls.filter(
    (u): u is string => Boolean(u) && !decodedImageCache.has(u as string)
  );
  if (pending.length === 0) return Promise.resolve();
  return Promise.all(
    pending.map((url) => {
      const existing = inFlightPredecodes.get(url);
      if (existing) return existing;
      const promise = new Promise<void>((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
        if (typeof img.decode === 'function') {
          img
            .decode()
            .then(() => {
              notifyDecoded(url);
              resolve();
            })
            .catch(() => {
              resolve();
            });
        } else {
          img.onload = () => {
            notifyDecoded(url);
            resolve();
          };
          img.onerror = () => resolve();
        }
      }).finally(() => {
        inFlightPredecodes.delete(url);
      });
      inFlightPredecodes.set(url, promise);
      return promise;
    })
  ).then(() => undefined);
}

export function predecodeStarterImages(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (starterPredecodePromise) return starterPredecodePromise;
  const urls = [
    STARTER_BG_NIGHT_ROOFTOP,
    STARTER_BG_HALLWAY,
    STARTER_BG_SUBURBAN,
    STARTER_BG_STORMY,
  ];
  starterPredecodePromise = predecodeImageUrls(urls);
  return starterPredecodePromise;
}

if (typeof window !== 'undefined') {
  void predecodeStarterImages();
}

interface StudioImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  src?: string;
  alt: string;
  wrapperClassName?: string;
  imgClassName?: string;
  eager?: boolean;
  placeholderBackground?: string;
}

export function StudioImage({
  src,
  alt,
  className = '',
  wrapperClassName = '',
  imgClassName = '',
  eager = false,
  placeholderBackground,
  ...rest
}: StudioImageProps) {
  const [loadedSrc, setLoadedSrc] = useState<string | undefined>(() =>
    src && decodedImageCache.has(src) ? src : undefined
  );
  const isCached = Boolean(src && decodedImageCache.has(src));
  const isLoaded = Boolean(src && (isCached || loadedSrc === src));

  useEffect(() => {
    if (!src) {
      setLoadedSrc(undefined);
      return undefined;
    }
    if (decodedImageCache.has(src)) {
      setLoadedSrc(src);
      return undefined;
    }
    let alive = true;
    const unsubscribe = subscribeDecoded(src, () => {
      if (alive) setLoadedSrc(src);
    });
    void predecodeImageUrls([src]);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [src]);

  return (
    <div
      className={`relative h-full w-full overflow-hidden bg-[#111114] ${wrapperClassName}`}
      style={placeholderBackground ? { background: placeholderBackground } : undefined}
    >
      {!isLoaded && !placeholderBackground && (
        <div
          aria-hidden="true"
          className="studio-shimmer absolute inset-0 bg-gradient-to-br from-[#181c25] via-[#12151c] to-[#0b0d11]"
        />
      )}
      {src && (
        <img
          src={src}
          alt={alt}
          loading={eager || isCached ? 'eager' : rest.loading}
          decoding={isCached || eager ? 'sync' : 'async'}
          referrerPolicy="no-referrer"
          onLoad={() => {
            notifyDecoded(src);
            setLoadedSrc(src);
          }}
          onError={() => {
            setLoadedSrc(src);
          }}
          className={`${className} ${imgClassName} transition-opacity duration-300 ease-out ${
            isLoaded ? 'opacity-100' : 'opacity-0'
          }`}
          {...rest}
        />
      )}
    </div>
  );
}
