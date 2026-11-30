import type { ComponentType } from 'react';
import { Link } from 'react-router';
import {
  Archive,
  Boxes,
  CheckCircle2,
  Crown,
  Flame,
  Layers,
  Medal,
  MessageSquareText,
  PackagePlus,
  PenTool,
  Sparkles,
  Trophy,
  type LucideProps,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { CoverImage } from '@/components/custom/CoverImage';
import { StarRating } from '@/components/custom/StarRating';
import { UserAvatar } from '@/features/users/components/UserAvatar';
import { CollectionIcon } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type { SocialFeedEvent } from '@/interfaces/social.interface';
import type { AchievementTier } from '@/interfaces/gamification.interface';

export interface Props {
  event: SocialFeedEvent;
  className?: string;
}

const ACHIEVEMENT_ICON_MAP: Record<string, ComponentType<LucideProps>> = {
  PackagePlus,
  Layers,
  Archive,
  CheckCircle2,
  Trophy,
  PenTool,
  MessageSquareText,
  Boxes,
  Crown,
  Flame,
  Sparkles,
  Medal,
};

const TIER_STYLES: Record<
  AchievementTier,
  { label: string; badgeClass: string; boxClass: string; iconClass: string }
> = {
  bronze: {
    label: 'Bronce',
    badgeClass:
      'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-600/20',
    boxClass: 'border-amber-600/30 bg-amber-500/5',
    iconClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  },
  silver: {
    label: 'Plata',
    badgeClass:
      'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/20',
    boxClass: 'border-slate-400/35 bg-slate-500/5',
    iconClass: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
  },
  gold: {
    label: 'Oro',
    badgeClass:
      'bg-yellow-500/20 text-yellow-700 dark:text-yellow-300 border-yellow-500/30',
    boxClass: 'border-yellow-500/35 bg-yellow-500/10',
    iconClass: 'bg-yellow-500/20 text-yellow-600 dark:text-yellow-400',
  },
  platinum: {
    label: 'Platino',
    badgeClass:
      'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
    boxClass: 'border-cyan-500/35 bg-cyan-500/10',
    iconClass: 'bg-cyan-500/20 text-cyan-600 dark:text-cyan-400',
  },
};

function formatReadableDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getActionLabel(type: SocialFeedEvent['type']): string {
  switch (type) {
    case 'item_completed':
      return 'completó';
    case 'item_added':
      return 'añadió';
    case 'achievement_unlocked':
      return 'desbloqueó el logro';
  }
}

/**
 * Tarjeta editorial estilo Letterboxd para mostrar un evento público del feed social.
 */
export function SocialFeedCard({ event, className }: Props) {
  const profileUrl = `/u/${event.author.username}`;
  const actionLabel = getActionLabel(event.type);
  const formattedDate = formatReadableDate(event.timestamp);

  return (
    <article
      className={cn(
        'rounded-2xl border border-border/70 bg-card p-4 sm:p-5 shadow-2xs transition-all hover:border-border hover:shadow-sm',
        className
      )}
    >
      {/* Cabecera del evento con autor y acción */}
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            to={profileUrl}
            className="shrink-0 rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Ver perfil de ${event.author.displayName}`}
          >
            <UserAvatar
              avatarUrl={event.author.avatarUrl}
              displayName={event.author.displayName}
              username={event.author.username}
              size="sm"
            />
          </Link>

          <p className="text-xs sm:text-sm text-muted-foreground leading-snug min-w-0">
            <Link
              to={profileUrl}
              className="font-heading font-bold text-foreground hover:text-primary hover:underline"
            >
              {event.author.displayName}
            </Link>{' '}
            <Link
              to={profileUrl}
              className="font-mono text-2xs sm:text-xs text-muted-foreground hover:text-foreground"
            >
              @{event.author.username}
            </Link>{' '}
            <span>{actionLabel}</span>
          </p>
        </div>

        {formattedDate && (
          <time
            dateTime={event.timestamp}
            className="shrink-0 text-2xs sm:text-xs text-muted-foreground whitespace-nowrap pt-0.5"
          >
            {formattedDate}
          </time>
        )}
      </header>

      {/* Cuerpo para eventos de catálogo (item_added / item_completed) */}
      {(event.type === 'item_added' || event.type === 'item_completed') &&
        event.item && (
          <div className="mt-3.5 flex gap-3.5 sm:gap-4">
            <div className="h-24 w-16 sm:h-28 sm:w-20 shrink-0 overflow-hidden rounded-lg bg-muted shadow-xs">
              <CoverImage
                src={event.item.coverUrl}
                alt={event.item.title}
                className="h-full w-full"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              {event.collection && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-2.5 py-0.5 text-2xs font-medium text-foreground">
                  <span
                    className="flex h-3.5 w-3.5 items-center justify-center rounded-sm text-white"
                    style={{ backgroundColor: event.collection.accentColor }}
                  >
                    <CollectionIcon
                      name={event.collection.icon}
                      className="h-2.5 w-2.5"
                    />
                  </span>
                  <span className="truncate max-w-[180px]">
                    {event.collection.name}
                  </span>
                </div>
              )}

              <h3 className="font-heading text-base sm:text-lg font-bold tracking-tight text-foreground leading-snug">
                {event.item.title}
              </h3>

              {typeof event.item.rating === 'number' &&
                event.item.rating > 0 && (
                  <div className="flex items-center">
                    <StarRating
                      value={event.item.rating}
                      readonly
                      size="sm"
                    />
                  </div>
                )}

              {event.item.notes && (
                <blockquote className="rounded-lg border-l-2 border-primary/50 bg-muted/30 px-3 py-2 text-xs sm:text-sm text-foreground/90 italic leading-relaxed">
                  &ldquo;{event.item.notes}&rdquo;
                </blockquote>
              )}
            </div>
          </div>
        )}

      {/* Cuerpo para logros desbloqueados */}
      {event.type === 'achievement_unlocked' && event.achievement && (
        <div
          className={cn(
            'mt-3.5 flex items-start gap-3.5 rounded-xl border p-3.5',
            TIER_STYLES[event.achievement.tier].boxClass
          )}
        >
          {(() => {
            const IconComp =
              ACHIEVEMENT_ICON_MAP[event.achievement.icon] ?? Trophy;
            const tierStyle = TIER_STYLES[event.achievement.tier];
            return (
              <>
                <div
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                    tierStyle.iconClass
                  )}
                >
                  <IconComp className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-heading text-sm sm:text-base font-bold text-foreground">
                      {event.achievement.title}
                    </h3>
                    <Badge
                      variant="outline"
                      className={cn('text-2xs py-0', tierStyle.badgeClass)}
                    >
                      {tierStyle.label}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {event.achievement.description}
                  </p>
                </div>
              </>
            );
          })()}
        </div>
      )}
    </article>
  );
}
