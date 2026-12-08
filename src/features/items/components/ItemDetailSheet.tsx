import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Award,
  Calendar,
  Clock,
  ExternalLink,
  Star,
  Trash2,
  Save,
  CheckCircle2,
  Upload,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { uploadCoverImage } from '@/features/items/core/coverUploadService';
import { useSyncStore } from '@/features/sync/store/sync.store';
import {
  sanitizeExternalLinkUrl,
  sanitizeSafeUrl,
} from '@/utils/securitySanitizer';
import type { Item } from '@/interfaces/item.interface';
import type {
  Collection,
  ProviderType,
} from '@/interfaces/collection.interface';
import type { EnrichedMediaDetails } from '@/interfaces/provider.interface';
import {
  buildFallbackDetails,
  fetchEnrichedMediaDetails,
  type MediaDetailsInput,
} from '@/providers/mediaDetailsService';
import { useItemsStore } from '@/features/items/store/items.store';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import { notifyGamificationResult } from '@/features/gamification/core/notifications';
import { triggerPublicItemSyncNow } from '@/features/sync/hooks/useSyncEngine';
import { CoverImage, type CoverAspectRatio, type CoverFitMode } from '@/components/custom/CoverImage';
import { resolveEffectiveProvider } from '@/features/collections/core/templates';
import {
  isItemInCompletedStatus,
  isStatusCompleted,
  resolveItemStatus,
  resolveStatusTransition,
} from '@/features/collections/core/collectionStatuses';
import { StarRating } from '@/components/custom/StarRating';
import { normalizeRatingHalfStep } from '@/features/items/core/items';
import { ConfirmDialog } from '@/components/custom/ConfirmDialog';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';

export interface Props {
  item: Item | null;
  collection: Collection;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: (itemId: string) => void;
}

const HIDDEN_META_KEYS = new Set([
  'rawgid',
  'tmdbid',
  'tvmazeid',
  'steamappid',
  'openlibrarykey',
  'googlebooksid',
  'goodreadsbookid',
  'importbatchid',
  'musicbrainzid',
  'bggid',
  'coverorientation',
  'fallbackcoverurl',
  'importsource',
]);

const ENRICHED_SUPERSEDED_META_KEYS = new Set([
  'genres',
  'platforms',
  'rating',
  'tmdbrating',
  'tvmazerating',
  'metacritic',
  'synopsis',
]);

const META_LABEL_ES: Record<string, string> = {
  genres: 'Géneros',
  platforms: 'Plataformas',
  rating: 'Valoración',
  tmdbrating: 'Valoración',
  tvmazerating: 'Valoración',
  metacritic: 'Metacritic',
  source: 'Origen',
  letterboxduri: 'Enlace Letterboxd',
  letterboxdurl: 'Enlace Letterboxd',
  synopsis: 'Sinopsis',
  mediatype: 'Tipo',
  releasetype: 'Formato',
  authors: 'Autor',
  author: 'Autor',
  artist: 'Artista',
  creator: 'Creador',
  developer: 'Estudio',
  developers: 'Estudio',
  publisher: 'Editorial',
  pages: 'Páginas',
  isbn: 'ISBN',
  isbn13: 'ISBN-13',
  dateread: 'Fecha de lectura',
  runtime: 'Duración',
  watcheddate: 'Fecha de visionado',
  rewatch: 'Revisionado',
};

const SOURCE_VALUES_ES: Record<string, string> = {
  letterboxd: 'Letterboxd',
  goodreads: 'Goodreads',
  googlebooks: 'Google Books',
  wikidata: 'Wikidata / BGG',
  bgg: 'BoardGameGeek',
  tmdb: 'TMDB',
  rawg: 'RAWG',
  openlibrary: 'Open Library',
  musicbrainz: 'MusicBrainz',
};

function formatMetaLabelEs(key: string): string {
  const mapped = META_LABEL_ES[key.trim().toLowerCase()];
  if (mapped) return mapped;
  return key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
}

function formatMetaValueEs(
  key: string,
  val: string | number | boolean
): string {
  const lowerKey = key.trim().toLowerCase();
  if (typeof val === 'boolean') {
    return val ? 'Sí' : 'No';
  }
  if (lowerKey === 'source' && typeof val === 'string') {
    return SOURCE_VALUES_ES[val.trim().toLowerCase()] ?? val;
  }
  if (lowerKey === 'mediatype' && typeof val === 'string') {
    if (val === 'movie') return 'Película';
    if (val === 'tv') return 'Serie';
  }
  if (lowerKey === 'runtime' && typeof val === 'number') {
    return `${val} min`;
  }
  return String(val);
}

function isSafeExternalUrl(val: unknown): val is string {
  return (
    typeof val === 'string' && /^https?:\/\/[^\s]+$/i.test(val.trim())
  );
}

function getDetailCoverConfig(provider: ProviderType): {
  wrapperClass: string;
  aspectRatio: CoverAspectRatio;
  fitMode: CoverFitMode;
} {
  if (provider === 'rawg') {
    return {
      wrapperClass: 'w-40 sm:w-48',
      aspectRatio: 'video',
      fitMode: 'contain-blur',
    };
  }
  if (provider === 'musicbrainz' || provider === 'bgg') {
    return {
      wrapperClass: 'w-28 sm:w-32',
      aspectRatio: 'square',
      fitMode: 'auto',
    };
  }
  return {
    wrapperClass: 'w-24 sm:w-28',
    aspectRatio: 'portrait',
    fitMode: 'auto',
  };
}

function formatDate(dateString: string): string {
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return dateString;
    return new Intl.DateTimeFormat('es-ES', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return dateString;
  }
}

interface ItemDetailContentProps {
  item: Item;
  collection: Collection;
  onClose: () => void;
  onDeleted?: (itemId: string) => void;
}

function ItemDetailContent({
  item,
  collection,
  onClose,
  onDeleted,
}: ItemDetailContentProps) {
  // Suscribirse a la versión más actualizada del ítem en el store
  const liveItem =
    useItemsStore((state) => state.items.find((i) => i.id === item.id)) ?? item;

  const updateItem = useItemsStore((state) => state.updateItem);
  const updateItemStatus = useItemsStore((state) => state.updateItemStatus);
  const removeItem = useItemsStore((state) => state.removeItem);

  // Inicialización directa mediante key-based remount (cero useEffect)
  const [rating, setRating] = useState<number | undefined>(liveItem.rating);
  const [notes, setNotes] = useState<string>(liveItem.notes ?? '');
  const [coverUrl, setCoverUrl] = useState<string>(liveItem.coverUrl ?? '');
  const [isCompressingCover, setIsCompressingCover] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const coverFileInputRef = useRef<HTMLInputElement>(null);

  const effectiveProvider = resolveEffectiveProvider(collection);
  const [enrichedState, setEnrichedState] = useState<{
    key: string;
    data: EnrichedMediaDetails;
  } | null>(null);
  const enrichKey = `${liveItem.id}:${effectiveProvider}:${liveItem.externalId ?? liveItem.title}`;
  const isLoadingEnriched = enrichedState?.key !== enrichKey;

  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;
    const input: MediaDetailsInput = {
      title: liveItem.title,
      subtitle: liveItem.subtitle,
      releaseYear: liveItem.releaseYear,
      externalId: liveItem.externalId,
      coverUrl: liveItem.coverUrl,
      fallbackCoverUrl:
        typeof liveItem.meta?.fallbackCoverUrl === 'string'
          ? liveItem.meta.fallbackCoverUrl
          : undefined,
      provider: effectiveProvider,
      collectionName: collection.name,
      collectionIcon: collection.icon,
      meta: liveItem.meta,
    };

    fetchEnrichedMediaDetails(input, { signal: controller.signal })
      .then((data) => {
        if (isActive) {
          setEnrichedState({ key: enrichKey, data });
        }
      })
      .catch(() => {
        if (isActive) {
          setEnrichedState({
            key: enrichKey,
            data: buildFallbackDetails(input, effectiveProvider),
          });
        }
      });

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [
    enrichKey,
    effectiveProvider,
    collection.name,
    collection.icon,
    liveItem.id,
    liveItem.title,
    liveItem.subtitle,
    liveItem.releaseYear,
    liveItem.externalId,
    liveItem.coverUrl,
    liveItem.meta,
  ]);

  const handleCoverFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsCompressingCover(true);
    try {
      const userId = useSyncStore.getState().user?.id ?? null;
      const uploadedCoverUrl = await uploadCoverImage(file, {
        itemId: liveItem.id,
        userId,
      });
      setCoverUrl(uploadedCoverUrl);
      toast.success('Portada optimizada. Pulsa «Guardar cambios» para aplicarla.');
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la imagen seleccionada.'
      );
      e.target.value = '';
    } finally {
      setIsCompressingCover(false);
    }
  };

  const currentStatus =
    resolveItemStatus(collection.statuses, liveItem.statusId) ??
    collection.statuses[0];

  const isCompleted = isItemInCompletedStatus(liveItem, collection.statuses);

  const handleStatusChange = (newStatusId: string) => {
    const { status: targetStatus, isCompleted: targetIsCompleted } =
      resolveStatusTransition(collection.statuses, newStatusId);
    const shouldAwardXp = targetIsCompleted && !liveItem.xpAwarded;
    const now = new Date().toISOString();

    updateItemStatus(
      liveItem.id,
      newStatusId,
      targetIsCompleted,
      now
    );

    if (targetIsCompleted) {
      toast.success(`¡"${liveItem.title}" marcado como completado!`);
    } else {
      toast.info(`Estado actualizado a ${targetStatus?.label ?? newStatusId}`);
    }

    if (shouldAwardXp) {
      const today = now.slice(0, 10);
      const currentCollections = useCollectionsStore.getState().collections;
      const updatedItems = useItemsStore.getState().items;

      const gamificationResult = useGamificationStore.getState().handleUserAction({
        action: 'complete_item',
        description: `Ítem completado: ${liveItem.title}`,
        targetId: liveItem.id,
        today,
        now,
        collections: currentCollections,
        items: updatedItems,
      });
      notifyGamificationResult(gamificationResult);
    }

    triggerPublicItemSyncNow(collection.id);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    const normalizedRating =
      typeof rating === 'number' && Number.isFinite(rating) && rating > 0
        ? normalizeRatingHalfStep(rating)
        : undefined;
    const hasReviewContent =
      (normalizedRating !== undefined && normalizedRating > 0) ||
      notes.trim().length > 0;
    const shouldAwardReviewXp = !liveItem.reviewXpAwarded && hasReviewContent;

    updateItem(
      liveItem.id,
      {
        rating: normalizedRating,
        notes: notes.trim() ? notes.trim() : undefined,
        coverUrl: coverUrl.trim() ? coverUrl.trim() : undefined,
        reviewXpAwarded: shouldAwardReviewXp ? true : liveItem.reviewXpAwarded,
      },
      now
    );
    toast.success('Detalles del ítem guardados con éxito.');

    if (shouldAwardReviewXp) {
      const today = now.slice(0, 10);
      const currentCollections = useCollectionsStore.getState().collections;
      const updatedItems = useItemsStore.getState().items;

      const gamificationResult = useGamificationStore.getState().handleUserAction({
        action: 'rate_and_review',
        description: `Valoración o notas añadidas: ${liveItem.title}`,
        targetId: liveItem.id,
        today,
        now,
        collections: currentCollections,
        items: updatedItems,
      });
      notifyGamificationResult(gamificationResult);
    }

    triggerPublicItemSyncNow(collection.id);
  };

  const handleDelete = () => {
    removeItem(liveItem.id);
    toast.success(`"${liveItem.title}" eliminado de la colección`);
    onDeleted?.(liveItem.id);
    onClose();
  };

  return (
    <>
      <div className="flex flex-col gap-6 py-4">
        {/* Encabezado con carátula adaptativa sin recortes y títulos */}
        <div className="flex items-start gap-4">
          {(() => {
            const coverConfig = getDetailCoverConfig(
              resolveEffectiveProvider(collection)
            );
            return (
              <div
                className={`${coverConfig.wrapperClass} shrink-0 overflow-hidden rounded-xl border border-border/70 shadow-sm bg-muted`}
              >
                <CoverImage
                  src={coverUrl.trim() || liveItem.coverUrl}
                  fallbackSrc={
                    typeof liveItem.meta?.fallbackCoverUrl === 'string'
                      ? liveItem.meta.fallbackCoverUrl
                      : undefined
                  }
                  alt={liveItem.title}
                  aspectRatio={coverConfig.aspectRatio}
                  fitMode={coverConfig.fitMode}
                  className="w-full"
                />
              </div>
            );
          })()}
          <div className="flex flex-col min-w-0 flex-1 gap-1">
            <SheetTitle className="text-xl font-bold leading-tight text-foreground break-words">
              {liveItem.title}
            </SheetTitle>
            {liveItem.subtitle && (
              <SheetDescription className="text-sm font-medium text-muted-foreground break-words">
                {liveItem.subtitle}
              </SheetDescription>
            )}
            {liveItem.releaseYear && (
              <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Calendar className="h-3.5 w-3.5 text-muted-foreground/70" />
                <span>Año: {liveItem.releaseYear}</span>
              </div>
            )}
            {isCompleted && (
              <div
                className="mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold text-white w-fit shadow-xs"
                style={{ backgroundColor: collection.accentColor }}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{currentStatus?.label ?? 'Completado'}</span>
              </div>
            )}
          </div>
        </div>

        {/* Formulario de edición */}
        <form onSubmit={handleSave} className="flex flex-col gap-5">
          {/* Selector de estado */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="item-status">Estado en la colección</Label>
            <Select
              value={currentStatus?.id ?? collection.statuses[0]?.id}
              onValueChange={handleStatusChange}
            >
              <SelectTrigger id="item-status">
                <SelectValue placeholder="Selecciona un estado" />
              </SelectTrigger>
              <SelectContent>
                {collection.statuses.map((status) => (
                  <SelectItem key={status.id} value={status.id}>
                    <div className="flex items-center gap-2">
                      {isStatusCompleted(status, collection.statuses) ? (
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 text-emerald-500"
                          aria-hidden="true"
                        />
                      ) : (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: collection.accentColor }}
                        />
                      )}
                      <span>{status.label}</span>
                      {status.isCompleted && (
                        <span className="text-[11px] text-muted-foreground">
                          (Completado)
                        </span>
                      )}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Valoración por estrellas */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <Label>Valoración personal</Label>
              <span className="text-xs text-muted-foreground tabular-nums">
                {rating
                  ? `${Number.isInteger(rating) ? rating : rating.toFixed(1).replace('.', ',')} / 5`
                  : 'Sin calificar'}
              </span>
            </div>
            <StarRating value={rating} onChange={setRating} size="lg" />
          </div>

          {/* Notas y reseña personal */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="item-notes">Notas o reseña personal</Label>
            <Textarea
              id="item-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Escribe tus impresiones, notas o reseña personal sobre este ítem..."
              rows={4}
              className="resize-y"
            />
          </div>

          {/* Carátula personalizada comprimida */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="detail-item-cover">Portada personalizada</Label>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={isCompressingCover}
                onClick={() => coverFileInputRef.current?.click()}
                className="gap-1.5"
              >
                {isCompressingCover ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Upload className="h-3 w-3" />
                )}
                <span>Subir imagen</span>
              </Button>
              <input
                ref={coverFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleCoverFileChange(e)}
                aria-label="Subir nueva portada del ítem"
                className="hidden"
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              JPG, PNG o WebP · Máx. 3 MB
            </p>
          </div>

          {/* Botón guardar cambios */}
          <Button type="submit" className="w-full gap-2">
            <Save className="h-4 w-4" />
            Guardar cambios
          </Button>
        </form>

        {/* Información adicional enriquecida y traducida al español */}
        {(() => {
          const fallbackInput: MediaDetailsInput = {
            title: liveItem.title,
            subtitle: liveItem.subtitle,
            releaseYear: liveItem.releaseYear,
            externalId: liveItem.externalId,
            coverUrl: liveItem.coverUrl,
            provider: effectiveProvider,
            collectionName: collection.name,
            collectionIcon: collection.icon,
            meta: liveItem.meta,
          };
          const details =
            enrichedState?.key === enrichKey
              ? enrichedState.data
              : buildFallbackDetails(fallbackInput, effectiveProvider);

          const externalScoreSource =
            details.ratingSource ??
            (effectiveProvider === 'tmdb'
              ? 'TMDB'
              : effectiveProvider === 'rawg'
                ? 'RAWG'
                : undefined);

          const visibleMetaEntries = Object.entries(liveItem.meta ?? {}).filter(
            ([key, val]) => {
              if (val === undefined || val === null || val === '') return false;
              const lower = key.trim().toLowerCase();
              if (HIDDEN_META_KEYS.has(lower)) return false;
              if (ENRICHED_SUPERSEDED_META_KEYS.has(lower)) return false;
              if (
                (lower === 'developer' || lower === 'developers') &&
                details.creatorOrStudio
              ) {
                return false;
              }
              if (
                (lower === 'authors' || lower === 'author' || lower === 'artist' || lower === 'creator') &&
                details.creatorOrStudio
              ) {
                return false;
              }
              return true;
            }
          );

          const hasEnrichedContent = Boolean(
            isLoadingEnriched ||
              details.synopsis ||
              details.tagline ||
              details.directorOrCreator ||
              details.cast.length > 0 ||
              details.creatorOrStudio ||
              details.genres.length > 0 ||
              details.platforms.length > 0 ||
              details.watchProviders.length > 0 ||
              details.averageRating ||
              details.metacriticScore ||
              visibleMetaEntries.length > 0
          );

          if (!hasEnrichedContent) return null;

          return (
            <section
              aria-label="Información adicional"
              className="flex flex-col gap-3 rounded-xl border border-border/70 bg-muted/30 p-3.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-muted-foreground uppercase tracking-wider text-[11px]">
                  Información adicional
                </span>
                {isLoadingEnriched && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    <span>Cargando ficha...</span>
                  </span>
                )}
              </div>

              {/* Valoración externa con fuente */}
              {(details.averageRating || details.metacriticScore) && (
                <div className="flex flex-wrap items-center gap-2">
                  {typeof details.averageRating === 'number' &&
                    details.averageRating > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        <Star
                          className="h-3 w-3 fill-amber-500 text-amber-500"
                          aria-hidden="true"
                        />
                        <span>
                          Valoración:{' '}
                          {externalScoreSource ? `${externalScoreSource} ` : ''}
                          {details.averageRating} / {details.ratingScale ?? 10}
                        </span>
                      </span>
                    )}
                  {typeof details.metacriticScore === 'number' && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      <Award className="h-3 w-3" aria-hidden="true" />
                      <span>Metacritic {details.metacriticScore}</span>
                    </span>
                  )}
                </div>
              )}

              {details.tagline && (
                <p className="italic text-muted-foreground">
                  &ldquo;{details.tagline}&rdquo;
                </p>
              )}

              {details.synopsis && (
                <div className="space-y-1">
                  <span className="font-medium text-muted-foreground">
                    Sinopsis
                  </span>
                  <p className="text-foreground/90 leading-relaxed whitespace-pre-line">
                    {details.synopsis}
                  </p>
                </div>
              )}

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {details.directorOrCreator && (
                  <div className="flex flex-col">
                    <dt className="text-muted-foreground font-medium">
                      Dirección
                    </dt>
                    <dd className="font-medium text-foreground break-words">
                      {details.directorOrCreator}
                    </dd>
                  </div>
                )}

                {details.creatorOrStudio && (
                  <div className="flex flex-col">
                    <dt className="text-muted-foreground font-medium">
                      {effectiveProvider === 'rawg'
                        ? 'Estudio'
                        : effectiveProvider === 'openLibrary'
                          ? 'Autor'
                          : effectiveProvider === 'musicbrainz'
                            ? 'Artista'
                            : 'Creador'}
                    </dt>
                    <dd className="font-medium text-foreground break-words">
                      {details.creatorOrStudio}
                    </dd>
                  </div>
                )}

                {details.genres.length > 0 && (
                  <div className="flex flex-col">
                    <dt className="text-muted-foreground font-medium">
                      Géneros
                    </dt>
                    <dd className="font-medium text-foreground break-words">
                      {details.genres.join(', ')}
                    </dd>
                  </div>
                )}

                {details.platforms.length > 0 && (
                  <div className="flex flex-col">
                    <dt className="text-muted-foreground font-medium">
                      Plataformas
                    </dt>
                    <dd className="font-medium text-foreground break-words">
                      {details.platforms.join(', ')}
                    </dd>
                  </div>
                )}

                {details.cast.length > 0 && (
                  <div className="flex flex-col sm:col-span-2">
                    <dt className="text-muted-foreground font-medium">
                      Reparto principal
                    </dt>
                    <dd className="font-medium text-foreground break-words">
                      {details.cast.join(', ')}
                    </dd>
                  </div>
                )}

                {visibleMetaEntries.map(([key, val]) => {
                  const lowerKey = key.trim().toLowerCase();
                  const isLink =
                    (lowerKey === 'letterboxduri' ||
                      lowerKey === 'letterboxdurl') &&
                    isSafeExternalUrl(val);

                  const safeExternalLink = isLink
                    ? sanitizeExternalLinkUrl(val)
                    : undefined;

                  return (
                    <div key={key} className="flex flex-col">
                      <dt className="text-muted-foreground font-medium">
                        {formatMetaLabelEs(key)}
                      </dt>
                      <dd className="font-medium text-foreground break-words">
                        {safeExternalLink ? (
                          <a
                            href={safeExternalLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <span>Ver en Letterboxd</span>
                            <ExternalLink
                              className="h-3 w-3 shrink-0"
                              aria-hidden="true"
                            />
                          </a>
                        ) : (
                          formatMetaValueEs(key, val)
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>

              {details.watchProviders.length > 0 && (
                <div className="space-y-1.5 border-t border-border/50 pt-2">
                  <span className="text-muted-foreground font-medium block">
                    Dónde ver
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {details.watchProviders.map((wp) => {
                      const safeLogo = sanitizeSafeUrl(wp.logoUrl, {
                        allowDataImage: true,
                      });
                      return (
                        <span
                          key={wp.providerId}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-background/80 px-2 py-1 text-[11px] font-medium text-foreground"
                        >
                          {safeLogo && (
                            <img
                              src={safeLogo}
                              alt={wp.providerName}
                              className="h-4 w-4 rounded-sm object-cover"
                            />
                          )}
                          <span>{wp.providerName}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          );
        })()}

        {/* Fechas de registro y actualización */}
        <div className="flex flex-col gap-1 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Calendar className="h-3 w-3" /> Añadido:
            </span>
            <span>{formatDate(liveItem.createdAt)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" /> Última actualización:
            </span>
            <span>{formatDate(liveItem.updatedAt)}</span>
          </div>
        </div>

        {/* Botón destructivo de eliminación */}
        <div className="border-t border-border/60 pt-3">
          <Button
            type="button"
            variant="ghost"
            className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive gap-2 text-xs"
            onClick={() => setIsDeleteConfirmOpen(true)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Eliminar ítem de la colección
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={isDeleteConfirmOpen}
        onOpenChange={setIsDeleteConfirmOpen}
        title={`¿Eliminar "${liveItem.title}"?`}
        description="Esta acción no se puede deshacer. El ítem y su valoración se eliminarán permanentemente de la colección."
        confirmLabel="Eliminar ítem"
        destructive
        onConfirm={handleDelete}
      />
    </>
  );
}

export function ItemDetailSheet({
  item,
  collection,
  open,
  onOpenChange,
  onDeleted,
}: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-md md:max-w-lg overflow-y-auto"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Detalle del ítem</SheetTitle>
          <SheetDescription>
            Consulta y edita los detalles, valoración y notas de este ítem.
          </SheetDescription>
        </SheetHeader>
        {item && (
          <ItemDetailContent
            key={item.id}
            item={item}
            collection={collection}
            onClose={() => onOpenChange(false)}
            onDeleted={onDeleted}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
