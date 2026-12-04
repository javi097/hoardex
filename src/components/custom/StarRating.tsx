import { useId, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { normalizeRatingHalfStep } from '@/features/items/core/items';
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

const STAR_PATH =
  'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z';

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
  const clipId = useId();
  const fillLevel = effectiveValue - (star - 1);
  const isFull = fillLevel >= 1;
  const isHalf = !isFull && fillLevel >= 0.5;

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-half-star={isHalf ? 'true' : undefined}
      className={cn(
        sizeClass,
        'shrink-0 block transition-[color,transform] group-hover/star:scale-110 group-active/star:scale-95'
      )}
    >
      {isHalf && (
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width="12" height="24" />
          </clipPath>
        </defs>
      )}
      <path
        d={STAR_PATH}
        className={cn(
          isFull
            ? 'fill-amber-400 stroke-amber-400 dark:fill-amber-300 dark:stroke-amber-300'
            : 'fill-transparent stroke-muted-foreground/30'
        )}
      />
      {isHalf && (
        <path
          d={STAR_PATH}
          clipPath={`url(#${clipId})`}
          className="fill-amber-400 stroke-amber-400 dark:fill-amber-300 dark:stroke-amber-300"
        />
      )}
    </svg>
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
    // En activaciones por teclado (Enter/Space) sin coordenadas de puntero, devolver estrella entera
    if (e.clientX === 0 && e.clientY === 0) {
      return star;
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
    setHoverValue(null);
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
      onChange?.(normalizeRatingHalfStep(base + 0.5));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      const base = value ?? star;
      onChange?.(normalizeRatingHalfStep(base - 0.5));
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
            onBlur={() => setHoverValue(null)}
            onKeyDown={(e) => handleKeyDown(e, star)}
            className="group/star inline-flex items-center justify-center rounded-xs p-0.5 leading-none text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 cursor-pointer"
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
