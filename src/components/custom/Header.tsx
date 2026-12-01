import { useState } from 'react';
import { Link } from 'react-router';
import { Layers, LogIn, Moon, Sparkles, Sun, Users } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';
import { Button } from '@/components/ui/button';
import { GamificationHeaderBar } from '@/features/gamification/components/GamificationHeaderBar';
import { useAuth } from '@/features/sync/hooks/useAuth';
import { useSocialStore } from '@/features/social/store/social.store';
import { getPendingReceivedRequests } from '@/features/social/core/friendships';
import { AccountMenu } from '@/features/sync/components/AccountMenu';
import { AuthDialog } from '@/features/sync/components/AuthDialog';
import { WrappedDialog } from '@/features/gamification/components/WrappedDialog';
import { NotificationsMenu } from '@/features/social/components/NotificationsMenu';

export interface Props {
  className?: string;
}

export function Header({ className }: Props) {
  const { theme, toggleTheme } = useTheme();
  const { user, isSupabaseConfigured } = useAuth();
  const friendships = useSocialStore((state) => state.friendships);

  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isWrappedOpen, setIsWrappedOpen] = useState(false);

  const pendingReceivedCount = user
    ? getPendingReceivedRequests(friendships, user.id).length
    : 0;

  return (
    <header
      className={`sticky top-0 z-40 w-full border-b border-border/60 bg-background/95 backdrop-blur-md supports-backdrop-filter:bg-background/80 ${
        className ?? ''
      }`}
    >
      <div className="container mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
        <Link
          to="/"
          aria-label="Hoardex — Inicio"
          className="flex shrink-0 items-center gap-2.5 transition-opacity hover:opacity-85 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-md"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
            <Layers className="h-4 w-4" />
          </div>
          <span className="hidden sm:inline font-heading text-lg font-bold tracking-tight text-foreground">
            Hoardex
          </span>
        </Link>

        <div className="flex items-center gap-1 sm:gap-2.5 min-w-0">
          <GamificationHeaderBar />

          {/* Enlace accesible a Comunidad / Social */}
          <Link
            to="/social"
            aria-label={
              pendingReceivedCount > 0
                ? `Social (${pendingReceivedCount} ${
                    pendingReceivedCount === 1
                      ? 'solicitud pendiente'
                      : 'solicitudes pendientes'
                  })`
                : 'Social'
            }
            className="relative inline-flex items-center justify-center gap-1.5 rounded-full border border-border/80 bg-background/80 w-8 sm:w-auto sm:px-3 h-8 text-xs sm:text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring shrink-0"
          >
            <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span className="hidden sm:inline">Social</span>
            {pendingReceivedCount > 0 && (
              <span
                data-testid="social-pending-badge"
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white leading-none"
              >
                {pendingReceivedCount}
              </span>
            )}
          </Link>

          {/* Centro de Notificaciones Sociales (solo autenticado) */}
          <NotificationsMenu />

          {/* Botón destacado Hoardex Wrapped */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsWrappedOpen(true)}
            className="gap-1.5 text-xs sm:text-sm font-semibold rounded-full w-8 px-0 sm:w-auto sm:px-3 h-8 border-indigo-500/30 bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/20 hover:text-indigo-300 shrink-0"
            aria-label="Ver Hoardex Wrapped"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
            <span className="hidden sm:inline">Wrapped</span>
          </Button>

          {/* Si el usuario está autenticado, muestra su menú de cuenta */}
          {user ? (
            <AccountMenu />
          ) : (
            isSupabaseConfigured && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAuthOpen(true)}
                aria-label="Iniciar sesión"
                className="gap-1.5 text-xs sm:text-sm font-medium rounded-full w-8 px-0 sm:w-auto sm:px-3 h-8 border-border/80 shrink-0"
              >
                <LogIn className="h-3.5 w-3.5 text-primary" />
                <span className="hidden sm:inline">Iniciar sesión</span>
              </Button>
            )
          )}

          {/* Selector de tema */}
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={
              theme === 'dark'
                ? 'Cambiar a modo claro'
                : 'Cambiar a modo oscuro'
            }
            className="rounded-full text-foreground/80 hover:text-foreground h-8 w-8 shrink-0"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      {/* Diálogos modales */}
      <AuthDialog open={isAuthOpen} onOpenChange={setIsAuthOpen} />
      <WrappedDialog open={isWrappedOpen} onOpenChange={setIsWrappedOpen} />
    </header>
  );
}
