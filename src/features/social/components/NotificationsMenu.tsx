import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  Bell,
  BellRing,
  Heart,
  MessageCircle,
  RefreshCw,
  UserPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/features/users/components/UserAvatar';
import { IosInstallGuideModal } from '@/components/custom/IosInstallGuideModal';
import { useAuth } from '@/features/sync/hooks/useAuth';
import { useSystemNotifications } from '@/hooks/useSystemNotifications';
import { useSocialNotifications } from '../hooks/useSocialNotifications';
import { selectMenuNotifications } from '../core/notifications';
import { cn } from '@/lib/utils';
import type { SocialNotification } from '@/interfaces/social.interface';

export interface Props {
  className?: string;
}

function formatRelativeDate(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSeconds < 60) return 'ahora';

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `hace ${diffMinutes} min`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `hace ${diffHours} h`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 7) return `hace ${diffDays} d`;

  return new Date(ms).toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
  });
}

function NotificationTypeBadge({ type }: { type: SocialNotification['type'] }) {
  if (type === 'friend_request') {
    return (
      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-primary shrink-0">
        <UserPlus className="h-3 w-3" aria-hidden="true" />
      </span>
    );
  }
  if (type === 'feed_like') {
    return (
      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-rose-500/15 text-rose-500 shrink-0">
        <Heart className="h-3 w-3 fill-rose-500" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-500 shrink-0">
      <MessageCircle className="h-3 w-3" aria-hidden="true" />
    </span>
  );
}

/**
 * Centro de Notificaciones Sociales en la cabecera con badge de no leídas,
 * marcado automático al abrir y enlace directo al hilo en /social?event=...
 */
export function NotificationsMenu({ className }: Props) {
  const { user, isSupabaseConfigured } = useAuth();
  const {
    notifications,
    unreadCount,
    isLoading,
    markAllAsRead,
    refreshNotifications,
  } = useSocialNotifications();
  const { canPromptEnable, requiresIosInstall, requestPermission } =
    useSystemNotifications({
      userId: user?.id ?? null,
      notifications,
    });

  const [isOpen, setIsOpen] = useState(false);
  const [isIosGuideOpen, setIsIosGuideOpen] = useState(false);
  const [openedUnreadIds, setOpenedUnreadIds] = useState<Set<string>>(
    () => new Set()
  );
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setOpenedUnreadIds(new Set());
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        setOpenedUnreadIds(new Set());
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!user || !isSupabaseConfigured) {
    return null;
  }

  const handleToggleMenu = () => {
    const nextOpen = !isOpen;
    if (nextOpen) {
      setOpenedUnreadIds(
        new Set(notifications.filter((n) => n.isUnread).map((n) => n.id))
      );
      setIsOpen(true);
      markAllAsRead();
    } else {
      setIsOpen(false);
      setOpenedUnreadIds(new Set());
    }
  };

  const visibleEntries = selectMenuNotifications(notifications, openedUnreadIds);

  return (
    <div
      ref={containerRef}
      className={cn('relative inline-block shrink-0', className)}
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleToggleMenu}
        aria-expanded={isOpen}
        aria-label={
          unreadCount > 0
            ? `Notificaciones (${unreadCount} sin leer)`
            : 'Notificaciones'
        }
        className="relative inline-flex items-center justify-center rounded-full border border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800 dark:border-border/80 dark:bg-background/80 dark:text-foreground dark:hover:bg-muted min-h-10 min-w-10 md:min-h-8 md:min-w-8 w-10 h-10 md:w-8 md:h-8 px-0 focus-visible:ring-2 focus-visible:ring-ring shrink-0"
      >
        <Bell className="h-4 w-4 md:h-3.5 md:w-3.5 text-white dark:text-primary" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            data-testid="notifications-unread-badge"
            className="absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white leading-none shadow-xs"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </Button>

      {isOpen && (
        <section
          aria-label="Notificaciones sociales"
          className="fixed inset-x-3 top-[calc(env(safe-area-inset-top,0px)+4rem)] sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 max-h-[75vh] overflow-y-auto rounded-2xl border border-border/80 bg-popover/95 p-3 shadow-xl backdrop-blur-md z-50 text-foreground animate-in fade-in-0 zoom-in-95"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-border/60">
            <h2 className="font-heading text-sm font-bold text-foreground">
              Notificaciones
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Actualizar notificaciones"
                disabled={isLoading}
                onClick={() => void refreshNotifications()}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-50"
              >
                <RefreshCw
                  className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')}
                  aria-hidden="true"
                />
              </button>
              <Link
                to="/social"
                onClick={() => {
                  setIsOpen(false);
                  setOpenedUnreadIds(new Set());
                }}
                className="rounded-lg px-2 py-1 text-2xs font-medium text-primary hover:bg-muted transition-colors"
              >
                Ir a Social
              </Link>
            </div>
          </div>

          {canPromptEnable && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/8 px-3 py-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground leading-snug">
                  Avisos en tiempo real
                </p>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  {requiresIosInstall
                    ? 'Instala Hoardex en tu pantalla de inicio para recibir avisos.'
                    : 'Recibe avisos de tus amigos aunque no estés mirando la app.'}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="default"
                onClick={() => {
                  if (requiresIosInstall) {
                    setIsOpen(false);
                    setIsIosGuideOpen(true);
                  } else {
                    void requestPermission();
                  }
                }}
                className="shrink-0 h-8 gap-1.5 px-2.5 text-[11px] font-semibold"
              >
                <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Activar notificaciones en el móvil</span>
              </Button>
            </div>
          )}

          {visibleEntries.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No tienes notificaciones todavía.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {visibleEntries.map(({ notification, isHighlightedUnread }) => {
                const profileUrl = `/u/${notification.actor.username}`;
                const relativeDate = formatRelativeDate(notification.createdAt);
                const targetEventId = notification.targetEventId;

                return (
                  <li
                    key={notification.id}
                    data-notification-state={
                      isHighlightedUnread ? 'unread' : 'read'
                    }
                    className={cn(
                      'rounded-xl border p-2.5 transition-colors',
                      isHighlightedUnread
                        ? 'border-rose-500/35 bg-rose-500/8 dark:bg-rose-500/10'
                        : 'border-border/40 bg-muted/20 text-muted-foreground opacity-80'
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <Link
                        to={profileUrl}
                        onClick={() => {
                          setIsOpen(false);
                          setOpenedUnreadIds(new Set());
                        }}
                        aria-label={`Ver perfil de ${notification.actor.displayName}`}
                        className="shrink-0 rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <UserAvatar
                          avatarUrl={notification.actor.avatarUrl}
                          displayName={notification.actor.displayName}
                          username={notification.actor.username}
                          size="sm"
                        />
                      </Link>

                      <div className="min-w-0 flex-1 space-y-1">
                        <p
                          className={cn(
                            'text-xs leading-snug break-words',
                            isHighlightedUnread
                              ? 'text-foreground font-medium'
                              : 'text-muted-foreground'
                          )}
                        >
                          {notification.type === 'friend_request' && (
                            <>
                              <Link
                                to={profileUrl}
                                onClick={() => {
                                  setIsOpen(false);
                                  setOpenedUnreadIds(new Set());
                                }}
                                className="font-semibold hover:underline"
                              >
                                {notification.actor.displayName}
                              </Link>{' '}
                              te ha enviado una solicitud de amistad
                            </>
                          )}
                          {notification.type === 'feed_like' && (
                            <>
                              A{' '}
                              <Link
                                to={profileUrl}
                                onClick={() => {
                                  setIsOpen(false);
                                  setOpenedUnreadIds(new Set());
                                }}
                                className="font-semibold hover:underline"
                              >
                                {notification.actor.displayName}
                              </Link>{' '}
                              le ha gustado tu actividad
                              {notification.targetLabel
                                ? ` en ${notification.targetLabel}`
                                : ''}
                            </>
                          )}
                          {notification.type === 'feed_comment' && (
                            <>
                              <Link
                                to={profileUrl}
                                onClick={() => {
                                  setIsOpen(false);
                                  setOpenedUnreadIds(new Set());
                                }}
                                className="font-semibold hover:underline"
                              >
                                {notification.actor.displayName}
                              </Link>{' '}
                              comentó
                              {notification.targetLabel
                                ? ` en ${notification.targetLabel}`
                                : ''}
                              : &laquo;{notification.commentPreview}&raquo;
                            </>
                          )}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-2xs text-muted-foreground">
                            {relativeDate}
                          </span>

                          {notification.type === 'friend_request' && (
                            <Link
                              to="/social"
                              onClick={() => {
                                setIsOpen(false);
                                setOpenedUnreadIds(new Set());
                              }}
                              className="text-2xs font-medium text-primary hover:underline"
                            >
                              Ver solicitudes
                            </Link>
                          )}

                          {notification.type === 'feed_comment' &&
                            targetEventId && (
                              <Link
                                to={`/social?event=${encodeURIComponent(targetEventId)}`}
                                onClick={() => {
                                  setIsOpen(false);
                                  setOpenedUnreadIds(new Set());
                                }}
                                className="text-2xs font-medium text-primary hover:underline"
                              >
                                Ver hilo
                              </Link>
                            )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isHighlightedUnread && (
                          <span
                            data-testid="notification-unread-dot"
                            aria-label="Sin leer"
                            className="h-2 w-2 rounded-full bg-rose-500 shrink-0"
                          />
                        )}
                        <NotificationTypeBadge type={notification.type} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
      <IosInstallGuideModal
        open={isIosGuideOpen}
        onOpenChange={setIsIosGuideOpen}
      />
    </div>
  );
}
