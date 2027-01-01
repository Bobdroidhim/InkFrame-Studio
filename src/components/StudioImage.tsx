import { ImgHTMLAttributes, useEffect, useState } from 'react';
import {
  STARTER_BG_HALLWAY,
  STARTER_BG_NIGHT_ROOFTOP,
  STARTER_BG_STORMY,
  STARTER_BG_SUBURBAN,
} from '../lib/constants';

const decodedImageCache = new Set<string>();
let starterPredecodePromise: Promise<void> | null = null;

export function predecodeImageUrls(urls: Array<string | undefined | null>): Promise<void> {
  const pending = urls.filter(
    (u): u is string => Boolean(u) && !decodedImageCache.has(u as string)
  );
  if (pending.length === 0) return Promise.resolve();
  return Promise.all(
    pending.map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.decoding = 'async';
          img.src = url;
          if (typeof img.decode === 'function') {
            img
              .decode()
              .then(() => {
                decodedImageCache.add(url);
                resolve();
              })
              .catch(() => {
                resolve();
              });
          } else {
            img.onload = () => {
              decodedImageCache.add(url);
              resolve();
            };
            img.onerror = () => resolve();
          }
        })
    )
  ).then(() => undefined);
}

export function predecodeStarterImages(): Promise<void> {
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

interface StudioImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  src?: string;
  alt: string;
  wrapperClassName?: string;
  imgClassName?: string;
}

export function StudioImage({
  src,
  alt,
  className = '',
  wrapperClassName = '',
  imgClassName = '',
  ...rest
}: StudioImageProps) {
  const [loadedSrc, setLoadedSrc] = useState<string | undefined>(() =>
    src && decodedImageCache.has(src) ? src : undefined
  );
  const isLoaded = Boolean(src && (decodedImageCache.has(src) || loadedSrc === src));

  useEffect(() => {
    if (!src) {
      setLoadedSrc(undefined);
      return;
    }
    if (decodedImageCache.has(src)) {
      setLoadedSrc(src);
      return;
    }
    let alive = true;
    const probe = new Image();
    probe.decoding = 'async';
    probe.src = src;
    const markReady = () => {
      decodedImageCache.add(src);
      if (alive) setLoadedSrc(src);
    };
    if (typeof probe.decode === 'function') {
      probe.decode().then(markReady).catch(() => {
        if (alive) setLoadedSrc(src);
      });
    } else {
      probe.onload = markReady;
      probe.onerror = () => {
        if (alive) setLoadedSrc(src);
      };
    }
    return () => {
      alive = false;
    };
  }, [src]);

  return (
    <div className={`relative h-full w-full overflow-hidden bg-[#111114] ${wrapperClassName}`}>
      {!isLoaded && (
        <div
          aria-hidden="true"
          className="studio-shimmer absolute inset-0 bg-gradient-to-br from-[#181c25] via-[#12151c] to-[#0b0d11]"
        />
      )}
      {src && (
        <img
          src={src}
          alt={alt}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => {
            decodedImageCache.add(src);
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
