import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import {
  Award,
  Bookmark,
  Calendar,
  Check,
  Clapperboard,
  Clock,
  Film,
  FolderPlus,
  Gamepad2,
  Lock,
  Palette,
  Plus,
  Quote,
  Sparkles,
  Star,
  Trash2,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { Header } from '@/components/custom/Header';
import { BackToCollectionsLink } from '@/components/custom/BackToCollectionsLink';
import { EmptyState } from '@/components/custom/EmptyState';
import { CoverImage } from '@/components/custom/CoverImage';
import { StarRating } from '@/components/custom/StarRating';
import { sanitizeSafeUrl } from '@/utils/securitySanitizer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog';
import { ColorPicker } from '@/features/collections/components/ColorPicker';
import { IconPicker } from '@/features/collections/components/IconPicker';
import { CollectionIcon } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type {
  Collection,
  CollectionStatus,
} from '@/interfaces/collection.interface';
import type { EnrichedMediaDetails } from '@/interfaces/provider.interface';
import type { SavedItem } from '@/interfaces/saved.interface';
import {
  COLLECTION_TEMPLATES,
  createCollection,
} from '@/features/collections/core/templates';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import {
  createItemFromSearchResult,
  createItemManual,
} from '@/features/items/core/items';
import { useItemsStore } from '@/features/items/store/items.store';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import { notifyGamificationResult } from '@/features/gamification/core/notifications';
import {
  buildFallbackDetails,
  fetchEnrichedMediaDetails,
  type MediaDetailsInput,
} from '@/providers/mediaDetailsService';
import {
  FIXED_SAVED_COLLECTION_NAME,
  filterCompatibleUserCollections,
  inferProviderFromSubcollection,
  useSavedItemsStore,
} from '@/stores/savedItems.store';

function buildTemplateCollectionForSavedItem(
  savedItem: SavedItem,
  now: string
): Collection {
  const targetProvider = inferProviderFromSubcollection(
    savedItem.subcollection,
    savedItem.provider
  );
  const template =
    COLLECTION_TEMPLATES.find((tpl) => tpl.provider === targetProvider) ??
    COLLECTION_TEMPLATES.find((tpl) => tpl.id === 'custom')!;

  const statuses: CollectionStatus[] = template.defaultStatuses.map((s) => ({
    ...s,
    id: crypto.randomUUID(),
  }));

  return createCollection(
    {
      name:
        targetProvider === 'manual' ? savedItem.subcollection : template.name,
      description: template.description,
      icon: template.icon,
      accentColor: template.accentColor,
      provider: targetProvider,
      statuses,
      isPublic: true,
    },
    now
  );
}

interface SavedItemPromoteModalProps {
  item: SavedItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function SavedItemPromoteModal({
  item,
  open,
  onOpenChange,
}: SavedItemPromoteModalProps) {
  const collections = useCollectionsStore((state) => state.collections);
  const addCollection = useCollectionsStore((state) => state.addCollection);
  const addItem = useItemsStore((state) => state.addItem);
  const removeSavedItem = useSavedItemsStore((state) => state.removeSavedItem);

  const [resolvedState, setResolvedState] = useState<{
    key: string;
    data: EnrichedMediaDetails;
  } | null>(null);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('');
  const [selectedStatusId, setSelectedStatusId] = useState<string>('');
  const [rating, setRating] = useState<number | undefined>(undefined);
  const [notes, setNotes] = useState('');

  const itemKey = item?.id ?? '';
  const isLoadingDetails =
    open && Boolean(item) && resolvedState?.key !== itemKey;
  const details = resolvedState?.key === itemKey ? resolvedState.data : null;

  useEffect(() => {
    if (!open || !item) {
      return;
    }

    const controller = new AbortController();
    let isActive = true;
    const input: MediaDetailsInput = {
      title: item.title,
      subtitle: item.subtitle,
      releaseYear: item.releaseYear,
      externalId: item.externalId,
      coverUrl: item.coverUrl,
      fallbackCoverUrl: item.fallbackCoverUrl,
      provider: item.provider,
      collectionName: item.subcollection,
      meta: item.meta,
    };

    fetchEnrichedMediaDetails(input, { signal: controller.signal })
      .then((enriched) => {
        if (isActive) {
          setResolvedState({ key: item.id, data: enriched });
        }
      })
      .catch(() => {
        if (isActive) {
          setResolvedState({
            key: item.id,
            data: buildFallbackDetails(input, item.provider),
          });
        }
      });

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [open, item]);

  const compatibleCollections = useMemo(
    () => (item ? filterCompatibleUserCollections(collections, item) : []),
    [collections, item]
  );

  const activeCollection = useMemo(() => {
    if (compatibleCollections.length === 0) return null;
    return (
      compatibleCollections.find((col) => col.id === selectedCollectionId) ??
      compatibleCollections[0]
    );
  }, [compatibleCollections, selectedCollectionId]);

  const sortedStatuses = useMemo(
    () =>
      activeCollection
        ? [...activeCollection.statuses].sort((a, b) => a.order - b.order)
        : [],
    [activeCollection]
  );

  const activeStatus = useMemo(() => {
    if (sortedStatuses.length === 0) return null;
    return (
      sortedStatuses.find((s) => s.id === selectedStatusId) ??
      sortedStatuses.find((s) => !s.isCompleted && /pendiente/i.test(s.label)) ??
      sortedStatuses[0]
    );
  }, [sortedStatuses, selectedStatusId]);

  if (!item) {
    return null;
  }

  const fallbackInput: MediaDetailsInput = {
    title: item.title,
    subtitle: item.subtitle,
    releaseYear: item.releaseYear,
    externalId: item.externalId,
    coverUrl: item.coverUrl,
    fallbackCoverUrl: item.fallbackCoverUrl,
    provider: item.provider,
    collectionName: item.subcollection,
    meta: item.meta,
  };
  const displayDetails =
    details ?? buildFallbackDetails(fallbackInput, item.provider);
  const displayPoster = item.coverUrl ?? displayDetails.posterUrl;
  const displayYear = displayDetails.releaseYear ?? item.releaseYear;
  const isWideRawgCover =
    item.provider === 'rawg' &&
    !item.meta?.steamAppId &&
    !displayPoster?.includes('library_600x900');

  const resetFormState = () => {
    setSelectedCollectionId('');
    setSelectedStatusId('');
    setRating(undefined);
    setNotes('');
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      resetFormState();
    }
    onOpenChange(nextOpen);
  };

  const handleCreateCompatibleCollection = () => {
    const now = new Date().toISOString();
    const created = buildTemplateCollectionForSavedItem(item, now);
    addCollection(created);
    setSelectedCollectionId(created.id);
    const defaultStatus = [...created.statuses].sort(
      (a, b) => a.order - b.order
    )[0];
    if (defaultStatus) {
      setSelectedStatusId(defaultStatus.id);
    }
    toast.success(`Colección «${created.name}» creada y lista para usar`);
  };

  const handleRemoveFromSaved = () => {
    removeSavedItem(item.id);
    toast.info(`"${item.title}" eliminado de Guardados`);
    handleOpenChange(false);
  };

  const handlePromoteToCollection = () => {
    if (!activeCollection || !activeStatus) return;

    const now = new Date().toISOString();
    const isCompleted = Boolean(activeStatus.isCompleted);
    const trimmedNotes = notes.trim();
    const validRating =
      typeof rating === 'number' && rating > 0 ? rating : undefined;
    const hasReview = Boolean(validRating || trimmedNotes.length > 0);

    const nextMeta: Record<string, string | number | boolean> = {
      ...item.meta,
    };
    if (displayDetails.genres.length > 0 && !nextMeta.genres) {
      nextMeta.genres = displayDetails.genres.join(', ');
    }
    if (displayDetails.platforms.length > 0 && !nextMeta.platforms) {
      nextMeta.platforms = displayDetails.platforms.join(', ');
    }
    if (item.fallbackCoverUrl && !nextMeta.fallbackCoverUrl) {
      nextMeta.fallbackCoverUrl = item.fallbackCoverUrl;
    }
    if (
      typeof displayDetails.metacriticScore === 'number' &&
      !nextMeta.metacritic
    ) {
      nextMeta.metacritic = displayDetails.metacriticScore;
    }

    const baseItem = item.externalId
      ? createItemFromSearchResult({
          collectionId: activeCollection.id,
          initialStatusId: activeStatus.id,
          now,
          result: {
            externalId: item.externalId,
            title: displayDetails.title || item.title,
            subtitle: item.subtitle ?? displayDetails.creatorOrStudio,
            releaseYear: displayYear,
            coverUrl: displayPoster,
            meta: nextMeta,
          },
        })
      : createItemManual({
          collectionId: activeCollection.id,
          title: displayDetails.title || item.title,
          subtitle: item.subtitle ?? displayDetails.creatorOrStudio,
          releaseYear: displayYear,
          coverUrl: displayPoster,
          initialStatusId: activeStatus.id,
          meta: nextMeta,
          now,
        });

    const newItem = {
      ...baseItem,
      rating: validRating,
      notes: trimmedNotes || undefined,
      xpAwarded: isCompleted,
      reviewXpAwarded: hasReview,
      completedAt: isCompleted ? now : undefined,
    };

    addItem(newItem);
    removeSavedItem(item.id);
    toast.success(
      `"${newItem.title}" movido a ${activeCollection.name} (${activeStatus.label})`
    );

    const today = now.slice(0, 10);
    const updatedCollections = useCollectionsStore.getState().collections;
    const updatedItems = useItemsStore.getState().items;

    const addResult = useGamificationStore.getState().handleUserAction({
      action: 'add_item',
      description: `Ítem añadido desde Guardados: ${newItem.title}`,
      targetId: newItem.id,
      today,
      now,
      collections: updatedCollections,
      items: updatedItems,
    });
    notifyGamificationResult(addResult);

    if (isCompleted) {
      const completeResult = useGamificationStore.getState().handleUserAction({
        action: 'complete_item',
        description: `Ítem completado desde Guardados: ${newItem.title}`,
        targetId: newItem.id,
        today,
        now,
        collections: updatedCollections,
        items: updatedItems,
      });
      notifyGamificationResult(completeResult);
    }

    if (hasReview) {
      const reviewResult = useGamificationStore.getState().handleUserAction({
        action: 'rate_and_review',
        description: `Valoración añadida desde Guardados: ${newItem.title}`,
        targetId: newItem.id,
        today,
        now,
        collections: updatedCollections,
        items: updatedItems,
      });
      notifyGamificationResult(reviewResult);
    }

    handleOpenChange(false);
  };

  const externalScoreSource =
    displayDetails.ratingSource ??
    (item.provider === 'tmdb'
      ? 'TMDB'
      : item.provider === 'rawg'
        ? 'RAWG'
        : undefined);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          className={cn(
            'fixed z-50 flex flex-col overflow-hidden bg-background text-foreground shadow-2xl outline-hidden',
            'inset-x-0 bottom-0 max-h-[92dvh] w-full rounded-t-2xl border-t border-border/80 pb-[env(safe-area-inset-bottom,0px)]',
            'sm:inset-auto sm:left-[50%] sm:top-[50%] sm:translate-x-[-50%] sm:translate-y-[-50%] sm:w-[calc(100%-2rem)] sm:max-w-2xl sm:max-h-[88vh] sm:rounded-2xl sm:border sm:pb-0',
            'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 duration-200',
            'data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom',
            'sm:data-[state=open]:zoom-in-95 sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:slide-in-from-bottom-0 sm:data-[state=open]:slide-in-from-top-[48%]',
            'motion-reduce:animate-none motion-reduce:transition-none'
          )}
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-2.5 mb-1 h-1.5 w-10 rounded-full bg-muted-foreground/30 sm:hidden shrink-0"
          />

          <DialogPrimitive.Close className="absolute right-3.5 top-3.5 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100/90 text-zinc-700 backdrop-blur-xs transition-colors hover:bg-zinc-200 hover:text-zinc-950 dark:bg-zinc-800/90 dark:text-zinc-200 dark:hover:bg-zinc-700 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring cursor-pointer">
            <X className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Cerrar ficha</span>
          </DialogPrimitive.Close>

          <div className="relative flex-1 overflow-y-auto overscroll-contain">
            {/* Cabecera visual */}
            <div className="relative overflow-hidden border-b border-border/60 px-5 pt-4 pb-5 sm:px-6 sm:pt-6">
              {sanitizeSafeUrl(displayPoster, { allowDataImage: true }) && (
                <img
                  src={sanitizeSafeUrl(displayPoster, { allowDataImage: true })}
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
                    fallbackSrc={item.fallbackCoverUrl}
                    alt={displayDetails.title}
                    aspectRatio={isWideRawgCover ? 'video' : 'portrait'}
                    fitMode={isWideRawgCover ? 'contain-blur' : 'auto'}
                    loading="eager"
                    decoding="sync"
                    className="h-full w-full"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                    <Badge variant="secondary" className="text-2xs py-0">
                      Guardados · {item.subcollection}
                    </Badge>

                    {displayYear && (
                      <Badge variant="outline" className="text-2xs py-0 gap-1">
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                        <span>{displayYear}</span>
                      </Badge>
                    )}

                    {displayDetails.durationOrLength && (
                      <Badge variant="outline" className="text-2xs py-0 gap-1">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        <span>{displayDetails.durationOrLength}</span>
                      </Badge>
                    )}
                  </div>

                  <div>
                    <DialogTitle className="font-heading text-xl sm:text-2xl font-extrabold tracking-tight text-foreground leading-tight">
                      {displayDetails.title}
                    </DialogTitle>
                    {displayDetails.tagline && (
                      <p className="mt-1 inline-flex items-center justify-center sm:justify-start gap-1 text-xs italic text-muted-foreground">
                        <Quote
                          className="h-3 w-3 shrink-0 opacity-70"
                          aria-hidden="true"
                        />
                        <span>{displayDetails.tagline}</span>
                      </p>
                    )}
                    <DialogDescription className="sr-only">
                      Ficha de ítem guardado y opciones para añadir a tu colección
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
                              {externalScoreSource
                                ? `${externalScoreSource} `
                                : ''}
                              {displayDetails.averageRating} /{' '}
                              {displayDetails.ratingScale ?? 10}
                            </span>
                          </span>
                        )}

                      {typeof displayDetails.metacriticScore === 'number' && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                          <Award className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Metacritic {displayDetails.metacriticScore}
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Detalles enriquecidos + formulario de promoción a colección */}
            <div className="space-y-5 px-5 py-5 sm:px-6">
              {isLoadingDetails && (
                <div
                  role="status"
                  aria-busy="true"
                  aria-label="Cargando detalles del título"
                  className="space-y-2.5 animate-pulse"
                >
                  <div className="h-3.5 w-24 rounded bg-muted" />
                  <div className="h-3.5 w-full rounded bg-muted" />
                  <div className="h-3.5 w-4/5 rounded bg-muted" />
                </div>
              )}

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

              {!isLoadingDetails && displayDetails.cast.length > 0 && (
                <section className="space-y-1.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reparto principal</span>
                  </h3>
                  <p className="text-xs sm:text-sm text-foreground/90">
                    {displayDetails.cast.join(', ')}
                  </p>
                </section>
              )}

              {!isLoadingDetails &&
                displayDetails.watchProviders.length > 0 && (
                  <section className="space-y-2">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <Tv className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Dónde ver en España</span>
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {displayDetails.watchProviders.map((wp) => {
                        const safeLogo = sanitizeSafeUrl(wp.logoUrl, {
                          allowDataImage: true,
                        });
                        return (
                          <span
                            key={wp.providerId}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-border/70 bg-muted/40 px-2.5 py-1 text-xs font-medium"
                          >
                            {safeLogo && (
                              <img
                                src={safeLogo}
                                alt={wp.providerName}
                                className="h-5 w-5 rounded object-cover"
                              />
                            )}
                            <span>{wp.providerName}</span>
                          </span>
                        );
                      })}
                    </div>
                  </section>
                )}

              {!isLoadingDetails && displayDetails.platforms.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Plataformas</span>
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {displayDetails.platforms.map((platform) => (
                      <Badge key={platform} variant="outline" className="text-xs">
                        {platform}
                      </Badge>
                    ))}
                  </div>
                </section>
              )}

              {/* Flujo de promoción: Añadir a mi colección */}
              <section
                aria-label="Añadir a mi colección"
                className="rounded-xl border border-border/80 bg-muted/30 p-4 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-heading font-bold text-foreground">
                    <Sparkles
                      className="h-4 w-4 text-primary"
                      aria-hidden="true"
                    />
                    <span>Añadir a mi colección</span>
                  </h3>
                  <span className="text-2xs text-muted-foreground">
                    Categoría: {item.subcollection}
                  </span>
                </div>

                {compatibleCollections.length === 0 ? (
                  <div className="space-y-3 rounded-lg border border-dashed border-border p-3 text-xs">
                    <p className="text-muted-foreground leading-relaxed">
                      Aún no tienes ninguna colección compatible con{' '}
                      <strong className="text-foreground">
                        {item.subcollection}
                      </strong>
                      . Crea una con un toque para mover este título.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleCreateCompatibleCollection}
                      className="gap-1.5 cursor-pointer"
                    >
                      <FolderPlus className="h-4 w-4" aria-hidden="true" />
                      <span>Crear colección compatible</span>
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label
                          htmlFor="promote-collection"
                          className="text-xs font-medium"
                        >
                          Colección destino
                        </Label>
                        <select
                          id="promote-collection"
                          aria-label="Colección destino"
                          value={activeCollection?.id ?? ''}
                          onChange={(e) => {
                            setSelectedCollectionId(e.target.value);
                            setSelectedStatusId('');
                          }}
                          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-base md:text-xs font-medium text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {compatibleCollections.map((col) => (
                            <option key={col.id} value={col.id}>
                              {col.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <Label
                          htmlFor="promote-status"
                          className="text-xs font-medium"
                        >
                          Estado inicial
                        </Label>
                        <select
                          id="promote-status"
                          aria-label="Estado en la colección"
                          value={activeStatus?.id ?? ''}
                          onChange={(e) => setSelectedStatusId(e.target.value)}
                          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-base md:text-xs font-medium text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {sortedStatuses.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-medium">
                          Puntuación (opcional)
                        </Label>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {rating
                            ? `${
                                Number.isInteger(rating)
                                  ? rating
                                  : rating.toFixed(1).replace('.', ',')
                              } / 5`
                            : 'Sin calificar'}
                        </span>
                      </div>
                      <StarRating value={rating} onChange={setRating} size="md" />
                    </div>

                    <div className="space-y-1.5">
                      <Label
                        htmlFor="promote-notes"
                        className="text-xs font-medium"
                      >
                        Comentario o reseña personal (opcional)
                      </Label>
                      <Textarea
                        id="promote-notes"
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Escribe qué te pareció o por qué quieres catalogarlo..."
                        className="text-base md:text-xs"
                      />
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleRemoveFromSaved}
                        className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Eliminar de Guardados</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        onClick={handlePromoteToCollection}
                        className="gap-1.5 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>Confirmar y añadir a mi colección</span>
                      </Button>
                    </div>
                  </div>
                )}

                {compatibleCollections.length === 0 && (
                  <div className="flex justify-start pt-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleRemoveFromSaved}
                      className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Eliminar de Guardados</span>
                    </Button>
                  </div>
                )}
              </section>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

/**
 * Vista dedicada de la colección privada "Guardados" (/saved) con sub-colecciones canónicas,
 * personalización visual (solo color e icono) y promoción a colecciones compatibles.
 */
export function SavedCollectionPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const savedItems = useSavedItemsStore((state) => state.savedItems);
  const visualConfig = useSavedItemsStore((state) => state.visualConfig);
  const updateVisualConfig = useSavedItemsStore(
    (state) => state.updateVisualConfig
  );

  const initialTab = searchParams.get('tab')?.trim() || 'Todas';
  const [selectedSubcollection, setSelectedSubcollection] =
    useState<string>(initialTab);

  const handleSelectSubcollection = (tab: string) => {
    setSelectedSubcollection(tab);
    const nextParams = new URLSearchParams(searchParams);
    if (tab === 'Todas') {
      nextParams.delete('tab');
    } else {
      nextParams.set('tab', tab);
    }
    setSearchParams(nextParams, { replace: true });
  };
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [draftColor, setDraftColor] = useState(visualConfig.color);
  const [draftIcon, setDraftIcon] = useState(visualConfig.icon);

  const subcollections = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of savedItems) {
      counts.set(item.subcollection, (counts.get(item.subcollection) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({
      name,
      count,
    }));
  }, [savedItems]);

  const effectiveFilter =
    selectedSubcollection === 'Todas' ||
    subcollections.some((sub) => sub.name === selectedSubcollection)
      ? selectedSubcollection
      : 'Todas';

  const visibleItems = useMemo(
    () =>
      effectiveFilter === 'Todas'
        ? savedItems
        : savedItems.filter((item) => item.subcollection === effectiveFilter),
    [savedItems, effectiveFilter]
  );

  const activeDetailItem = useMemo(
    () => savedItems.find((it) => it.id === selectedItemId) ?? null,
    [savedItems, selectedItemId]
  );

  const handleOpenCustomize = () => {
    setDraftColor(visualConfig.color);
    setDraftIcon(visualConfig.icon);
    setIsCustomizeOpen(true);
  };

  const handleSaveAppearance = (e: React.FormEvent) => {
    e.preventDefault();
    updateVisualConfig({ color: draftColor, icon: draftIcon });
    setIsCustomizeOpen(false);
    toast.success('Aspecto de Guardados actualizado');
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="container mx-auto max-w-7xl flex-1 px-4 sm:px-6 py-6 sm:py-8">
        <div className="mb-6">
          <BackToCollectionsLink />
        </div>

        {/* Cabecera fija de Guardados con color e icono personalizables */}
        <section
          style={
            {
              '--collection-accent': visualConfig.color,
            } as React.CSSProperties
          }
          className="relative overflow-hidden rounded-2xl border border-border/70 bg-card p-5 sm:p-6 shadow-xs"
        >
          <div className="absolute inset-x-0 top-0 h-1.5 bg-[var(--collection-accent)]" />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                style={{ backgroundColor: visualConfig.color }}
              >
                <CollectionIcon name={visualConfig.icon} className="h-6 w-6" />
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="collection-accent-title font-heading text-2xl sm:text-3xl font-extrabold tracking-tight">
                    {FIXED_SAVED_COLLECTION_NAME}
                  </h1>
                  <Badge variant="secondary" className="gap-1 text-xs">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    <span>Privada</span>
                  </Badge>
                  <Badge variant="outline" className="text-xs tabular-nums">
                    {savedItems.length}{' '}
                    {savedItems.length === 1 ? 'ítem' : 'ítems'}
                  </Badge>
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Títulos guardados desde Social y perfiles públicos para
                  clasificar y puntuar en tus colecciones.
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleOpenCustomize}
              className="gap-2 self-start sm:self-auto shrink-0 cursor-pointer"
            >
              <Palette className="h-4 w-4" aria-hidden="true" />
              <span>Personalizar aspecto</span>
            </Button>
          </div>
        </section>

        {/* Pestañas por sub-colección canónica */}
        {subcollections.length > 0 && (
          <div
            role="tablist"
            aria-label="Sub-colecciones de Guardados"
            className="mt-6 flex flex-wrap gap-2 border-b border-border/60 pb-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={effectiveFilter === 'Todas'}
              onClick={() => handleSelectSubcollection('Todas')}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-medium transition-all cursor-pointer',
                effectiveFilter === 'Todas'
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-primary dark:bg-primary dark:text-primary-foreground shadow-xs font-semibold'
                  : 'border-border/60 bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <span>Todas</span>
              <span className="rounded-full bg-black/15 dark:bg-white/15 px-1.5 py-0.2 text-2xs font-semibold">
                {savedItems.length}
              </span>
            </button>

            {subcollections.map((sub) => {
              const isSelected = effectiveFilter === sub.name;
              return (
                <button
                  key={sub.name}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleSelectSubcollection(sub.name)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-medium transition-all cursor-pointer',
                    isSelected
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-primary dark:bg-primary dark:text-primary-foreground shadow-xs font-semibold'
                      : 'border-border/60 bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  <span>{sub.name}</span>
                  <span className="rounded-full bg-black/15 dark:bg-white/15 px-1.5 py-0.2 text-2xs font-semibold">
                    {sub.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Cuadrícula de ítems guardados o estado vacío */}
        <div className="mt-6">
          {savedItems.length === 0 ? (
            <EmptyState
              icon={
                <Bookmark
                  className="h-6 w-6 text-muted-foreground"
                  aria-hidden="true"
                />
              }
              title="No tienes ítems en Guardados"
              description="Cuando descubras títulos interesantes en el muro Social o en perfiles públicos, pulsa «Guardar en Guardados» para tenerlos a mano."
              action={
                <div className="flex flex-wrap justify-center gap-2 mt-2">
                  <Link to="/social">
                    <Button variant="default" size="sm">
                      Ir a Social
                    </Button>
                  </Link>
                  <Link to="/">
                    <Button variant="outline" size="sm">
                      Volver a colecciones
                    </Button>
                  </Link>
                </div>
              }
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {visibleItems.map((saved) => {
                const isWideGameCover =
                  saved.provider === 'rawg' &&
                  !saved.meta?.steamAppId &&
                  !saved.coverUrl?.includes('library_600x900');

                return (
                  <article
                    key={saved.id}
                    className="group flex flex-col justify-between overflow-hidden rounded-xl border border-border/70 bg-card p-2.5 shadow-xs transition-all hover:border-border hover:shadow-md"
                  >
                    <div>
                      <div className="relative w-full overflow-hidden rounded-lg bg-muted shadow-2xs">
                        <button
                          type="button"
                          onClick={() => setSelectedItemId(saved.id)}
                          aria-label={`Abrir ficha de ${saved.title}`}
                          className="group/cover block w-full cursor-pointer text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                        >
                          <CoverImage
                            src={saved.coverUrl}
                            fallbackSrc={saved.fallbackCoverUrl}
                            alt={saved.title}
                            aspectRatio={
                              isWideGameCover ? 'four-three' : 'portrait'
                            }
                            fitMode={isWideGameCover ? 'contain-blur' : 'auto'}
                            className="w-full transition-transform duration-200 group-hover/cover:scale-105"
                          />
                        </button>

                        <div className="pointer-events-none absolute top-1.5 left-1.5 z-20">
                          <Badge
                            variant="secondary"
                            className="text-3xs py-0 px-1.5 backdrop-blur-md bg-background/85 font-medium shadow-2xs"
                          >
                            {saved.subcollection}
                          </Badge>
                        </div>
                      </div>

                      <h2 className="mt-2 font-heading text-xs sm:text-sm font-bold text-foreground line-clamp-2">
                        <button
                          type="button"
                          onClick={() => setSelectedItemId(saved.id)}
                          aria-label={`Clasificar ${saved.title}`}
                          className="text-left cursor-pointer hover:text-primary hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-sm transition-colors"
                        >
                          {saved.title}
                        </button>
                      </h2>
                    </div>

                    <div className="mt-2 pt-2 border-t border-border/40 flex items-center justify-between gap-1 text-2xs text-muted-foreground">
                      <span className="truncate">
                        {saved.sourceOwnerUsername
                          ? `De @${saved.sourceOwnerUsername}`
                          : saved.releaseYear ?? saved.subcollection}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedItemId(saved.id)}
                        className="font-semibold text-primary hover:underline shrink-0 cursor-pointer"
                      >
                        Añadir
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Diálogo para personalizar únicamente color e icono (nombre bloqueado) */}
      <Dialog open={isCustomizeOpen} onOpenChange={setIsCustomizeOpen}>
        <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Personalizar aspecto de Guardados</DialogTitle>
            <DialogDescription>
              Elige el color de acento y el icono de tu colección privada
              Guardados.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveAppearance} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="saved-fixed-name">Nombre de la colección</Label>
              <Input
                id="saved-fixed-name"
                value={FIXED_SAVED_COLLECTION_NAME}
                disabled
                readOnly
                aria-label="Nombre fijo de Guardados"
                className="bg-muted text-muted-foreground cursor-not-allowed"
              />
              <p className="text-[11px] text-muted-foreground">
                El nombre «Guardados» es fijo y no se puede modificar.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label>Color de acento</Label>
              <ColorPicker value={draftColor} onChange={setDraftColor} />
            </div>

            <div className="space-y-1.5">
              <Label>Icono representativo</Label>
              <IconPicker value={draftIcon} onChange={setDraftIcon} />
            </div>

            <div className="flex justify-end gap-2 border-t border-border/60 pt-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCustomizeOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" className="gap-1.5">
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Guardar aspecto</span>
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal de ficha completa y promoción a colección propia */}
      <SavedItemPromoteModal
        item={activeDetailItem}
        open={activeDetailItem !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setSelectedItemId(null);
          }
        }}
      />
    </div>
  );
}
