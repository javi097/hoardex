import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  FileArchive,
  Film,
  ImagePlus,
  Loader2,
  Star,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CoverImage } from '@/components/custom/CoverImage';
import type { Collection } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import { notifyGamificationResult } from '@/features/gamification/core/notifications';
import { triggerPublicItemSyncNow } from '@/features/sync/hooks/useSyncEngine';
import { fetchMoviePoster } from '@/providers/tmdb';
import {
  buildItemsFromLetterboxdEntries,
  importLetterboxdFile,
  type LetterboxdImportPreview,
  type LetterboxdParsedEntry,
} from '@/utils/letterboxdImporter';
import { cn } from '@/lib/utils';

export interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  collection: Collection;
  existingItems: Item[];
}

const POSTER_CONCURRENCY = 4;

export function LetterboxdImportDialog({
  open,
  onOpenChange,
  collection,
  existingItems,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const enrichCancelledRef = useRef(false);
  const enrichAbortRef = useRef<AbortController | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<LetterboxdImportPreview | null>(null);

  const [isEnrichingPosters, setIsEnrichingPosters] = useState(false);
  const [posterProgress, setPosterProgress] = useState<{
    done: number;
    total: number;
  }>({ done: 0, total: 0 });

  const addItems = useItemsStore((state) => state.addItems);

  useEffect(() => {
    return () => {
      enrichCancelledRef.current = true;
      enrichAbortRef.current?.abort();
    };
  }, []);

  const resetState = () => {
    enrichCancelledRef.current = true;
    enrichAbortRef.current?.abort();
    enrichAbortRef.current = null;
    setPreview(null);
    setError(null);
    setIsParsing(false);
    setIsEnrichingPosters(false);
    setPosterProgress({ done: 0, total: 0 });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      resetState();
    }
    onOpenChange(nextOpen);
  };

  const enrichPostersForPreview = async (targetPreview: LetterboxdImportPreview) => {
    const candidates = targetPreview.entries
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => !entry.coverUrl);

    if (candidates.length === 0) return;

    enrichAbortRef.current?.abort();
    const controller = new AbortController();
    enrichAbortRef.current = controller;
    enrichCancelledRef.current = false;

    setIsEnrichingPosters(true);
    setPosterProgress({ done: 0, total: candidates.length });

    let cursor = 0;

    const worker = async () => {
      while (cursor < candidates.length && !enrichCancelledRef.current) {
        const current = candidates[cursor];
        cursor += 1;
        if (!current) break;

        try {
          const coverUrl = await fetchMoviePoster(
            current.entry.title,
            current.entry.releaseYear,
            controller.signal
          );

          if (coverUrl && !enrichCancelledRef.current) {
            setPreview((prev) => {
              if (!prev) return prev;
              const nextEntries = [...prev.entries];
              const target = nextEntries[current.index];
              if (target) {
                nextEntries[current.index] = {
                  ...target,
                  coverUrl,
                };
              }
              return { ...prev, entries: nextEntries };
            });
          }
        } catch {
          // Ignorar errores individuales o abortos
        } finally {
          if (!enrichCancelledRef.current) {
            setPosterProgress((prev) => ({
              ...prev,
              done: Math.min(prev.total, prev.done + 1),
            }));
          }
        }
      }
    };

    const workers = Array.from(
      { length: Math.min(POSTER_CONCURRENCY, candidates.length) },
      () => worker()
    );

    await Promise.all(workers);
    if (!enrichCancelledRef.current) {
      setIsEnrichingPosters(false);
    }
  };

  const processFile = async (file: File) => {
    setIsParsing(true);
    setError(null);
    try {
      const result = await importLetterboxdFile(file, existingItems);
      setPreview(result);
      setIsParsing(false);
      if (result.entries.length > 0) {
        void enrichPostersForPreview(result);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer el archivo de Letterboxd.'
      );
      setPreview(null);
      setIsParsing(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleConfirmImport = () => {
    if (!preview || preview.entries.length === 0) return;

    enrichCancelledRef.current = true;
    enrichAbortRef.current?.abort();
    const now = new Date().toISOString();
    const today = now.slice(0, 10);

    const newItems = buildItemsFromLetterboxdEntries(
      preview.entries,
      collection,
      now
    );

    addItems(newItems);

    const currentCollections = useCollectionsStore.getState().collections;
    const updatedItems = useItemsStore.getState().items;
    const gamificationResult = useGamificationStore
      .getState()
      .handleUserAction({
        action: 'add_item',
        description: `Importación de Letterboxd: ${newItems.length} títulos en ${collection.name}`,
        targetId: collection.id,
        today,
        now,
        collections: currentCollections,
        items: updatedItems,
      });

    toast.success(
      `${newItems.length} ${newItems.length === 1 ? 'película importada' : 'películas importadas'} desde Letterboxd.`
    );
    notifyGamificationResult(gamificationResult);
    triggerPublicItemSyncNow(collection.id);
    handleClose(false);
  };

  const completedCount =
    preview?.entries.filter((e) => e.targetStatus === 'completed').length ?? 0;
  const pendingCount =
    preview?.entries.filter((e) => e.targetStatus === 'pending').length ?? 0;
  const missingPostersCount =
    preview?.entries.filter((e) => !e.coverUrl).length ?? 0;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-h-[88dvh] w-[calc(100%-2rem)] max-w-2xl rounded-2xl p-0 flex flex-col overflow-hidden">
        <DialogHeader className="shrink-0 flex flex-row items-center gap-3 border-b border-border/60 px-5 py-4 pr-12 text-left">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <Film className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <DialogTitle className="text-base sm:text-lg font-bold">
              Importar desde Letterboxd
            </DialogTitle>
            <DialogDescription className="text-xs truncate">
              Sube tu archivo .zip completo o un .csv (watched, watchlist, ratings, diary).
            </DialogDescription>
          </div>
        </DialogHeader>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.zip"
          onChange={handleFileChange}
          aria-label="Seleccionar archivo CSV o ZIP de Letterboxd"
          className="hidden"
        />

        {!preview ? (
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={cn(
                'flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer',
                isDragging
                  ? 'border-primary bg-primary/5'
                  : 'border-zinc-300 dark:border-border hover:border-primary/60 hover:bg-muted/30'
              )}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                {isParsing ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                  <FileArchive className="h-6 w-6" />
                )}
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {isParsing
                    ? 'Procesando exportación de Letterboxd...'
                    : 'Pulsa para elegir o arrastra tu .zip o .csv'}
                </p>
                <p className="text-xs text-muted-foreground max-w-md">
                  En Letterboxd ve a <strong>Settings → Data → Export Your Data</strong>.
                  Se importarán títulos, años, puntuaciones y reseñas evitando duplicados.
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" className="gap-1.5 mt-1">
                <Upload className="h-3.5 w-3.5" />
                <span>Seleccionar archivo</span>
              </Button>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs sm:text-sm text-destructive"
              >
                {error}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Resumen de vista previa */}
            <div className="shrink-0 bg-muted/30 border-b border-border/50 px-5 py-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="default" className="text-xs">
                    {preview.entries.length} nuevas
                  </Badge>
                  <Badge
                    variant="secondary"
                    className="gap-1 text-xs bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    {completedCount} Vista
                  </Badge>
                  <Badge
                    variant="secondary"
                    className="gap-1 text-xs bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25"
                  >
                    <Clock className="h-3 w-3" />
                    {pendingCount} Pendiente
                  </Badge>
                  {preview.skippedDuplicatesCount > 0 && (
                    <Badge variant="outline" className="text-xs text-muted-foreground">
                      {preview.skippedDuplicatesCount} duplicadas omitidas
                    </Badge>
                  )}
                </div>

                {missingPostersCount > 0 && !isEnrichingPosters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => void enrichPostersForPreview(preview)}
                    className="gap-1.5"
                  >
                    <ImagePlus className="h-3 w-3" />
                    <span>Reintentar portadas ({missingPostersCount})</span>
                  </Button>
                )}
                {isEnrichingPosters && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>
                      Obteniendo portadas: {posterProgress.done} / {posterProgress.total}...
                    </span>
                  </span>
                )}
              </div>

              {preview.detectedFiles.length > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  Archivos detectados: {preview.detectedFiles.join(', ')}
                </p>
              )}
            </div>

            {/* Lista scrollable de vista previa */}
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-3 space-y-2">
              {preview.entries.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Todas las películas de este archivo ya están en tu colección.
                </p>
              ) : (
                preview.entries.map((entry: LetterboxdParsedEntry, idx) => (
                  <div
                    key={`${entry.title}-${entry.releaseYear ?? 'na'}-${idx}`}
                    className="flex items-start gap-3 rounded-xl border border-zinc-200/80 dark:border-border/60 bg-white dark:bg-card p-2.5"
                  >
                    <div className="h-14 w-10 shrink-0 overflow-hidden rounded-md">
                      <CoverImage
                        src={entry.coverUrl}
                        alt={entry.title}
                        aspectRatio="portrait"
                        className="h-full w-full"
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-semibold text-foreground truncate">
                            {entry.title}
                          </p>
                          {entry.releaseYear && (
                            <p className="text-[11px] text-muted-foreground">
                              {entry.releaseYear}
                            </p>
                          )}
                        </div>

                        <span
                          className={cn(
                            'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold',
                            entry.targetStatus === 'completed'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          )}
                        >
                          {entry.targetStatus === 'completed' ? 'Vista' : 'Pendiente'}
                        </span>
                      </div>

                      {typeof entry.rating === 'number' && (
                        <div className="flex items-center gap-0.5 text-amber-500 text-xs">
                          <Star className="h-3 w-3 fill-amber-400" />
                          <span className="font-semibold">{entry.rating}/5</span>
                        </div>
                      )}

                      {entry.notes && (
                        <p className="text-[11px] text-muted-foreground line-clamp-2 italic">
                          &ldquo;{entry.notes}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="shrink-0 border-t border-border/60 bg-background px-5 py-3 flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={resetState}
              >
                Cambiar archivo
              </Button>

              <Button
                type="button"
                size="sm"
                disabled={preview.entries.length === 0}
                onClick={handleConfirmImport}
                className="gap-1.5"
              >
                {isEnrichingPosters ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      Obteniendo portadas: {posterProgress.done} / {posterProgress.total}...
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      Importar {preview.entries.length}{' '}
                      {preview.entries.length === 1 ? 'título' : 'títulos'}
                    </span>
                  </>
                )}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
