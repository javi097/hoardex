import { useState } from 'react';
import { Link } from 'react-router';
import {
  Check,
  Clock,
  ExternalLink,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/custom/EmptyState';
import { ConfirmDialog } from '@/components/custom/ConfirmDialog';
import { UserAvatar } from '@/features/users/components/UserAvatar';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useFriendships } from '../hooks/useFriendships';
import type { UserSearchResult } from '@/interfaces/social.interface';

export interface Props {
  className?: string;
}

interface PendingRemoval {
  friendshipId: string;
  displayName: string;
}

/**
 * Panel accesible para gestionar solicitudes recibidas, solicitudes enviadas y amigos aceptados.
 */
export function FriendsManagementPanel({ className }: Props) {
  const user = useSyncStore((state) => state.user);
  const {
    friendships,
    friendProfiles,
    pendingReceivedRequests,
    pendingSentRequests,
    acceptFriendRequest,
    removeFriendship,
  } = useFriendships();

  const [busyFriendshipId, setBusyFriendshipId] = useState<string | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState<PendingRemoval | null>(
    null
  );

  const currentUserId = user?.id ?? '';

  const acceptedFriendships = friendships.filter(
    (f) => f.status === 'accepted'
  );

  const resolveProfile = (userId: string): UserSearchResult => {
    return (
      friendProfiles[userId] ?? {
        id: userId,
        username: userId.slice(0, 8),
        displayName: 'Coleccionista',
        avatarUrl: null,
        bio: null,
      }
    );
  };

  const handleAccept = async (friendshipId: string) => {
    setBusyFriendshipId(friendshipId);
    try {
      await acceptFriendRequest(friendshipId);
    } finally {
      setBusyFriendshipId(null);
    }
  };

  const handleRemove = async (friendshipId: string) => {
    setBusyFriendshipId(friendshipId);
    try {
      await removeFriendship(friendshipId);
    } finally {
      setBusyFriendshipId(null);
    }
  };

  return (
    <div className={`space-y-8 ${className ?? ''}`}>
      {/* 1. Solicitudes recibidas pendientes */}
      <section aria-labelledby="received-requests-heading" className="space-y-3">
        <div className="flex items-center gap-2">
          <h2
            id="received-requests-heading"
            className="font-heading text-lg font-bold tracking-tight text-foreground"
          >
            Solicitudes recibidas
          </h2>
          <Badge variant="secondary" className="text-xs">
            {pendingReceivedRequests.length}
          </Badge>
        </div>

        {pendingReceivedRequests.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border/70 bg-muted/20 p-4 text-xs sm:text-sm text-muted-foreground">
            No tienes solicitudes de amistad pendientes por responder.
          </p>
        ) : (
          <ul className="space-y-2.5" aria-label="Solicitudes de amistad recibidas">
            {pendingReceivedRequests.map((req) => {
              const person = resolveProfile(req.requesterId);
              const isBusy = busyFriendshipId === req.id;
              const hasRealUsername = Boolean(friendProfiles[req.requesterId]?.username);

              return (
                <li
                  key={req.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-3.5 shadow-2xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      avatarUrl={person.avatarUrl}
                      displayName={person.displayName}
                      username={person.username}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="font-heading text-sm font-bold text-foreground truncate">
                        {person.displayName}
                      </p>
                      {hasRealUsername && (
                        <Link
                          to={`/u/${person.username}`}
                          className="text-xs font-mono text-muted-foreground hover:text-primary hover:underline"
                        >
                          @{person.username}
                        </Link>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <Button
                      size="sm"
                      onClick={() => void handleAccept(req.id)}
                      disabled={isBusy}
                      aria-label={`Aceptar solicitud de ${person.displayName}`}
                      className="gap-1.5"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Aceptar</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleRemove(req.id)}
                      disabled={isBusy}
                      aria-label={`Rechazar solicitud de ${person.displayName}`}
                      className="gap-1.5"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Rechazar</span>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 2. Solicitudes enviadas pendientes */}
      <section aria-labelledby="sent-requests-heading" className="space-y-3">
        <div className="flex items-center gap-2">
          <h2
            id="sent-requests-heading"
            className="font-heading text-lg font-bold tracking-tight text-foreground"
          >
            Solicitudes enviadas
          </h2>
          <Badge variant="secondary" className="text-xs">
            {pendingSentRequests.length}
          </Badge>
        </div>

        {pendingSentRequests.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border/70 bg-muted/20 p-4 text-xs sm:text-sm text-muted-foreground">
            No has enviado ninguna solicitud pendiente actualmente.
          </p>
        ) : (
          <ul className="space-y-2.5" aria-label="Solicitudes de amistad enviadas">
            {pendingSentRequests.map((req) => {
              const person = resolveProfile(req.addresseeId);
              const isBusy = busyFriendshipId === req.id;
              const hasRealUsername = Boolean(friendProfiles[req.addresseeId]?.username);

              return (
                <li
                  key={req.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-3.5 shadow-2xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      avatarUrl={person.avatarUrl}
                      displayName={person.displayName}
                      username={person.username}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="font-heading text-sm font-bold text-foreground truncate">
                        {person.displayName}
                      </p>
                      {hasRealUsername && (
                        <Link
                          to={`/u/${person.username}`}
                          className="text-xs font-mono text-muted-foreground hover:text-primary hover:underline"
                        >
                          @{person.username}
                        </Link>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <Badge variant="secondary" className="gap-1 text-xs">
                      <Clock className="h-3 w-3" />
                      <span>Pendiente</span>
                    </Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleRemove(req.id)}
                      disabled={isBusy}
                      aria-label={`Cancelar solicitud a ${person.displayName}`}
                    >
                      Cancelar
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 3. Lista de amigos aceptados */}
      <section aria-labelledby="accepted-friends-heading" className="space-y-3">
        <div className="flex items-center gap-2">
          <h2
            id="accepted-friends-heading"
            className="font-heading text-lg font-bold tracking-tight text-foreground"
          >
            Mis amigos
          </h2>
          <Badge variant="secondary" className="text-xs">
            {acceptedFriendships.length}
          </Badge>
        </div>

        {acceptedFriendships.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6 text-muted-foreground" />}
            title="Aún no tienes amigos"
            description="Busca otros coleccionistas por su @username para conectar y seguir sus avances."
          />
        ) : (
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            aria-label="Lista de amigos"
          >
            {acceptedFriendships.map((friendship) => {
              const friendId =
                friendship.requesterId === currentUserId
                  ? friendship.addresseeId
                  : friendship.requesterId;
              const person = resolveProfile(friendId);
              const isBusy = busyFriendshipId === friendship.id;

              return (
                <article
                  key={friendship.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-4 shadow-2xs transition-colors hover:border-border"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      avatarUrl={person.avatarUrl}
                      displayName={person.displayName}
                      username={person.username}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Link
                          to={`/u/${person.username}`}
                          className="font-heading text-sm font-bold text-foreground hover:text-primary hover:underline truncate"
                        >
                          {person.displayName}
                        </Link>
                        <UserCheck
                          className="h-3.5 w-3.5 shrink-0 text-emerald-500"
                          aria-hidden="true"
                        />
                      </div>
                      <Link
                        to={`/u/${person.username}`}
                        className="text-xs font-mono text-muted-foreground hover:text-foreground truncate block"
                      >
                        @{person.username}
                      </Link>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Link to={`/u/${person.username}`}>
                      <Button
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Ver perfil público de ${person.displayName}`}
                        title="Ver perfil público"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Button>
                    </Link>

                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() =>
                        setConfirmRemoval({
                          friendshipId: friendship.id,
                          displayName: person.displayName,
                        })
                      }
                      disabled={isBusy}
                      aria-label={`Eliminar amigo ${person.displayName}`}
                      title="Eliminar amigo"
                      className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmRemoval !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmRemoval(null);
        }}
        title="Eliminar amistad"
        description={
          confirmRemoval
            ? `¿Seguro que quieres eliminar a ${confirmRemoval.displayName} de tu lista de amigos? Dejarás de ver su actividad en tu feed social.`
            : ''
        }
        confirmLabel="Eliminar amigo"
        destructive
        onConfirm={() => {
          if (confirmRemoval) {
            void handleRemove(confirmRemoval.friendshipId);
          }
        }}
      />
    </div>
  );
}
