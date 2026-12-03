import { useState } from 'react';
import { Info, Plus, Sparkles } from 'lucide-react';
import { Header } from '@/components/custom/Header';
import { EmptyState } from '@/components/custom/EmptyState';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/sync/hooks/useAuth';
import { AuthDialog } from '@/features/sync/components/AuthDialog';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { CollectionCard } from '@/features/collections/components/CollectionCard';
import { NewCollectionSheet } from '@/features/collections/components/NewCollectionSheet';
import {
  FIXED_SAVED_COLLECTION_NAME,
  useSavedItemsStore,
} from '@/stores/savedItems.store';
import type { Collection } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';

export function HomePage() {
  const { user } = useAuth();
  const [isNewSheetOpen, setIsNewSheetOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  const collections = useCollectionsStore((state) => state.collections);
  const items = useItemsStore((state) => state.items);
  const savedItems = useSavedItemsStore((state) => state.savedItems);
  const savedVisualConfig = useSavedItemsStore((state) => state.visualConfig);

  const hasSavedItems = savedItems.length > 0;
  const savedVirtualCollection: Collection = {
    id: 'saved-items',
    name: FIXED_SAVED_COLLECTION_NAME,
    description:
      'Ítems guardados desde Social y perfiles públicos para clasificar después.',
    icon: savedVisualConfig.icon,
    accentColor: savedVisualConfig.color,
    provider: 'manual',
    statuses: [],
    isPublic: false,
    createdAt: savedVisualConfig.updatedAt,
  };
  const savedAsCardItems: Item[] = savedItems.map((saved) => ({
    id: saved.id,
    collectionId: 'saved-items',
    externalId: saved.externalId,
    title: saved.title,
    subtitle: saved.subtitle,
    releaseYear: saved.releaseYear,
    coverUrl: saved.coverUrl,
    statusId: 'saved',
    xpAwarded: false,
    meta: {
      ...saved.meta,
      ...(saved.fallbackCoverUrl
        ? { fallbackCoverUrl: saved.fallbackCoverUrl }
        : {}),
      savedProvider: saved.provider,
    },
    createdAt: saved.savedAt,
    updatedAt: saved.updatedAt,
  }));

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="container mx-auto max-w-7xl flex-1 px-4 sm:px-6 pt-8 pb-6 sm:py-8">
        {/* Encabezado y acción principal */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-border/50">
          <div>
            <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              Mis Colecciones
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Gestiona tus aficiones, catálogos y progreso de forma centralizada.
            </p>
          </div>

          <Button
            type="button"
            onClick={() => setIsNewSheetOpen(true)}
            className="self-start sm:self-auto gap-2 shadow-xs"
          >
            <Plus className="h-4 w-4" />
            <span>Nueva colección</span>
          </Button>
        </div>

        {/* Banner informativo de modo invitado (!user) */}
        {!user && (
          <aside
            role="status"
            aria-label="Aviso de modo invitado"
            className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-foreground"
          >
            <div className="flex items-start sm:items-center gap-2.5">
              <Info
                className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5 sm:mt-0"
                aria-hidden="true"
              />
              <p className="leading-snug text-foreground/90">
                Estás en modo invitado: las colecciones e ítems que crees aquí
                no se guardarán al cerrar o recargar la página.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsAuthOpen(true)}
              className="self-start sm:self-auto shrink-0 border-amber-500/40 bg-background/80 hover:bg-background text-xs font-medium"
            >
              Iniciar sesión o registrarse
            </Button>
          </aside>
        )}

        {/* Cuadrícula o estado vacío */}
        <div className="mt-8">
          {collections.length === 0 && !hasSavedItems ? (
            <EmptyState
              icon={<Sparkles className="h-6 w-6 text-primary" />}
              title="Aún no tienes colecciones"
              description="Empieza creando una colección desde una plantilla (videojuegos, libros, juegos de mesa...) o personalízala desde cero."
              action={
                <Button
                  type="button"
                  onClick={() => setIsNewSheetOpen(true)}
                  className="gap-2 mt-2"
                >
                  <Plus className="h-4 w-4" />
                  <span>Crear mi primera colección</span>
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {collections.map((collection) => {
                const collectionItems = items.filter(
                  (item) => item.collectionId === collection.id
                );
                return (
                  <CollectionCard
                    key={collection.id}
                    collection={collection}
                    items={collectionItems}
                  />
                );
              })}

              {hasSavedItems && (
                <CollectionCard
                  collection={savedVirtualCollection}
                  items={savedAsCardItems}
                  to="/saved"
                  countLabel={`${savedItems.length} ${
                    savedItems.length === 1 ? 'guardado' : 'guardados'
                  }`}
                  progressPercentOverride={100}
                />
              )}
            </div>
          )}
        </div>
      </main>

      {/* Sheet para crear colección */}
      <NewCollectionSheet
        open={isNewSheetOpen}
        onOpenChange={setIsNewSheetOpen}
      />

      {/* Diálogo de autenticación */}
      <AuthDialog open={isAuthOpen} onOpenChange={setIsAuthOpen} />
    </div>
  );
}
