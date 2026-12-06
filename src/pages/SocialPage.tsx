import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Activity,
  AlertCircle,
  Loader2,
  LogIn,
  RefreshCw,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import { Header } from '@/components/custom/Header';
import { BackToCollectionsLink } from '@/components/custom/BackToCollectionsLink';
import { EmptyState } from '@/components/custom/EmptyState';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AuthDialog } from '@/features/sync/components/AuthDialog';
import { useAuth } from '@/features/sync/hooks/useAuth';
import { useFriendships } from '@/features/social/hooks/useFriendships';
import { useSocialFeed } from '@/features/social/hooks/useSocialFeed';
import { useFeedInteractions } from '@/features/social/hooks/useFeedInteractions';
import { UserSearchPanel } from '@/features/social/components/UserSearchPanel';
import { FriendsManagementPanel } from '@/features/social/components/FriendsManagementPanel';
import { SocialFeedCard } from '@/features/social/components/SocialFeedCard';
import { cn } from '@/lib/utils';

type SocialTab = 'feed' | 'friends' | 'search';

const SOCIAL_FEED_PAGE_SIZE = 15;

const TABS: { key: SocialTab; label: string }[] = [
  { key: 'feed', label: 'Actividad' },
  { key: 'friends', label: 'Amigos' },
  { key: 'search', label: 'Buscar' },
];

/**
 * Página social de Hoardex (/social) con feed cronológico estilo Letterboxd,
 * gestión de amigos/solicitudes y buscador de coleccionistas públicos.
 */
export function SocialPage() {
  const { user, isSupabaseConfigured } = useAuth();
  const { acceptedFriendIds, pendingReceivedRequests } = useFriendships();
  const {
    feedEvents,
    isLoading: isLoadingFeed,
    isRefreshing: isRefreshingFeed = false,
    error: feedError,
    refreshFeed,
  } = useSocialFeed();

  const [searchParams, setSearchParams] = useSearchParams();
  const highlightedEventId = searchParams.get('event');

  const [activeTab, setActiveTab] = useState<SocialTab>('feed');
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const activityFeedEvents = useMemo(
    () => feedEvents.filter((event) => event.type !== 'achievement_unlocked'),
    [feedEvents]
  );
  const [visibleLimit, setVisibleLimit] = useState(SOCIAL_FEED_PAGE_SIZE);
  const feedResetKey = `${activityFeedEvents[0]?.id ?? ''}:${activityFeedEvents.length}`;
  const [prevFeedResetKey, setPrevFeedResetKey] = useState(feedResetKey);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  if (feedResetKey !== prevFeedResetKey) {
    setPrevFeedResetKey(feedResetKey);
    setVisibleLimit(SOCIAL_FEED_PAGE_SIZE);
  }

  const highlightedIndex = highlightedEventId
    ? activityFeedEvents.findIndex((event) => event.id === highlightedEventId)
    : -1;
  const effectiveVisibleCount = Math.min(
    activityFeedEvents.length,
    highlightedIndex >= 0
      ? Math.max(visibleLimit, highlightedIndex + 1)
      : visibleLimit
  );
  const visibleEvents = useMemo(
    () => activityFeedEvents.slice(0, effectiveVisibleCount),
    [activityFeedEvents, effectiveVisibleCount]
  );
  const hasMoreEvents = effectiveVisibleCount < activityFeedEvents.length;

  const canUseSocial = Boolean(user && isSupabaseConfigured);
  const {
    interactionsByEvent,
    pendingLikeIds,
    toggleLike,
    addComment,
    deleteComment,
    refreshInteractions,
  } = useFeedInteractions(canUseSocial ? visibleEvents : []);

  const handleManualRefreshFeed = () => {
    void Promise.all([refreshFeed(), refreshInteractions()]);
  };

  useEffect(() => {
    if (
      activeTab !== 'feed' ||
      isLoadingFeed ||
      !hasMoreEvents ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }

    const sentinel = loadMoreRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleLimit((prev) =>
            Math.min(activityFeedEvents.length, prev + SOCIAL_FEED_PAGE_SIZE)
          );
        }
      },
      { rootMargin: '160px 0px' }
    );

    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [activeTab, isLoadingFeed, hasMoreEvents, activityFeedEvents.length]);

  useEffect(() => {
    if (
      activeTab !== 'feed' ||
      isLoadingFeed ||
      !highlightedEventId ||
      feedEvents.length === 0
    ) {
      return;
    }

    const hasEvent = feedEvents.some(
      (event) => event.id === highlightedEventId
    );
    if (!hasEvent) return;

    const el = document.getElementById(`event-${highlightedEventId}`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeTab, isLoadingFeed, highlightedEventId, feedEvents]);

  useEffect(() => {
    if (!highlightedEventId) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }

      const highlightedEl = document.getElementById(
        `event-${highlightedEventId}`
      );
      if (highlightedEl && highlightedEl.contains(target)) {
        return;
      }

      if (target.closest('[role="dialog"], [role="menu"]')) {
        return;
      }

      setSearchParams({}, { replace: true });
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [highlightedEventId, setSearchParams]);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.key === activeTab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveTab(TABS[(idx + 1) % TABS.length].key);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab(TABS[(idx - 1 + TABS.length) % TABS.length].key);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="container mx-auto max-w-5xl flex-1 px-4 sm:px-6 py-6 sm:py-8">
        {/* Navegación de vuelta */}
        <div className="mb-6">
          <BackToCollectionsLink />
        </div>

        {/* Modo invitado o sin Supabase configurado (RNF-01) */}
        {!canUseSocial ? (
          <EmptyState
            icon={<Users className="h-6 w-6 text-primary" aria-hidden="true" />}
            title={
              isSupabaseConfigured
                ? 'Conecta con otros coleccionistas'
                : 'Conexión social no disponible'
            }
            description={
              isSupabaseConfigured
                ? 'Inicia sesión o crea una cuenta para buscar amigos, compartir tus estanterías públicas y seguir su actividad reciente.'
                : 'Las funciones sociales requieren conexión con Supabase. Tu catálogo local sigue funcionando al 100%.'
            }
            action={
              isSupabaseConfigured ? (
                <Button
                  onClick={() => setIsAuthOpen(true)}
                  className="gap-2 font-medium"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Iniciar sesión</span>
                </Button>
              ) : (
                <Link to="/">
                  <Button variant="outline">Volver a colecciones</Button>
                </Link>
              )
            }
          />
        ) : (
          <div className="space-y-6">
            {/* Cabecera */}
            <div className="space-y-1">
              <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                Comunidad y Amigos
              </h1>
              <p className="text-sm text-muted-foreground">
                Sigue la actividad reciente de tus amigos y descubre nuevos
                coleccionistas.
              </p>
            </div>

            {/* Navegación por pestañas (barra segmentada) */}
            <div
              role="tablist"
              aria-label="Secciones sociales"
              onKeyDown={handleTabKeyDown}
              className="grid grid-cols-3 sm:inline-flex gap-1 rounded-xl bg-zinc-200/80 dark:bg-muted/40 p-1 border border-zinc-300/60 dark:border-border/60"
            >
              <button
                type="button"
                role="tab"
                id="tab-feed"
                aria-selected={activeTab === 'feed'}
                aria-controls="panel-feed"
                onClick={() => setActiveTab('feed')}
                className={cn(
                  'inline-flex min-h-10 items-center justify-center gap-1.5 sm:gap-2 rounded-lg px-2 sm:px-4 py-2 text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap',
                  activeTab === 'feed'
                    ? 'bg-zinc-900 text-white shadow-sm dark:bg-primary dark:text-primary-foreground font-semibold'
                    : 'text-zinc-700 hover:text-zinc-950 hover:bg-white/60 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground'
                )}
              >
                <Activity className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Actividad</span>
              </button>

              <button
                type="button"
                role="tab"
                id="tab-friends"
                aria-selected={activeTab === 'friends'}
                aria-controls="panel-friends"
                onClick={() => setActiveTab('friends')}
                className={cn(
                  'inline-flex min-h-10 items-center justify-center gap-1.5 sm:gap-2 rounded-lg px-2 sm:px-4 py-2 text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap',
                  activeTab === 'friends'
                    ? 'bg-zinc-900 text-white shadow-sm dark:bg-primary dark:text-primary-foreground font-semibold'
                    : 'text-zinc-700 hover:text-zinc-950 hover:bg-white/60 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground'
                )}
              >
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Amigos ({acceptedFriendIds.length})</span>
                {pendingReceivedRequests.length > 0 && (
                  <Badge
                    variant="secondary"
                    className="bg-rose-500 text-white border-none text-[10px] px-1.5 py-0"
                  >
                    {pendingReceivedRequests.length}
                  </Badge>
                )}
              </button>

              <button
                type="button"
                role="tab"
                id="tab-search"
                aria-selected={activeTab === 'search'}
                aria-controls="panel-search"
                onClick={() => setActiveTab('search')}
                className={cn(
                  'inline-flex min-h-10 items-center justify-center gap-1.5 sm:gap-2 rounded-lg px-2 sm:px-4 py-2 text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap',
                  activeTab === 'search'
                    ? 'bg-zinc-900 text-white shadow-sm dark:bg-primary dark:text-primary-foreground font-semibold'
                    : 'text-zinc-700 hover:text-zinc-950 hover:bg-white/60 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground'
                )}
              >
                <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Buscar</span>
              </button>
            </div>

            {/* Panel 1: Feed de Actividad */}
            {activeTab === 'feed' && (
              <div
                role="tabpanel"
                id="panel-feed"
                aria-labelledby="tab-feed"
                className="space-y-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-heading text-lg font-bold tracking-tight text-foreground">
                    Actividad reciente
                  </h2>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleManualRefreshFeed}
                    disabled={isLoadingFeed || isRefreshingFeed}
                    className="gap-1.5"
                  >
                    <RefreshCw
                      className={cn(
                        'h-3.5 w-3.5',
                        (isLoadingFeed || isRefreshingFeed) && 'animate-spin'
                      )}
                    />
                    <span>Actualizar</span>
                  </Button>
                </div>

                {isLoadingFeed && (
                  <div
                    role="status"
                    aria-busy="true"
                    aria-label="Cargando actividad de amigos"
                    className="space-y-4 animate-pulse"
                  >
                    {[1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className="h-36 rounded-2xl border border-border/60 bg-card p-5"
                      />
                    ))}
                  </div>
                )}

                {!isLoadingFeed && feedError && (
                  <div
                    role="alert"
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
                  >
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{feedError}</span>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void refreshFeed()}
                    >
                      Reintentar
                    </Button>
                  </div>
                )}

                {!isLoadingFeed && !feedError && activityFeedEvents.length === 0 && (
                  <EmptyState
                    icon={
                      <Sparkles
                        className="h-6 w-6 text-primary"
                        aria-hidden="true"
                      />
                    }
                    title="Tu feed está tranquilo"
                    description={
                      acceptedFriendIds.length === 0
                        ? 'Añade amigos para ver aquí sus nuevos ítems, valoraciones, reseñas y logros desbloqueados.'
                        : 'Tus amigos aún no tienen actividad pública reciente en sus colecciones.'
                    }
                    action={
                      acceptedFriendIds.length === 0 ? (
                        <Button
                          onClick={() => setActiveTab('search')}
                          className="gap-2"
                        >
                          <Search className="h-4 w-4" />
                          <span>Buscar amigos</span>
                        </Button>
                      ) : undefined
                    }
                  />
                )}

                {!isLoadingFeed && !feedError && activityFeedEvents.length > 0 && (
                  <div className="space-y-4" aria-label="Feed de actividad social">
                    {visibleEvents.map((event, index) => {
                      const prevEvent = index > 0 ? visibleEvents[index - 1] : null;
                      const showDiscoverDivider =
                        event.audience === 'community' &&
                        (index === 0 || prevEvent?.audience !== 'community');

                      return (
                        <div key={event.id} className="space-y-4">
                          {showDiscoverDivider && (
                            <div
                              data-testid="social-discover-divider"
                              className="flex items-center gap-3 pt-2"
                            >
                              <span className="h-px flex-1 bg-border/70" />
                              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                Descubrir en la comunidad
                              </span>
                              <span className="h-px flex-1 bg-border/70" />
                            </div>
                          )}
                          <SocialFeedCard
                            event={event}
                            interactions={interactionsByEvent[event.id]}
                            currentUserId={user?.id ?? null}
                            isLikePending={pendingLikeIds.has(event.id)}
                            defaultCommentsOpen={highlightedEventId === event.id}
                            isHighlighted={highlightedEventId === event.id}
                            onToggleLike={(eventId, targetOwnerId) => {
                              void toggleLike(eventId, targetOwnerId);
                            }}
                            onAddComment={addComment}
                            onDeleteComment={deleteComment}
                          />
                        </div>
                      );
                    })}

                    {hasMoreEvents ? (
                      <div
                        ref={loadMoreRef}
                        data-testid="social-feed-sentinel"
                        role="status"
                        aria-live="polite"
                        className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground"
                      >
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                        <span>Cargando más actividad...</span>
                      </div>
                    ) : (
                      <p
                        data-testid="social-feed-end"
                        className="py-4 text-center text-xs text-muted-foreground"
                      >
                        Has llegado al final de la actividad reciente.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Panel 2: Amigos y Solicitudes */}
            {activeTab === 'friends' && (
              <div
                role="tabpanel"
                id="panel-friends"
                aria-labelledby="tab-friends"
              >
                <FriendsManagementPanel />
              </div>
            )}

            {/* Panel 3: Buscador de Coleccionistas */}
            {activeTab === 'search' && (
              <div
                role="tabpanel"
                id="panel-search"
                aria-labelledby="tab-search"
              >
                <UserSearchPanel />
              </div>
            )}
          </div>
        )}
      </main>

      <AuthDialog open={isAuthOpen} onOpenChange={setIsAuthOpen} />
    </div>
  );
}
