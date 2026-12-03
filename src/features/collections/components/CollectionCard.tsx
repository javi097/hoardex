import { Link } from 'react-router';
import { ChevronRight, Lock } from 'lucide-react';
import type { Collection } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';
import { CollectionIcon } from '@/lib/icons';
import { CoverImage } from '@/components/custom/CoverImage';
import { cn } from '@/lib/utils';

export interface Props {
  collection: Collection;
  items: Item[];
  to?: string;
  countLabel?: string;
  progressPercentOverride?: number;
  className?: string;
}

const SHORT_TITLE_MAX_LENGTH = 18;

export function CollectionCard({
  collection,
  items,
  to,
  countLabel,
  progressPercentOverride,
  className,
}: Props) {
  // Ítems completados de la colección
  const completedCount = items.filter((item) => {
    // Es completado si xpAwarded es true o coincide con el status completado
    const status = collection.statuses.find((s) => s.id === item.statusId);
    return item.xpAwarded || status?.isCompleted;
  }).length;

  const totalCount = items.length;
  const progressPercent =
    progressPercentOverride ??
    (totalCount > 0 ? (completedCount / totalCount) * 100 : 0);

  // Hasta 4 portadas recientes
  const recentCovers = items
    .filter((item) => Boolean(item.coverUrl))
    .slice(-4)
    .reverse();

  const isShortTitle = collection.name.length <= SHORT_TITLE_MAX_LENGTH;

  return (
    <Link
      to={to ?? `/collection/${collection.id}`}
      style={
        {
          '--collection-accent': collection.accentColor,
        } as React.CSSProperties
      }
      className={cn(
        'group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-zinc-200/90 dark:border-border/80 bg-white dark:bg-card p-5 text-left shadow-sm transition-all hover:border-[var(--collection-accent)] hover:shadow-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--collection-accent)] focus-visible:ring-offset-2',
        className
      )}
    >
      {/* Indicador de acento superior y tinte sutil */}
      <div className="absolute inset-x-0 top-0 h-1.5 bg-[var(--collection-accent)] opacity-95 transition-opacity group-hover:opacity-100" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1.5 h-16 bg-gradient-to-b from-[var(--collection-accent)]/8 to-transparent dark:from-[var(--collection-accent)]/10"
      />

      <div className="relative">
        {/* Cabecera de la tarjeta */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs transition-transform group-hover:scale-105"
              style={{ backgroundColor: collection.accentColor }}
            >
              <CollectionIcon name={collection.icon} className="h-5 w-5" />
            </div>

            {isShortTitle && (
              <h3 className="collection-accent-title font-heading text-base sm:text-lg font-bold tracking-tight leading-snug min-w-0 flex-1 line-clamp-2">
                {collection.name}
              </h3>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
            {collection.isPublic === false && (
              <span title="Colección privada" className="flex items-center">
                <Lock
                  className="h-3.5 w-3.5 text-muted-foreground"
                  aria-label="Colección privada"
                  role="img"
                />
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 border border-zinc-200 px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:bg-muted/60 dark:border-border/60 dark:text-foreground">
              <span>
                {countLabel ?? `${completedCount} / ${totalCount}`}
              </span>
              <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 text-zinc-500 dark:text-muted-foreground" />
            </span>
          </div>
        </div>

        {/* Título largo (debajo del icono) y descripción */}
        <div className={cn(isShortTitle ? 'mt-3' : 'mt-3.5')}>
          {!isShortTitle && (
            <h3 className="collection-accent-title font-heading text-lg font-bold tracking-tight leading-snug line-clamp-2 mb-1">
              {collection.name}
            </h3>
          )}
          {collection.description ? (
            <p className="text-xs text-muted-foreground line-clamp-2">
              {collection.description}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground/70 italic">
              Sin descripción
            </p>
          )}
        </div>
      </div>

      {/* Miniaturas de portadas recientes y barra de progreso */}
      <div className="mt-4 pt-3 border-t border-zinc-200/80 dark:border-border/50">
        {recentCovers.length > 0 ? (
          <div className="flex items-center gap-1.5 mb-3">
            {recentCovers.map((item) => {
              const isRawgProvider =
                collection.provider === 'rawg' ||
                item.meta?.savedProvider === 'rawg';
              const isWideGameCover =
                isRawgProvider &&
                !item.meta?.steamAppId &&
                !item.coverUrl?.includes('library_600x900');
              const fallbackSrc =
                typeof item.meta?.fallbackCoverUrl === 'string'
                  ? item.meta.fallbackCoverUrl
                  : undefined;

              return (
                <div
                  key={item.id}
                  className={cn(
                    'h-12 shrink-0 overflow-hidden rounded shadow-xs',
                    isWideGameCover ? 'w-16' : 'w-9'
                  )}
                >
                  <CoverImage
                    src={item.coverUrl}
                    fallbackSrc={fallbackSrc}
                    alt={item.title}
                    aspectRatio={isWideGameCover ? 'four-three' : 'portrait'}
                    fitMode={isWideGameCover ? 'contain-blur' : 'auto'}
                    className="h-full w-full"
                  />
                </div>
              );
            })}
            {totalCount > recentCovers.length && (
              <div className="flex h-12 w-9 shrink-0 items-center justify-center rounded bg-muted text-[10px] font-semibold text-muted-foreground">
                +{totalCount - recentCovers.length}
              </div>
            )}
          </div>
        ) : (
          <div className="flex h-12 items-center text-xs text-muted-foreground/70 italic mb-3">
            Aún no hay ítems en esta colección
          </div>
        )}

        {/* Barra de progreso */}
        <div className="w-full bg-zinc-200 dark:bg-muted rounded-full h-2 overflow-hidden">
          <div
            className="h-full bg-[var(--collection-accent)] transition-all duration-500 rounded-full"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    </Link>
  );
}
