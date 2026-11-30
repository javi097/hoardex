import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  Check,
  Clock,
  ExternalLink,
  Loader2,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/custom/EmptyState';
import { UserAvatar } from '@/features/users/components/UserAvatar';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useFriendships } from '../hooks/useFriendships';
import { getRelationshipStatus } from '../core/friendships';
import type { UserSearchResult } from '@/interfaces/social.interface';

export interface Props {
  className?: string;
}

/**
 * Buscador accesible de coleccionistas públicos por @username o displayName
 * con botones contextuales según el estado de amistad.
 */
export function UserSearchPanel({ className }: Props) {
  const user = useSyncStore((state) => state.user);
  const {
    friendships,
    searchUsers,
    sendFriendRequest,
    acceptFriendRequest,
    removeFriendship,
  } = useFriendships();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Búsqueda reactiva con debounce (350 ms) cuando hay 2+ caracteres
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      setIsSearching(true);
      void searchUsers(trimmed).then((found) => {
        if (!cancelled) {
          setResults(found);
          setHasSearched(true);
          setIsSearching(false);
        }
      });
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, searchUsers]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setHasSearched(false);
      return;
    }

    setIsSearching(true);
    try {
      const found = await searchUsers(trimmed);
      setResults(found);
      setHasSearched(true);
    } finally {
      setIsSearching(false);
    }
  };

  const handleClear = () => {
    setQuery('');
    setResults([]);
    setHasSearched(false);
  };

  const handleSendRequest = async (targetId: string) => {
    setBusyId(targetId);
    try {
      await sendFriendRequest(targetId);
    } finally {
      setBusyId(null);
    }
  };

  const handleAccept = async (friendshipId: string, targetId: string) => {
    setBusyId(targetId);
    try {
      await acceptFriendRequest(friendshipId);
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (friendshipId: string, targetId: string) => {
    setBusyId(targetId);
    try {
      await removeFriendship(friendshipId);
    } finally {
      setBusyId(null);
    }
  };

  const currentUserId = user?.id ?? '';

  return (
    <section
      aria-label="Buscador de coleccionistas"
      className={`space-y-5 ${className ?? ''}`}
    >
      <form
        onSubmit={handleSubmit}
        className="flex flex-col sm:flex-row gap-2.5"
        role="search"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => {
              const next = e.target.value;
              setQuery(next);
              if (!next.trim()) {
                setResults([]);
                setHasSearched(false);
              }
            }}
            placeholder="Buscar por @username o nombre..."
            aria-label="Buscar usuarios por nombre o @username"
            className="pl-9 pr-9"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <Button
          type="submit"
          disabled={isSearching || query.trim().length === 0}
          className="gap-2 shrink-0"
        >
          {isSearching ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Buscando...</span>
            </>
          ) : (
            <>
              <Search className="h-4 w-4" />
              <span>Buscar</span>
            </>
          )}
        </Button>
      </form>

      {/* Estado de carga */}
      {isSearching && (
        <div
          role="status"
          aria-busy="true"
          className="flex items-center justify-center py-8 text-sm text-muted-foreground gap-2"
        >
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Buscando coleccionistas públicos...</span>
        </div>
      )}

      {/* Estado inicial */}
      {!isSearching && !hasSearched && (
        <div className="rounded-xl border border-dashed border-border/70 bg-muted/20 p-6 text-center text-sm text-muted-foreground">
          Introduce al menos un nombre o <span className="font-mono">@usuario</span>{' '}
          para encontrar coleccionistas con perfil público.
        </div>
      )}

      {/* Sin resultados */}
      {!isSearching && hasSearched && results.length === 0 && (
        <EmptyState
          icon={<Search className="h-6 w-6 text-muted-foreground" />}
          title="No se encontraron coleccionistas"
          description="No hay perfiles públicos que coincidan con tu búsqueda. Comprueba que el usuario tenga su perfil público."
        />
      )}

      {/* Lista de resultados */}
      {!isSearching && results.length > 0 && (
        <ul className="space-y-3" aria-label="Resultados de búsqueda de usuarios">
          {results.map((person) => {
            const relation = getRelationshipStatus(
              friendships,
              currentUserId,
              person.id
            );
            const isBusy = busyId === person.id;

            return (
              <li
                key={person.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-4 shadow-2xs transition-colors hover:border-border"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <UserAvatar
                    avatarUrl={person.avatarUrl}
                    displayName={person.displayName}
                    username={person.username}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <Link
                        to={`/u/${person.username}`}
                        className="font-heading text-sm font-bold text-foreground hover:text-primary hover:underline truncate"
                      >
                        {person.displayName}
                      </Link>
                      <Link
                        to={`/u/${person.username}`}
                        className="text-xs font-mono text-muted-foreground hover:text-foreground truncate"
                      >
                        @{person.username}
                      </Link>
                    </div>
                    {person.bio && (
                      <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                        {person.bio}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                  {relation.status === 'none' && (
                    <Button
                      size="sm"
                      onClick={() => void handleSendRequest(person.id)}
                      disabled={isBusy}
                      className="gap-1.5"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <UserPlus className="h-3.5 w-3.5" />
                      )}
                      <span>Añadir amigo</span>
                    </Button>
                  )}

                  {relation.status === 'pending_sent' &&
                    relation.friendshipId && (
                      <>
                        <Badge
                          variant="secondary"
                          className="gap-1 text-xs py-1 px-2.5"
                        >
                          <Clock className="h-3 w-3" />
                          <span>Solicitud enviada</span>
                        </Badge>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            void handleRemove(
                              relation.friendshipId as string,
                              person.id
                            )
                          }
                          disabled={isBusy}
                          aria-label={`Cancelar solicitud a ${person.displayName}`}
                          className="text-xs text-muted-foreground hover:text-destructive"
                        >
                          Cancelar
                        </Button>
                      </>
                    )}

                  {relation.status === 'pending_received' &&
                    relation.friendshipId && (
                      <>
                        <Button
                          size="sm"
                          onClick={() =>
                            void handleAccept(
                              relation.friendshipId as string,
                              person.id
                            )
                          }
                          disabled={isBusy}
                          className="gap-1"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Aceptar</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            void handleRemove(
                              relation.friendshipId as string,
                              person.id
                            )
                          }
                          disabled={isBusy}
                          className="gap-1"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Rechazar</span>
                        </Button>
                      </>
                    )}

                  {relation.status === 'accepted' && (
                    <>
                      <Badge
                        variant="outline"
                        className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      >
                        <Check className="h-3 w-3" />
                        <span>Amigos</span>
                      </Badge>
                      <Link to={`/u/${person.username}`}>
                        <Button variant="outline" size="sm" className="gap-1.5">
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Ver perfil</span>
                        </Button>
                      </Link>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
