import { ImgHTMLAttributes, useEffect, useState } from 'react';
import {
  STARTER_BG_HALLWAY,
  STARTER_BG_NIGHT_ROOFTOP,
  STARTER_BG_STORMY,
  STARTER_BG_SUBURBAN,
} from '../lib/constants';

const decodedImageCache = new Set<string>();
let starterPredecodePromise: Promise<void> | null = null;

export function predecodeStarterImages(): Promise<void> {
  if (starterPredecodePromise) return starterPredecodePromise;
  const urls = [
    STARTER_BG_NIGHT_ROOFTOP,
    STARTER_BG_HALLWAY,
    STARTER_BG_SUBURBAN,
    STARTER_BG_STORMY,
  ];
  starterPredecodePromise = Promise.all(
    urls.map(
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
                decodedImageCache.add(url);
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
  const [loaded, setLoaded] = useState<boolean>(() =>
    Boolean(src && decodedImageCache.has(src))
  );

  useEffect(() => {
    if (!src) {
      setLoaded(false);
      return;
    }
    if (decodedImageCache.has(src)) {
      setLoaded(true);
      return;
    }
    let alive = true;
    setLoaded(false);
    const probe = new Image();
    probe.decoding = 'async';
    probe.src = src;
    if (typeof probe.decode === 'function') {
      probe
        .decode()
        .then(() => {
          decodedImageCache.add(src);
          if (alive) setLoaded(true);
        })
        .catch(() => {
          if (alive) setLoaded(true);
        });
    }
    return () => {
      alive = false;
    };
  }, [src]);

  return (
    <div className={`relative h-full w-full overflow-hidden bg-zinc-900 ${wrapperClassName}`}>
      {!loaded && (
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
            if (src) decodedImageCache.add(src);
            setLoaded(true);
          }}
          className={`${className} ${imgClassName} transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
          {...rest}
        />
      )}
    </div>
  );
}
