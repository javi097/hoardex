import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  BookOpen,
  CheckCircle2,
  FileSpreadsheet,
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
import type { Collection } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';
import type { SearchResult } from '@/interfaces/provider.interface';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import { notifyGamificationResult } from '@/features/gamification/core/notifications';
import { triggerPublicItemSyncNow } from '@/features/sync/hooks/useSyncEngine';
import { fetchBookMetadata } from '@/services/booksProvider';
import {
  buildItemsFromGoodreadsEntries,
  getGoodreadsStatusBadgeLabel,
  importGoodreadsFile,
  type GoodreadsEntry,
} from '@/utils/goodreadsCsvParser';
import { cn } from '@/lib/utils';

export interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  collection: Collection;
  existingItems: Pick<Item, 'title' | 'subtitle' | 'meta'>[];
}

type ImportPhase = 'idle' | 'preview' | 'importing' | 'done';

interface PreviewState {
  entries: GoodreadsEntry[];
  skippedDuplicatesCount: number;
  totalParsedCount: number;
}

interface DoneSummary {
  importedCount: number;
  coversFoundCount: number;
  skippedDuplicatesCount: number;
}

const ENRICH_CONCURRENCY = 4;

function getStatusBadgeClass(shelf: GoodreadsEntry['shelf']): string {
  switch (shelf) {
    case 'read':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25';
    case 'currently-reading':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/25';
    default:
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25';
  }
}

export function GoodreadsImportDialog({
  open,
  onOpenChange,
  collection,
  existingItems,
}: Props) {
  const addItems = useItemsStore((state) => state.addItems);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importAbortRef = useRef<AbortController | null>(null);

  const [phase, setPhase] = useState<ImportPhase>('idle');
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [importProgress, setImportProgress] = useState({ done: 0, total: 0 });
  const [doneSummary, setDoneSummary] = useState<DoneSummary | null>(null);

  const resetState = () => {
    importAbortRef.current?.abort();
    importAbortRef.current = null;
    setPhase('idle');
    setIsDragging(false);
    setIsParsing(false);
    setError(null);
    setPreview(null);
    setSelectedKeys(new Set());
    setImportProgress({ done: 0, total: 0 });
    setDoneSummary(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    return () => {
      importAbortRef.current?.abort();
    };
  }, []);

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      resetState();
    }
    onOpenChange(nextOpen);
  };

  const processFile = async (file: File) => {
    setIsParsing(true);
    setError(null);
    try {
      const result = await importGoodreadsFile(file, existingItems);
      setPreview({
        entries: result.entries,
        skippedDuplicatesCount: result.skippedDuplicatesCount,
        totalParsedCount: result.totalParsedCount,
      });
      setSelectedKeys(new Set(result.entries.map((entry) => entry.key)));
      setPhase('preview');
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer el archivo CSV de Goodreads.'
      );
      setPreview(null);
      setPhase('idle');
    } finally {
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

  const toggleEntry = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    if (!preview) return;
    setSelectedKeys(new Set(preview.entries.map((entry) => entry.key)));
  };

  const handleSelectNone = () => {
    setSelectedKeys(new Set());
  };

  const handleConfirmImport = async () => {
    if (!preview) return;
    const chosenEntries = preview.entries.filter((entry) =>
      selectedKeys.has(entry.key)
    );
    if (chosenEntries.length === 0) return;

    importAbortRef.current?.abort();
    const controller = new AbortController();
    importAbortRef.current = controller;

    setPhase('importing');
    setImportProgress({ done: 0, total: chosenEntries.length });

    const enrichmentByKey: Record<string, SearchResult | null> = {};
    let cursor = 0;

    const worker = async () => {
      while (cursor < chosenEntries.length && !controller.signal.aborted) {
        const entry = chosenEntries[cursor];
        cursor += 1;
        if (!entry) break;

        try {
          const result = await fetchBookMetadata({
            title: entry.title,
            author: entry.author || undefined,
            isbn: entry.isbn13 ?? entry.isbn,
            releaseYear: entry.releaseYear,
            signal: controller.signal,
          });
          if (!controller.signal.aborted) {
            enrichmentByKey[entry.key] = result;
          }
        } catch {
          // Si falla un libro individual, seguimos con los datos básicos del CSV
        } finally {
          if (!controller.signal.aborted) {
            setImportProgress((prev) => ({
              ...prev,
              done: Math.min(prev.total, prev.done + 1),
            }));
          }
        }
      }
    };

    const workers = Array.from(
      { length: Math.min(ENRICH_CONCURRENCY, chosenEntries.length) },
      () => worker()
    );
    await Promise.all(workers);

    if (controller.signal.aborted) {
      return;
    }

    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    const newItems = buildItemsFromGoodreadsEntries(chosenEntries, {
      collection,
      now,
      importBatchId: now,
      enrichmentByKey,
    });

    addItems(newItems);

    const currentCollections = useCollectionsStore.getState().collections;
    const updatedItems = useItemsStore.getState().items;
    const gamificationResult = useGamificationStore
      .getState()
      .handleUserAction({
        action: 'add_item',
        description: `Importación de Goodreads: ${newItems.length} libros en ${collection.name}`,
        targetId: collection.id,
        today,
        now,
        collections: currentCollections,
        items: updatedItems,
      });

    const coversFoundCount = newItems.filter((item) =>
      Boolean(item.coverUrl)
    ).length;

    toast.success(
      `${newItems.length} ${newItems.length === 1 ? 'libro importado' : 'libros importados'} desde Goodreads.`
    );
    notifyGamificationResult(gamificationResult);
    triggerPublicItemSyncNow(collection.id);

    setDoneSummary({
      importedCount: newItems.length,
      coversFoundCount,
      skippedDuplicatesCount: preview.skippedDuplicatesCount,
    });
    setPhase('done');
  };

  const progressPercent =
    importProgress.total > 0
      ? Math.round((importProgress.done / importProgress.total) * 100)
      : 0;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-h-[88dvh] w-[calc(100%-2rem)] max-w-2xl rounded-2xl p-0 flex flex-col overflow-hidden">
        <DialogHeader className="shrink-0 flex flex-row items-center gap-3 border-b border-border/60 px-5 py-4 pr-12 text-left">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <BookOpen className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <DialogTitle className="text-base sm:text-lg font-bold">
              Importar desde Goodreads
            </DialogTitle>
            <DialogDescription className="text-xs truncate">
              Sube tu archivo goodreads_library_export.csv para importar tus libros, estados y reseñas.
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {phase === 'idle' && (
            <>
              <div className="rounded-xl border border-border/60 bg-muted/30 p-3.5 text-xs space-y-1.5">
                <p className="font-semibold text-foreground">
                  ¿Cómo exportar tus datos de Goodreads?
                </p>
                <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                  <li>
                    Inicia sesión en Goodreads y abre <strong>Mis libros</strong> (<em>My Books</em>).
                  </li>
                  <li>
                    En el menú lateral izquierdo, pulsa <strong>Importar y exportar</strong> (<em>Import and export</em>).
                  </li>
                  <li>
                    Haz clic en <strong>Exportar biblioteca</strong> (<em>Export Library</em>) y espera unos segundos al archivo.
                  </li>
                  <li>
                    Descarga <code className="text-foreground">goodreads_library_export.csv</code> y súbelo aquí abajo.
                  </li>
                </ol>
              </div>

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
                aria-label="Seleccionar o arrastrar archivo CSV de Goodreads"
                className={cn(
                  'flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer',
                  isDragging
                    ? 'border-primary bg-primary/5'
                    : 'border-border/80 bg-muted/20 hover:border-primary/60 hover:bg-muted/35'
                )}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="sr-only"
                  aria-hidden="true"
                />

                {isParsing ? (
                  <>
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                    <p className="text-sm font-medium text-foreground">
                      Leyendo tu biblioteca de Goodreads...
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                      <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-foreground">
                        Arrastra aquí tu archivo .csv o pulsa para buscarlo
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Importamos títulos, autores, ISBN, estantes, valoraciones y reseñas.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Elegir archivo CSV</span>
                    </Button>
                  </>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
                >
                  {error}
                </div>
              )}
            </>
          )}

          {phase === 'preview' && preview && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="secondary" className="gap-1">
                    {preview.totalParsedCount} detectados
                  </Badge>
                  <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                    {preview.entries.length} nuevos
                  </Badge>
                  {preview.skippedDuplicatesCount > 0 && (
                    <Badge variant="outline" className="text-muted-foreground">
                      {preview.skippedDuplicatesCount} ya en colección
                    </Badge>
                  )}
                  <Badge variant="outline" className="font-semibold">
                    {selectedKeys.size} seleccionados
                  </Badge>
                </div>

                {preview.entries.length > 0 && (
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={handleSelectAll}
                      className="font-medium text-primary hover:underline cursor-pointer"
                    >
                      Seleccionar todos
                    </button>
                    <span className="text-muted-foreground">·</span>
                    <button
                      type="button"
                      onClick={handleSelectNone}
                      className="font-medium text-muted-foreground hover:text-foreground hover:underline cursor-pointer"
                    >
                      Deseleccionar todos
                    </button>
                  </div>
                )}
              </div>

              {preview.entries.length === 0 ? (
                <div className="rounded-xl border border-border/70 bg-muted/25 p-6 text-center text-sm text-muted-foreground">
                  Todos los libros de este CSV ya estaban en tu colección.
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto rounded-xl border border-border/70 divide-y divide-border/50">
                  {preview.entries.map((entry) => {
                    const isChecked = selectedKeys.has(entry.key);
                    return (
                      <label
                        key={entry.key}
                        className="flex items-start gap-3 px-3 py-2.5 text-xs hover:bg-muted/30 transition-colors cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleEntry(entry.key)}
                          aria-label={`Seleccionar ${entry.title}`}
                          className="mt-0.5 h-4 w-4 rounded border-border accent-primary cursor-pointer"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground truncate">
                              {entry.title}
                              {entry.releaseYear
                                ? ` (${entry.releaseYear})`
                                : ''}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn(
                                'shrink-0 text-[10px] py-0 px-1.5',
                                getStatusBadgeClass(entry.shelf)
                              )}
                            >
                              {getGoodreadsStatusBadgeLabel(entry.shelf)}
                            </Badge>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                            {entry.author && (
                              <span className="truncate max-w-[200px]">
                                {entry.author}
                              </span>
                            )}
                            {entry.rating != null && entry.rating > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-amber-500 font-medium">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                {entry.rating}
                              </span>
                            )}
                            {entry.review && (
                              <span className="text-primary/80">
                                · Con reseña
                              </span>
                            )}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {phase === 'importing' && (
            <div className="flex flex-col items-center justify-center gap-4 py-8 text-center">
              <Loader2 className="h-9 w-9 animate-spin text-primary" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Buscando portadas y fichas de tus libros...
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {importProgress.done} de {importProgress.total} procesados ({progressPercent}%)
                </p>
              </div>
              <div className="w-full max-w-sm h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-300 rounded-full"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {phase === 'done' && doneSummary && (
            <div className="flex flex-col items-center justify-center gap-3 py-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-bold text-foreground">
                  ¡Importación completada!
                </p>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Se han añadido{' '}
                  <strong className="text-foreground">
                    {doneSummary.importedCount}
                  </strong>{' '}
                  {doneSummary.importedCount === 1 ? 'libro' : 'libros'} a{' '}
                  <strong className="text-foreground">{collection.name}</strong>
                  {doneSummary.coversFoundCount > 0
                    ? ` (${doneSummary.coversFoundCount} con portada automática)`
                    : ''}
                  .
                </p>
                {doneSummary.skippedDuplicatesCount > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {doneSummary.skippedDuplicatesCount} duplicados omitidos automáticamente.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {phase !== 'idle' && (
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/20 px-5 py-3">
            {phase === 'preview' && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={resetState}
                >
                  Elegir otro archivo
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={selectedKeys.size === 0}
                  onClick={() => void handleConfirmImport()}
                  className="gap-1.5"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    Importar {selectedKeys.size}{' '}
                    {selectedKeys.size === 1 ? 'libro' : 'libros'}
                  </span>
                </Button>
              </>
            )}

            {phase === 'importing' && (
              <>
                <span className="text-xs text-muted-foreground">
                  Puedes cancelar si prefieres volver a la selección.
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    importAbortRef.current?.abort();
                    setPhase('preview');
                  }}
                >
                  Cancelar
                </Button>
              </>
            )}

            {phase === 'done' && (
              <div className="ml-auto">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleClose(false)}
                >
                  Ver colección
                </Button>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
