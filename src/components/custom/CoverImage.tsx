import { useState, type SyntheticEvent } from 'react';
import { ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { sanitizeSafeUrl } from '@/utils/securitySanitizer';

export type CoverAspectRatio = 'portrait' | 'square' | 'video' | 'four-three';
export type CoverFitMode = 'cover' | 'contain-blur' | 'auto';
export type CoverOrientation = 'portrait' | 'square' | 'landscape';

export interface Props {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  aspectRatio?: CoverAspectRatio;
  fitMode?: CoverFitMode;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync' | 'auto';
  onAspectDetected?: (orientation: CoverOrientation) => void;
}

const ASPECT_CLASSES: Record<CoverAspectRatio, string> = {
  portrait: 'aspect-[2/3]',
  square: 'aspect-square',
  video: 'aspect-video',
  'four-three': 'aspect-[4/3]',
};

export function CoverImage({
  src,
  fallbackSrc,
  alt,
  className,
  aspectRatio = 'portrait',
  fitMode = 'cover',
  loading = 'lazy',
  decoding = 'async',
  onAspectDetected,
}: Props) {
  const safeSrc = sanitizeSafeUrl(src, {
    allowDataImage: true,
    allowBlobImage: true,
  });
  const safeFallbackSrc = sanitizeSafeUrl(fallbackSrc, {
    allowDataImage: true,
    allowBlobImage: true,
  });
  const [prevSrc, setPrevSrc] = useState(safeSrc);
  const [prevFallback, setPrevFallback] = useState(safeFallbackSrc);
  const [activeSrc, setActiveSrc] = useState<string | undefined>(
    safeSrc || safeFallbackSrc
  );
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(() =>
    safeSrc || safeFallbackSrc ? 'loading' : 'error'
  );
  const [detectedRatioMismatch, setDetectedRatioMismatch] = useState(false);

  if (safeSrc !== prevSrc || safeFallbackSrc !== prevFallback) {
    setPrevSrc(safeSrc);
    setPrevFallback(safeFallbackSrc);
    const nextSrc = safeSrc || safeFallbackSrc;
    setActiveSrc(nextSrc);
    setStatus(nextSrc ? 'loading' : 'error');
    setDetectedRatioMismatch(false);
  }

  const handleImageError = () => {
    if (safeFallbackSrc && activeSrc !== safeFallbackSrc) {
      setActiveSrc(safeFallbackSrc);
      setStatus('loading');
      setDetectedRatioMismatch(false);
      return;
    }
    setStatus('error');
  };

  const handleImageLoad = (e: SyntheticEvent<HTMLImageElement>) => {
    setStatus('loaded');
    const { naturalWidth, naturalHeight } = e.currentTarget;
    if (naturalWidth <= 0 || naturalHeight <= 0) return;

    const ratio = naturalWidth / naturalHeight;
    if (onAspectDetected) {
      const orientation: CoverOrientation =
        ratio > 1.15
          ? 'landscape'
          : Math.abs(ratio - 1) <= 0.18
            ? 'square'
            : 'portrait';
      onAspectDetected(orientation);
    }

    if (aspectRatio === 'portrait' && ratio > 1.15) {
      setDetectedRatioMismatch(true);
    } else if (aspectRatio === 'square' && Math.abs(ratio - 1) > 0.18) {
      setDetectedRatioMismatch(true);
    }
  };

  const useBlurredContain =
    fitMode === 'contain-blur' ||
    (fitMode === 'auto' &&
      (aspectRatio === 'four-three' ||
        aspectRatio === 'video' ||
        detectedRatioMismatch));

  const aspectClass = ASPECT_CLASSES[aspectRatio] ?? ASPECT_CLASSES.portrait;

  return (
    <div
      data-fit-mode={useBlurredContain ? 'contain-blur' : 'cover'}
      className={cn(
        'relative overflow-hidden rounded-md bg-muted select-none',
        aspectClass,
        className
      )}
    >
      {status === 'loading' && loading !== 'eager' && (
        <div
          data-testid="cover-skeleton"
          className="absolute inset-0 animate-pulse bg-muted-foreground/15"
        />
      )}

      {status !== 'error' && activeSrc && useBlurredContain && (
        <img
          src={activeSrc}
          alt=""
          aria-hidden="true"
          loading={loading}
          decoding={decoding}
          className={cn(
            'pointer-events-none absolute inset-0 h-full w-full object-cover blur-xl scale-110 transition-opacity duration-300',
            status === 'loaded' || loading === 'eager' ? 'opacity-40' : 'opacity-0'
          )}
        />
      )}

      {status !== 'error' && activeSrc && (
        <img
          src={activeSrc}
          alt={alt}
          loading={loading}
          decoding={decoding}
          onLoad={handleImageLoad}
          onError={handleImageError}
          className={cn(
            'relative z-1 h-full w-full transition-opacity duration-300',
            useBlurredContain ? 'object-contain p-1 rounded-md' : 'object-cover',
            status === 'loaded' || loading === 'eager' ? 'opacity-100' : 'opacity-0'
          )}
        />
      )}

      {status === 'error' && (
        <div
          data-testid="cover-placeholder"
          className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-2 text-center text-muted-foreground/60"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-background/50">
            <ImageOff className="h-4 w-4" />
          </div>
          <span className="line-clamp-2 px-1 text-[11px] font-medium leading-tight">
            Sin imagen
          </span>
        </div>
      )}
    </div>
  );
}
