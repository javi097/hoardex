import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router';
import {
  ArrowLeft,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
  PackagePlus,
  Pencil,
  Search,
  SearchX,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/custom/Header';
import { BackToCollectionsLink } from '@/components/custom/BackToCollectionsLink';
import { EmptyState } from '@/components/custom/EmptyState';
import { ConfirmDialog } from '@/components/custom/ConfirmDialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { CollectionIcon } from '@/lib/icons';
import { ItemCard } from '@/features/items/components/ItemCard';
import { AddItemSheet } from '@/features/items/components/AddItemSheet';
import { ItemDetailSheet } from '@/features/items/components/ItemDetailSheet';
import { EditCollectionSheet } from '@/features/collections/components/EditCollectionSheet';
import { LetterboxdImportDialog } from '@/features/collections/components/LetterboxdImportDialog';
import { GoodreadsImportDialog } from '@/features/collections/components/GoodreadsImportDialog';
import {
  ITEM_SORT_OPTIONS,
  filterAndSortItems,
} from '@/features/items/core/sorting';
import {
  isBooksCollection,
  isMoviesOrSeriesCollection,
  resolveEffectiveProvider,
} from '@/features/collections/core/templates';
import { isItemInCompletedStatus } from '@/features/collections/core/collectionStatuses';
import { fetchCoverForProvider } from '@/providers';
import { cn } from '@/lib/utils';

const COVER_BATCH_CONCURRENCY = 4;

export function CollectionPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [isAddSheetOpen, setIsAddSheetOpen] = useState(false);
  const [isEditSheetOpen, setIsEditSheetOpen] = useState(false);
  const [isLetterboxdOpen, setIsLetterboxdOpen] = useState(false);
  const [isGoodreadsOpen, setIsGoodreadsOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [isCompletingCovers, setIsCompletingCovers] = useState(false);
  const [coverProgress, setCoverProgress] = useState<{
    done: number;
    total: number;
  }>({ done: 0, total: 0 });
  const coverAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      coverAbortRef.current?.abort();
    };
  }, []);

  // Estados de filtros y ordenación
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatusId, setSelectedStatusId] = useState<string>('all');
  const [selectedSortId, setSelectedSortId] = useState<string>('createdAt-desc');

  const collections = useCollectionsStore((state) => state.collections);
  const collection = collections.find((c) => c.id === id);
  const removeCollection = useCollectionsStore(
    (state) => state.removeCollection
  );

  const allItems = useItemsStore((state) => state.items);
  const items = useMemo(
    () => allItems.filter((item) => item.collectionId === id),
    [allItems, id]
  );

  // Obtener ítem seleccionado actualizado en tiempo real desde el store
  const selectedItem = useMemo(
    () => allItems.find((i) => i.id === selectedItemId) ?? null,
    [allItems, selectedItemId]
  );

  const currentSort = useMemo(
    () =>
      ITEM_SORT_OPTIONS.find((s) => s.id === selectedSortId) ??
      ITEM_SORT_OPTIONS[0],
    [selectedSortId]
  );

  const filteredAndSortedItems = useMemo(() => {
    return filterAndSortItems(
      items,
      {
        query: searchQuery,
        statusId: selectedStatusId,
      },
      currentSort
    );
  }, [items, searchQuery, selectedStatusId, currentSort]);

  if (!collection) {
    return (
      <div className="min-h-screen flex flex-col bg-background text-foreground">
        <Header />
        <main className="container mx-auto max-w-4xl flex-1 px-4 py-16 flex items-center justify-center">
          <EmptyState
            title="Colección no encontrada"
            description="La colección que intentas ver no existe o fue eliminada."
            action={
              <Link
                to="/"
                className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Volver al inicio</span>
              </Link>
            }
          />
        </main>
      </div>
    );
  }

  const isMoviesCollection = isMoviesOrSeriesCollection(collection);
  const isBooksCol = isBooksCollection(collection);
  const effectiveProvider = resolveEffectiveProvider(collection);
  const itemsWithoutCover = items.filter((item) => {
    if (!item.coverUrl?.trim()) return true;
    return (
      effectiveProvider === 'rawg' &&
      !item.meta?.steamAppId &&
      !item.coverUrl.includes('library_600x900')
    );
  });
  const updateItem = useItemsStore.getState().updateItem;

  const handleCompleteMissingCovers = async () => {
    if (
      isCompletingCovers ||
      effectiveProvider === 'manual' ||
      itemsWithoutCover.length === 0
    ) {
      return;
    }

    const targets = [...itemsWithoutCover];
    coverAbortRef.current?.abort();
    const controller = new AbortController();
    coverAbortRef.current = controller;

    setIsCompletingCovers(true);
    setCoverProgress({ done: 0, total: targets.length });

    let cursor = 0;
    let addedCount = 0;

    const worker = async () => {
      while (cursor < targets.length && !controller.signal.aborted) {
        const target = targets[cursor];
        cursor += 1;
        if (!target) break;

        try {
          const coverUrl = await fetchCoverForProvider(
            effectiveProvider,
            target.title,
            target.releaseYear,
            controller.signal
          );
          if (
            coverUrl &&
            coverUrl !== target.coverUrl &&
            !controller.signal.aborted
          ) {
            const steamMatch = /\/steam\/apps\/(\d+)\//i.exec(coverUrl);
            const steamAppId = steamMatch?.[1];
            const previousFallback =
              typeof target.meta?.fallbackCoverUrl === 'string'
                ? target.meta.fallbackCoverUrl
                : target.coverUrl?.trim() || undefined;

            updateItem(
              target.id,
              {
                coverUrl,
                ...(steamAppId
                  ? {
                      meta: {
                        ...target.meta,
                        steamAppId,
                        ...(previousFallback
                          ? { fallbackCoverUrl: previousFallback }
                          : {}),
                      },
                    }
                  : {}),
              },
              new Date().toISOString()
            );
            addedCount += 1;
          }
        } catch {
          // Ignorar errores individuales de red
        } finally {
          if (!controller.signal.aborted) {
            setCoverProgress((prev) => ({
              ...prev,
              done: Math.min(prev.total, prev.done + 1),
            }));
          }
        }
      }
    };

    const workers = Array.from(
      { length: Math.min(COVER_BATCH_CONCURRENCY, targets.length) },
      () => worker()
    );

    await Promise.all(workers);

    if (!controller.signal.aborted) {
      setIsCompletingCovers(false);
      if (addedCount > 0) {
        toast.success(
          `Se ${addedCount === 1 ? 'añadió 1 portada' : `añadieron ${addedCount} portadas`}.`
        );
      } else {
        toast.info('No se encontraron nuevas portadas disponibles.');
      }
    }
  };

  const completedCount = items.filter((item) =>
    isItemInCompletedStatus(item, collection.statuses)
  ).length;

  const totalCount = items.length;
  const progressPercent =
    totalCount > 0 ? (completedCount / totalCount) * 100 : 0;

  const handleDeleteCollection = () => {
    removeCollection(collection.id);
    toast.success(`Colección "${collection.name}" y sus ítems eliminados.`);
    navigate('/');
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedStatusId('all');
  };

  return (
    <div
      style={
        {
          '--collection-accent': collection.accentColor,
        } as React.CSSProperties
      }
      className="min-h-screen flex flex-col bg-background text-foreground"
    >
      <Header />

      <main className="container mx-auto max-w-7xl flex-1 px-4 sm:px-6 py-6 sm:py-8">
        {/* Barra superior de navegación y cabecera de colección */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <BackToCollectionsLink
              compactOnMobile
              className="px-3 py-2 text-xs sm:px-3.5 sm:text-sm"
            />

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsEditSheetOpen(true)}
                className="h-9 rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm font-semibold gap-1.5 whitespace-nowrap bg-white border-zinc-300 text-zinc-900 hover:bg-zinc-100 dark:bg-zinc-900/90 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                <Pencil className="h-3.5 w-3.5 shrink-0" />
                <span>Editar colección</span>
              </Button>

              <button
                type="button"
                onClick={() => setIsDeleteConfirmOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap transition-all active:scale-[0.98] cursor-pointer bg-red-50 text-red-600 border-red-200 hover:bg-red-100 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/25 dark:hover:bg-red-500/20 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>Eliminar</span>
              </button>
            </div>
          </div>

          <section className="relative overflow-hidden rounded-2xl border border-zinc-200/90 dark:border-border/80 bg-white dark:bg-card p-4 sm:p-6 shadow-sm">
            <div className="absolute inset-x-0 top-0 h-1.5 bg-[var(--collection-accent)] opacity-95" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-1.5 h-20 bg-gradient-to-b from-[var(--collection-accent)]/8 to-transparent dark:from-[var(--collection-accent)]/10"
            />

            <div className="relative flex flex-col gap-4">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-white shadow-md"
                    style={{ backgroundColor: collection.accentColor }}
                  >
                    <CollectionIcon name={collection.icon} className="h-7 w-7" />
                  </div>

                  <div className="min-w-0">
                    <h1 className="collection-accent-title font-heading text-2xl sm:text-3xl font-bold tracking-tight">
                      {collection.name}
                    </h1>
                    {collection.description && (
                      <p className="mt-1 text-sm text-zinc-600 dark:text-muted-foreground max-w-xl">
                        {collection.description}
                      </p>
                    )}
                    <div className="mt-2 flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-muted-foreground">
                      <span>
                        {totalCount} {totalCount === 1 ? 'ítem' : 'ítems'}
                      </span>
                      <span>•</span>
                      <span className="collection-accent-title font-semibold">
                        {completedCount} completados ({Math.round(progressPercent)}%)
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
                  {effectiveProvider !== 'manual' &&
                    (itemsWithoutCover.length > 0 || isCompletingCovers) && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isCompletingCovers}
                        onClick={() => void handleCompleteMissingCovers()}
                        className="gap-2 bg-white border-zinc-300 text-zinc-900 hover:bg-zinc-100 dark:bg-zinc-900/90 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800 shadow-xs"
                      >
                        {isCompletingCovers ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>
                              Buscando portadas {coverProgress.done}/{coverProgress.total}...
                            </span>
                          </>
                        ) : (
                          <>
                            <ImagePlus className="h-4 w-4" />
                            <span>
                              Completar portadas ({itemsWithoutCover.length})
                            </span>
                          </>
                        )}
                      </Button>
                    )}

                  {isMoviesCollection && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsLetterboxdOpen(true)}
                      className="gap-2 bg-white border-zinc-300 text-zinc-900 hover:bg-zinc-100 dark:bg-zinc-900/90 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800 shadow-xs"
                    >
                      <Upload className="h-4 w-4" />
                      <span>Importar Letterboxd</span>
                    </Button>
                  )}

                  {isBooksCol && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsGoodreadsOpen(true)}
                      className="gap-2 bg-white border-zinc-300 text-zinc-900 hover:bg-zinc-100 dark:bg-zinc-900/90 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800 shadow-xs"
                    >
                      <Upload className="h-4 w-4" />
                      <span>Importar de Goodreads</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    onClick={() => setIsAddSheetOpen(true)}
                    className="gap-2 bg-[var(--collection-accent)] text-white hover:opacity-90 shadow-xs"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Añadir ítem</span>
                  </Button>
                </div>
              </div>

              {/* Barra de progreso global */}
              <div className="w-full bg-zinc-200 dark:bg-muted rounded-full h-2 overflow-hidden mt-1">
                <div
                  className="h-full bg-[var(--collection-accent)] transition-all duration-500 rounded-full"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          </section>
        </div>

        {/* Barra de herramientas: búsqueda, filtros de estado y ordenación */}
        {items.length > 0 && (
          <div className="mt-6 flex flex-col gap-3.5">
            {/* Píldoras horizontales de estado en escritorio */}
            <div className="hidden md:flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedStatusId('all')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all shrink-0',
                  selectedStatusId === 'all'
                    ? 'bg-foreground text-background shadow-xs'
                    : 'bg-white/80 border border-zinc-200 text-zinc-700 hover:bg-white dark:border-transparent dark:bg-muted/70 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground'
                )}
              >
                <span>Todos</span>
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.2 text-[10px] font-semibold',
                    selectedStatusId === 'all'
                      ? 'bg-background/20 text-background'
                      : 'bg-zinc-200/80 text-zinc-800 dark:bg-background/80 dark:text-foreground'
                  )}
                >
                  {items.length}
                </span>
              </button>

              {collection.statuses.map((st) => {
                const count = items.filter((it) => it.statusId === st.id).length;
                const isSelected = selectedStatusId === st.id;

                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setSelectedStatusId(st.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all shrink-0',
                      isSelected
                        ? 'text-white shadow-xs'
                        : 'bg-white/80 border border-zinc-200 text-zinc-700 hover:bg-white dark:border-transparent dark:bg-muted/70 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground'
                    )}
                    style={
                      isSelected
                        ? { backgroundColor: collection.accentColor }
                        : undefined
                    }
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: isSelected
                          ? '#ffffff'
                          : collection.accentColor,
                      }}
                    />
                    <span>{st.label}</span>
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.2 text-[10px] font-semibold',
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-zinc-200/80 text-zinc-800 dark:bg-background/80 dark:text-foreground'
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Fila de búsqueda y selectores (móvil: 2 desplegables en fila; escritorio: contador + ordenación) */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 sm:gap-3">
              <div className="relative flex-1 md:max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por título o autor/subtítulo..."
                  className="pl-9 pr-8 h-9 text-base md:text-xs bg-white dark:bg-card border-zinc-200/90 dark:border-border"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 rounded-xs"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Móvil: desplegable de estado + desplegable de ordenación en la misma fila */}
              <div className="grid grid-cols-2 gap-2.5 md:hidden">
                <Select
                  value={selectedStatusId}
                  onValueChange={setSelectedStatusId}
                >
                  <SelectTrigger
                    aria-label="Filtrar por estado"
                    className="h-9 w-full text-base md:text-xs bg-white dark:bg-card border-zinc-200/90 dark:border-border"
                  >
                    <SelectValue placeholder="Estado" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs">
                      Todos ({items.length})
                    </SelectItem>
                    {collection.statuses.map((st) => {
                      const count = items.filter((it) => it.statusId === st.id).length;
                      return (
                        <SelectItem key={st.id} value={st.id} className="text-xs">
                          {st.label} ({count})
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>

                <Select
                  value={selectedSortId}
                  onValueChange={setSelectedSortId}
                >
                  <SelectTrigger
                    aria-label="Criterio de ordenación"
                    className="h-9 w-full text-base md:text-xs bg-white dark:bg-card border-zinc-200/90 dark:border-border"
                  >
                    <SelectValue placeholder="Ordenar por" />
                  </SelectTrigger>
                  <SelectContent align="end">
                    {ITEM_SORT_OPTIONS.map((opt) => (
                      <SelectItem
                        key={opt.id}
                        value={opt.id}
                        className="text-xs"
                      >
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <span className="text-xs text-zinc-600 dark:text-muted-foreground md:hidden">
                Mostrando {filteredAndSortedItems.length} de {items.length}{' '}
                {items.length === 1 ? 'ítem' : 'ítems'}
              </span>

              {/* Escritorio: contador + selector de ordenación */}
              <div className="hidden md:flex items-center justify-end gap-3">
                <span className="text-xs text-muted-foreground whitespace-nowrap">
                  Mostrando {filteredAndSortedItems.length} de {items.length}{' '}
                  {items.length === 1 ? 'ítem' : 'ítems'}
                </span>

                <div className="w-48 shrink-0">
                  <Select
                    value={selectedSortId}
                    onValueChange={setSelectedSortId}
                  >
                    <SelectTrigger
                      aria-label="Criterio de ordenación"
                      className="h-9 text-base md:text-xs bg-white dark:bg-card border-zinc-200/90 dark:border-border"
                    >
                      <SelectValue placeholder="Ordenar por" />
                    </SelectTrigger>
                    <SelectContent align="end">
                      {ITEM_SORT_OPTIONS.map((opt) => (
                        <SelectItem
                          key={opt.id}
                          value={opt.id}
                          className="text-xs"
                        >
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Contenido principal: vacíos o cuadrícula */}
        <div className="mt-6">
          {items.length === 0 ? (
            <EmptyState
              icon={<PackagePlus className="h-6 w-6 text-primary" />}
              title="Colección vacía"
              description="Añade tu primer ítem buscando en el catálogo de proveedores o mediante alta manual."
              action={
                <Button
                  type="button"
                  onClick={() => setIsAddSheetOpen(true)}
                  className="gap-2 mt-2 bg-[var(--collection-accent)] text-white hover:opacity-90"
                >
                  <Plus className="h-4 w-4" />
                  <span>Añadir primer ítem</span>
                </Button>
              }
            />
          ) : filteredAndSortedItems.length === 0 ? (
            <EmptyState
              icon={<SearchX className="h-6 w-6 text-muted-foreground" />}
              title="Sin resultados"
              description="No se encontraron ítems que coincidan con los filtros aplicados."
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  className="gap-2 mt-2"
                >
                  <span>Restablecer filtros</span>
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4">
              {filteredAndSortedItems.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  statuses={collection.statuses}
                  accentColor={collection.accentColor}
                  provider={effectiveProvider}
                  onSelect={(clicked) => setSelectedItemId(clicked.id)}
                />
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Sheet para añadir ítem */}
      <AddItemSheet
        collection={collection}
        open={isAddSheetOpen}
        onOpenChange={setIsAddSheetOpen}
      />

      {/* Sheet para ver y editar detalle del ítem */}
      <ItemDetailSheet
        item={selectedItem}
        collection={collection}
        open={Boolean(selectedItemId)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setSelectedItemId(null);
        }}
        onDeleted={() => setSelectedItemId(null)}
      />

      {/* Sheet para editar colección */}
      <EditCollectionSheet
        collection={collection}
        open={isEditSheetOpen}
        onOpenChange={setIsEditSheetOpen}
      />

      {/* Diálogo de importación desde Letterboxd (solo Películas y Series) */}
      {isMoviesCollection && (
        <LetterboxdImportDialog
          open={isLetterboxdOpen}
          onOpenChange={setIsLetterboxdOpen}
          collection={collection}
          existingItems={items}
        />
      )}

      {/* Diálogo de importación desde Goodreads (solo Libros) */}
      {isBooksCol && (
        <GoodreadsImportDialog
          open={isGoodreadsOpen}
          onOpenChange={setIsGoodreadsOpen}
          collection={collection}
          existingItems={items}
        />
      )}

      {/* Diálogo de confirmación para eliminar la colección */}
      <ConfirmDialog
        open={isDeleteConfirmOpen}
        onOpenChange={setIsDeleteConfirmOpen}
        title={`¿Eliminar colección "${collection.name}"?`}
        description="Esta acción eliminará la colección completa y todos sus ítems asociados de forma permanente. No se puede deshacer."
        confirmLabel="Eliminar colección"
        destructive
        onConfirm={handleDeleteCollection}
      />
    </div>
  );
}
