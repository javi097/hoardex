import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface Props {
  value?: number;
  onChange?: (value?: number) => void;
  readonly?: boolean;
  size?: 'sm' | 'md' | 'lg';
  showValue?: boolean;
  className?: string;
}

const SIZES = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-6 w-6',
} as const;

const GAPS = {
  sm: 'gap-0.5',
  md: 'gap-1',
  lg: 'gap-1.5',
} as const;

function normalizeHalfStep(raw: number): number {
  const clamped = Math.min(5, Math.max(1, raw));
  return Math.round(clamped * 2) / 2;
}

function formatRatingValue(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1).replace('.', ',');
}

function StarGlyph({
  star,
  effectiveValue,
  sizeClass,
}: {
  star: number;
  effectiveValue: number;
  sizeClass: string;
}) {
  const fillLevel = effectiveValue - (star - 1);
  const isFull = fillLevel >= 1;
  const isHalf = !isFull && fillLevel >= 0.5;

  if (isHalf) {
    return (
      <span className={cn('relative inline-flex shrink-0', sizeClass)} aria-hidden="true">
        <Star
          className={cn(
            sizeClass,
            'fill-transparent text-muted-foreground/30 transition-colors'
          )}
        />
        <span className="pointer-events-none absolute inset-y-0 left-0 w-1/2 overflow-hidden">
          <Star
            className={cn(
              sizeClass,
              'fill-amber-400 text-amber-400 dark:fill-amber-300 dark:text-amber-300 transition-colors'
            )}
          />
        </span>
      </span>
    );
  }

  return (
    <Star
      aria-hidden="true"
      className={cn(
        sizeClass,
        'transition-colors',
        isFull
          ? 'fill-amber-400 text-amber-400 dark:fill-amber-300 dark:text-amber-300'
          : 'fill-transparent text-muted-foreground/30'
      )}
    />
  );
}

export function StarRating({
  value,
  onChange,
  readonly = false,
  size = 'md',
  showValue = false,
  className,
}: Props) {
  const [hoverValue, setHoverValue] = useState<number | null>(null);

  const starCount = 5;
  const stars = Array.from({ length: starCount }, (_, index) => index + 1);
  const effectiveValue = hoverValue ?? value ?? 0;

  if (readonly) {
    const accessibleLabel = value
      ? `Valoración: ${value} de ${starCount} estrella${value === 1 ? '' : 's'}`
      : 'Sin valoración';

    return (
      <div
        role="img"
        aria-label={accessibleLabel}
        className={cn('inline-flex items-center', GAPS[size], className)}
      >
        {stars.map((star) => (
          <StarGlyph
            key={star}
            star={star}
            effectiveValue={value ?? 0}
            sizeClass={SIZES[size]}
          />
        ))}
        {showValue && typeof value === 'number' && value > 0 && (
          <span className="ml-1.5 text-xs font-semibold text-foreground tabular-nums">
            {formatRatingValue(value)} / 5
          </span>
        )}
      </div>
    );
  }

  const resolvePointerStarValue = (
    e: MouseEvent<HTMLButtonElement>,
    star: number
  ): number => {
    if (star <= 1) {
      return 1;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && e.clientX - rect.left < rect.width / 2) {
      return star - 0.5;
    }
    return star;
  };

  const handleStarClick = (
    e: MouseEvent<HTMLButtonElement>,
    star: number
  ) => {
    const targetValue = resolvePointerStarValue(e, star);
    if (value === targetValue) {
      onChange?.(undefined);
    } else {
      onChange?.(targetValue);
    }
  };

  const handleKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    star: number
  ) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      const base = value ?? star - 1;
      onChange?.(normalizeHalfStep(base + 0.5));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      const base = value ?? star;
      onChange?.(normalizeHalfStep(base - 0.5));
    }
  };

  return (
    <div
      role="group"
      aria-label="Valoración por estrellas"
      className={cn('inline-flex items-center', GAPS[size], className)}
      onMouseLeave={() => setHoverValue(null)}
    >
      {stars.map((star) => {
        const isSelected = value === star || value === star - 0.5;
        const starLabel = `Calificar con ${star} estrella${star === 1 ? '' : 's'}`;

        return (
          <button
            key={star}
            type="button"
            aria-label={starLabel}
            aria-pressed={isSelected}
            onClick={(e) => handleStarClick(e, star)}
            onMouseMove={(e) => setHoverValue(resolvePointerStarValue(e, star))}
            onMouseEnter={(e) => setHoverValue(resolvePointerStarValue(e, star))}
            onFocus={() => setHoverValue(star)}
            onBlur={() => setHoverValue(null)}
            onKeyDown={(e) => handleKeyDown(e, star)}
            className="rounded-xs p-0.5 text-muted-foreground transition-transform hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 cursor-pointer"
          >
            <StarGlyph
              star={star}
              effectiveValue={effectiveValue}
              sizeClass={SIZES[size]}
            />
          </button>
        );
      })}
      {showValue && (
        <span className="ml-2 text-xs font-semibold text-muted-foreground tabular-nums">
          {typeof value === 'number' && value > 0
            ? `${formatRatingValue(value)} / 5`
            : 'Sin calificar'}
        </span>
      )}
    </div>
  );
}
