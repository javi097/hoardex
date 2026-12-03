import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import {
  Award,
  BookOpen,
  Calendar,
  Check,
  Clapperboard,
  Clock,
  Film,
  Gamepad2,
  Plus,
  Quote,
  Sparkles,
  Star,
  Tag,
  Tv,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CoverImage } from '@/components/custom/CoverImage';
import { StarRating } from '@/components/custom/StarRating';
import { CollectionIcon } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type {
  Collection,
  CollectionStatus,
  ProviderType,
} from '@/interfaces/collection.interface';
import type { EnrichedMediaDetails } from '@/interfaces/provider.interface';
import {
  buildFallbackDetails,
  fetchEnrichedMediaDetails,
  resolveDetailProvider,
  type MediaDetailsInput,
} from '@/providers/mediaDetailsService';
import { resolveEffectiveProvider } from '@/features/collections/core/templates';
import {
  createItemFromSearchResult,
  createItemManual,
} from '@/features/items/core/items';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import { notifyGamificationResult } from '@/features/gamification/core/notifications';

export interface SocialItemDetailTarget extends MediaDetailsInput {
  id: string;
  collectionAccentColor?: string;
  rating?: number;
  notes?: string;
  statusLabel?: string;
  ownerName: string;
  ownerUsername: string;
}

export interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: SocialItemDetailTarget | null;
}

function normalizeCompareText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function findCompatibleCollections(
  collections: Collection[],
  targetProvider: ProviderType,
  targetCollectionName?: string
): Collection[] {
  if (targetProvider !== 'manual') {
    return collections.filter(
      (col) => resolveEffectiveProvider(col) === targetProvider
    );
  }

  if (!targetCollectionName?.trim()) {
    return [];
  }

  const normalizedTarget = normalizeCompareText(targetCollectionName);
  return collections.filter(
    (col) => normalizeCompareText(col.name) === normalizedTarget
  );
}

function resolvePendingStatus(
  collection: Collection
): CollectionStatus | undefined {
  const sorted = [...collection.statuses].sort((a, b) => a.order - b.order);
  return (
    sorted.find((s) => !s.isCompleted && /pendiente/i.test(s.label)) ??
    sorted.find((s) => !s.isCompleted) ??
    sorted[0]
  );
}

function getCreatorLabel(provider: ProviderType): string {
  switch (provider) {
    case 'rawg':
      return 'Estudio';
    case 'openLibrary':
      return 'Autor';
    case 'musicbrainz':
      return 'Artista';
    case 'bgg':
      return 'Diseño / Editorial';
    default:
      return 'Creador';
  }
}

function getMetacriticBadgeClass(score: number): string {
  if (score >= 75) {
    return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
  }
  if (score >= 50) {
    return 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300';
  }
  return 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300';
}

/**
 * Modal / Drawer responsive con animación fluida para mostrar la ficha enriquecida
 * de cualquier ítem pulsado desde Social o Perfiles Públicos.
 */
export function SocialItemDetailModal({ open, onOpenChange, target }: Props) {
  const user = useSyncStore((state) => state.user);
  const userCollections = useCollectionsStore((state) => state.collections);
  const userItems = useItemsStore((state) => state.items);
  const addItem = useItemsStore((state) => state.addItem);

  const [resolvedState, setResolvedState] = useState<{
    key: string;
    data: EnrichedMediaDetails;
  } | null>(null);
  const [preloadedPosterState, setPreloadedPosterState] = useState<{
    key: string;
    url: string;
  } | null>(null);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('');
  const [justAddedForKey, setJustAddedForKey] = useState<string | null>(null);

  const targetKey = target ? `${target.id}:${target.title}` : '';
  const isLoadingDetails =
    open && Boolean(target) && resolvedState?.key !== targetKey;
  const details =
    resolvedState?.key === targetKey ? resolvedState.data : null;

  useEffect(() => {
    if (!open || !target) {
      return;
    }

    const controller = new AbortController();
    let isActive = true;
    let preloadImage: HTMLImageElement | null = null;
    const currentKey = `${target.id}:${target.title}`;

    fetchEnrichedMediaDetails(target, { signal: controller.signal })
      .then((enriched) => {
        if (!isActive) return;
        setResolvedState({ key: currentKey, data: enriched });

        if (
          enriched.posterUrl &&
          enriched.posterUrl !== target.coverUrl &&
          typeof Image !== 'undefined'
        ) {
          preloadImage = new Image();
          const candidateUrl = enriched.posterUrl;
          preloadImage.onload = () => {
            if (isActive) {
              setPreloadedPosterState({ key: currentKey, url: candidateUrl });
            }
          };
          preloadImage.onerror = () => {
            // Mantener target.coverUrl si la carátula enriquecida falla
          };
          preloadImage.src = candidateUrl;
        }
      })
      .catch(() => {
        if (isActive) {
          setResolvedState({
            key: currentKey,
            data: buildFallbackDetails(target),
          });
        }
      });

    return () => {
      isActive = false;
      controller.abort();
      if (preloadImage) {
        preloadImage.onload = null;
        preloadImage.onerror = null;
      }
    };
  }, [open, target]);

  const effectiveProvider = useMemo(
    () => (target ? resolveDetailProvider(target) : 'manual'),
    [target]
  );

  const compatibleCollections = useMemo(
    () =>
      user && target
        ? findCompatibleCollections(
            userCollections,
            effectiveProvider,
            target.collectionName
          )
        : [],
    [user, target, userCollections, effectiveProvider]
  );

  const activeTargetCollection = useMemo(() => {
    if (compatibleCollections.length === 0) return null;
    return (
      compatibleCollections.find((col) => col.id === selectedCollectionId) ??
      compatibleCollections[0]
    );
  }, [compatibleCollections, selectedCollectionId]);

  const isAlreadyInTargetCollection = useMemo(() => {
    if (!activeTargetCollection || !target) return false;
    const normalizedTitle = normalizeCompareText(target.title);
    return userItems.some((item) => {
      if (item.collectionId !== activeTargetCollection.id) return false;
      if (target.externalId && item.externalId === target.externalId) {
        return true;
      }
      return normalizeCompareText(item.title) === normalizedTitle;
    });
  }, [activeTargetCollection, target, userItems]);

  if (!target) {
    return null;
  }

  const displayDetails = details ?? buildFallbackDetails(target);
  const preloadedPoster =
    preloadedPosterState?.key === targetKey ? preloadedPosterState.url : undefined;
  const displayPoster =
    preloadedPoster ??
    target.coverUrl ??
    displayDetails.posterUrl;
  const displayFallbackPoster =
    displayPoster !== target.coverUrl
      ? (target.coverUrl ?? displayDetails.fallbackPosterUrl ?? target.fallbackCoverUrl)
      : (displayDetails.fallbackPosterUrl ?? target.fallbackCoverUrl);
  const displayYear = displayDetails.releaseYear ?? target.releaseYear;
  const externalRatingPrefix =
    displayDetails.ratingSource ??
    (effectiveProvider === 'tmdb'
      ? 'TMDB'
      : effectiveProvider === 'rawg'
        ? 'RAWG'
        : undefined);
  const hasFriendRating = typeof target.rating === 'number' && target.rating > 0;
  const hasFriendNotes = Boolean(target.notes?.trim());
  const isWideRawgCover =
    effectiveProvider === 'rawg' &&
    !target.meta?.steamAppId &&
    !displayPoster?.includes('library_600x900');

  const isAddedHere =
    isAlreadyInTargetCollection || justAddedForKey === targetKey;

  const handleQuickAdd = () => {
    if (!user || !activeTargetCollection || isAddedHere) return;

    const initialStatus = resolvePendingStatus(activeTargetCollection);
    if (!initialStatus) {
      toast.error('La colección destino no tiene un estado disponible.');
      return;
    }

    const now = new Date().toISOString();
    const isCompleted = Boolean(initialStatus.isCompleted);

    const nextMeta: Record<string, string | number | boolean> = {
      ...(target.meta ?? {}),
    };
    if (displayDetails.genres.length > 0 && !nextMeta.genres) {
      nextMeta.genres = displayDetails.genres.join(', ');
    }
    if (displayDetails.platforms.length > 0 && !nextMeta.platforms) {
      nextMeta.platforms = displayDetails.platforms.join(', ');
    }
    if (displayFallbackPoster && !nextMeta.fallbackCoverUrl) {
      nextMeta.fallbackCoverUrl = displayFallbackPoster;
    }
    if (
      typeof displayDetails.metacriticScore === 'number' &&
      !nextMeta.metacritic
    ) {
      nextMeta.metacritic = displayDetails.metacriticScore;
    }

    const baseItem = target.externalId
      ? createItemFromSearchResult({
          collectionId: activeTargetCollection.id,
          initialStatusId: initialStatus.id,
          now,
          result: {
            externalId: target.externalId,
            title: displayDetails.title || target.title,
            subtitle:
              target.subtitle ??
              displayDetails.creatorOrStudio ??
              (displayDetails.genres.length > 0
                ? displayDetails.genres.slice(0, 2).join(', ')
                : undefined),
            releaseYear: displayYear,
            coverUrl: displayPoster,
            meta: nextMeta,
          },
        })
      : createItemManual({
          collectionId: activeTargetCollection.id,
          title: displayDetails.title || target.title,
          subtitle:
            target.subtitle ?? displayDetails.creatorOrStudio ?? undefined,
          releaseYear: displayYear,
          coverUrl: displayPoster,
          initialStatusId: initialStatus.id,
          meta: nextMeta,
          now,
        });

    const newItem = {
      ...baseItem,
      xpAwarded: isCompleted,
    };

    addItem(newItem);
    setJustAddedForKey(targetKey);
    toast.success(
      `"${newItem.title}" añadido a ${activeTargetCollection.name} como ${initialStatus.label}`
    );

    const today = now.slice(0, 10);
    const addResult = useGamificationStore.getState().handleUserAction({
      action: 'add_item',
      description: `Ítem añadido desde comunidad: ${newItem.title}`,
      targetId: newItem.id,
      today,
      now,
      collections: useCollectionsStore.getState().collections,
      items: useItemsStore.getState().items,
    });
    notifyGamificationResult(addResult);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          className={cn(
            'fixed z-50 flex flex-col overflow-hidden bg-background text-foreground shadow-2xl outline-hidden',
            'inset-x-0 bottom-0 max-h-[90dvh] w-full rounded-t-2xl border-t border-border/80 pb-[env(safe-area-inset-bottom,0px)]',
            'sm:inset-auto sm:left-[50%] sm:top-[50%] sm:translate-x-[-50%] sm:translate-y-[-50%] sm:w-[calc(100%-2rem)] sm:max-w-2xl sm:max-h-[86vh] sm:rounded-2xl sm:border sm:pb-0',
            'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 duration-200',
            'data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom',
            'sm:data-[state=open]:zoom-in-95 sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:slide-in-from-bottom-0 sm:data-[state=open]:slide-in-from-top-[48%]',
            'motion-reduce:animate-none motion-reduce:transition-none'
          )}
        >
          {/* Indicador deslizable en móvil */}
          <div
            aria-hidden="true"
            className="mx-auto mt-2.5 mb-1 h-1.5 w-10 rounded-full bg-muted-foreground/30 sm:hidden shrink-0"
          />

          {/* Botón cerrar accesible */}
          <DialogPrimitive.Close className="absolute right-3.5 top-3.5 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100/90 text-zinc-700 backdrop-blur-xs transition-colors hover:bg-zinc-200 hover:text-zinc-950 dark:bg-zinc-800/90 dark:text-zinc-200 dark:hover:bg-zinc-700 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring cursor-pointer">
            <X className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Cerrar ficha de detalle</span>
          </DialogPrimitive.Close>

          <div className="relative flex-1 overflow-y-auto overscroll-contain">
            {/* Cabecera con fondo difuminado de portada */}
            <div className="relative overflow-hidden border-b border-border/60 px-5 pt-4 pb-5 sm:px-6 sm:pt-6 sm:pb-6">
              {displayPoster && (
                <img
                  src={displayPoster}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover blur-2xl scale-110 opacity-15 dark:opacity-20"
                />
              )}

              <div className="relative z-10 flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-5 pr-0 sm:pr-8">
                <div
                  className={cn(
                    'shrink-0 overflow-hidden rounded-xl bg-muted shadow-md border border-border/50',
                    isWideRawgCover
                      ? 'w-44 sm:w-48 aspect-video'
                      : 'w-28 sm:w-32 aspect-[2/3]'
                  )}
                >
                  <CoverImage
                    src={displayPoster}
                    fallbackSrc={displayFallbackPoster}
                    alt={displayDetails.title}
                    aspectRatio={isWideRawgCover ? 'video' : 'portrait'}
                    fitMode={isWideRawgCover ? 'contain-blur' : 'auto'}
                    loading="eager"
                    decoding="sync"
                    className="h-full w-full"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                    {target.collectionName && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/85 backdrop-blur-xs px-2.5 py-0.5 text-2xs font-medium text-foreground">
                        {target.collectionIcon && (
                          <span
                            className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm text-white"
                            style={{
                              backgroundColor:
                                target.collectionAccentColor ?? '#6366f1',
                            }}
                          >
                            <CollectionIcon
                              name={target.collectionIcon}
                              className="h-2.5 w-2.5"
                            />
                          </span>
                        )}
                        <span>{target.collectionName}</span>
                      </span>
                    )}

                    {target.statusLabel && (
                      <Badge variant="secondary" className="text-2xs py-0">
                        {target.statusLabel}
                      </Badge>
                    )}

                    {displayYear && (
                      <Badge
                        variant="outline"
                        className="text-2xs py-0 gap-1 bg-background/75"
                      >
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                        <span>{displayYear}</span>
                      </Badge>
                    )}

                    {displayDetails.durationOrLength && (
                      <Badge
                        variant="outline"
                        className="text-2xs py-0 gap-1 bg-background/75"
                      >
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        <span>{displayDetails.durationOrLength}</span>
                      </Badge>
                    )}
                  </div>

                  <div>
                    <DialogTitle className="font-heading text-xl sm:text-2xl font-extrabold tracking-tight text-foreground leading-tight">
                      {displayDetails.title}
                    </DialogTitle>
                    {displayDetails.originalTitle && (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Título original: {displayDetails.originalTitle}
                      </p>
                    )}
                    {displayDetails.tagline && (
                      <p className="mt-1 inline-flex items-center justify-center sm:justify-start gap-1 text-xs italic text-muted-foreground">
                        <Quote className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
                        <span>{displayDetails.tagline}</span>
                      </p>
                    )}
                    <DialogDescription className="sr-only">
                      Ficha de detalle y actividad compartida de {displayDetails.title}
                    </DialogDescription>
                  </div>

                  {displayDetails.directorOrCreator && (
                    <p className="inline-flex items-center justify-center sm:justify-start gap-1.5 text-xs sm:text-sm font-medium text-foreground/85">
                      <Clapperboard
                        className="h-3.5 w-3.5 text-muted-foreground shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        <span className="text-muted-foreground font-normal">
                          Dirección:{' '}
                        </span>
                        {displayDetails.directorOrCreator}
                      </span>
                    </p>
                  )}

                  {displayDetails.creatorOrStudio && (
                    <p className="inline-flex items-center justify-center sm:justify-start gap-1.5 text-xs sm:text-sm font-medium text-foreground/85">
                      {effectiveProvider === 'openLibrary' ? (
                        <BookOpen
                          className="h-3.5 w-3.5 text-muted-foreground shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <User
                          className="h-3.5 w-3.5 text-muted-foreground shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        <span className="text-muted-foreground font-normal">
                          {getCreatorLabel(effectiveProvider)}:{' '}
                        </span>
                        {displayDetails.creatorOrStudio}
                      </span>
                    </p>
                  )}

                  {/* Puntuaciones externas con fuente explícita */}
                  {(displayDetails.averageRating ||
                    displayDetails.metacriticScore) && (
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-0.5">
                      {typeof displayDetails.averageRating === 'number' &&
                        displayDetails.averageRating > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                            <Star
                              className="h-3.5 w-3.5 fill-amber-500 text-amber-500"
                              aria-hidden="true"
                            />
                            <span>
                              {externalRatingPrefix ? `${externalRatingPrefix} ` : ''}
                              {displayDetails.averageRating} /{' '}
                              {displayDetails.ratingScale ?? 10}
                            </span>
                          </span>
                        )}

                      {typeof displayDetails.metacriticScore === 'number' && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-bold',
                            getMetacriticBadgeClass(
                              displayDetails.metacriticScore
                            )
                          )}
                        >
                          <Award className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Metacritic {displayDetails.metacriticScore}
                          </span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Géneros / etiquetas */}
                  {(displayDetails.genres.length > 0 ||
                    displayDetails.tags.length > 0) && (
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 pt-1">
                      {displayDetails.genres.slice(0, 5).map((genre) => (
                        <Badge
                          key={genre}
                          variant="secondary"
                          className="text-[11px] font-medium px-2 py-0.5"
                        >
                          {genre}
                        </Badge>
                      ))}
                      {displayDetails.genres.length === 0 &&
                        displayDetails.tags.slice(0, 4).map((tag) => (
                          <Badge
                            key={tag}
                            variant="outline"
                            className="text-[11px] font-medium px-2 py-0.5 gap-1"
                          >
                            <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>{tag}</span>
                          </Badge>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Cuerpo principal de detalles */}
            <div className="space-y-5 px-5 py-5 sm:px-6">
              {/* Skeleton de carga bajo demanda */}
              {isLoadingDetails && (
                <div
                  role="status"
                  aria-busy="true"
                  aria-label="Cargando detalles adicionales"
                  className="space-y-3 animate-pulse"
                >
                  <div className="h-4 w-28 rounded-md bg-muted" />
                  <div className="space-y-2">
                    <div className="h-3.5 w-full rounded-md bg-muted" />
                    <div className="h-3.5 w-11/12 rounded-md bg-muted" />
                    <div className="h-3.5 w-3/4 rounded-md bg-muted" />
                  </div>
                </div>
              )}

              {/* Sinopsis / descripción */}
              {!isLoadingDetails && displayDetails.synopsis && (
                <section className="space-y-1.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Film className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sinopsis</span>
                  </h3>
                  <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed whitespace-pre-line">
                    {displayDetails.synopsis}
                  </p>
                </section>
              )}

              {/* Reparto principal (TMDB) */}
              {!isLoadingDetails && displayDetails.cast.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reparto principal</span>
                  </h3>
                  <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed">
                    {displayDetails.cast.join(', ')}
                  </p>
                </section>
              )}

              {/* Dónde ver en España (TMDB watch/providers -> ES flatrate) */}
              {!isLoadingDetails &&
                displayDetails.watchProviders.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        <Tv className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Dónde ver en España</span>
                      </h3>
                      {displayDetails.watchLink && (
                        <a
                          href={displayDetails.watchLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-medium text-primary hover:underline"
                        >
                          JustWatch
                        </a>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {displayDetails.watchProviders.map((wp) => (
                        <div
                          key={wp.providerId}
                          className="inline-flex items-center gap-2 rounded-xl border border-border/70 bg-muted/40 px-2.5 py-1.5 text-xs font-medium text-foreground"
                        >
                          {wp.logoUrl && (
                            <img
                              src={wp.logoUrl}
                              alt={wp.providerName}
                              className="h-6 w-6 rounded-md object-cover shadow-2xs"
                            />
                          )}
                          <span>{wp.providerName}</span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

              {/* Plataformas de videojuegos (RAWG) */}
              {!isLoadingDetails && displayDetails.platforms.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Plataformas</span>
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {displayDetails.platforms.map((platform) => (
                      <Badge
                        key={platform}
                        variant="outline"
                        className="text-xs font-medium bg-background"
                      >
                        {platform}
                      </Badge>
                    ))}
                  </div>
                </section>
              )}

              {/* Valoración y reseña del coleccionista / amigo */}
              <section className="rounded-xl border border-border/70 bg-muted/35 p-3.5 sm:p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Sparkles
                      className="h-3.5 w-3.5 text-primary"
                      aria-hidden="true"
                    />
                    <span>En la estantería de</span>
                    <Link
                      to={`/u/${target.ownerUsername}`}
                      onClick={() => onOpenChange(false)}
                      className="font-semibold text-foreground hover:text-primary hover:underline"
                    >
                      {target.ownerName}
                    </Link>
                  </div>

                  {hasFriendRating && (
                    <StarRating value={target.rating} readonly size="sm" />
                  )}
                </div>

                {hasFriendNotes ? (
                  <blockquote className="rounded-lg border-l-3 border-l-primary/70 bg-background/80 px-3 py-2 text-xs sm:text-sm text-foreground italic leading-relaxed">
                    &ldquo;{target.notes}&rdquo;
                  </blockquote>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {hasFriendRating
                      ? 'Valorado sin reseña escrita.'
                      : 'Añadido a su colección pública sin valoración ni reseña todavía.'}
                  </p>
                )}
              </section>

              {/* Acción rápida: "+ Añadir a mi colección" */}
              {user && activeTargetCollection && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-t border-border/60 pt-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">
                      {compatibleCollections.length > 1
                        ? 'Elige tu colección destino:'
                        : `Colección compatible: ${activeTargetCollection.name}`}
                    </p>
                    {compatibleCollections.length > 1 && (
                      <select
                        aria-label="Seleccionar colección destino"
                        value={activeTargetCollection.id}
                        onChange={(e) =>
                          setSelectedCollectionId(e.target.value)
                        }
                        className="w-full sm:w-auto max-w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs font-medium text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {compatibleCollections.map((col) => (
                          <option key={col.id} value={col.id}>
                            {col.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    disabled={isAddedHere}
                    onClick={handleQuickAdd}
                    className="gap-1.5 shrink-0 cursor-pointer"
                  >
                    {isAddedHere ? (
                      <>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>Ya en tu colección</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>Añadir a mi colección</span>
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
