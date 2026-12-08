import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  BellRing,
  Cloud,
  CloudAlert,
  Download,
  ExternalLink,
  Flame,
  FolderKanban,
  Layers,
  LogIn,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
  Trophy,
  UserCog,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useTheme } from '@/hooks/useTheme';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { useSystemNotifications } from '@/hooks/useSystemNotifications';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { GamificationHeaderBar } from '@/features/gamification/components/GamificationHeaderBar';
import { calculateLevelProgress } from '@/features/gamification/core/levels';
import { getEquippedTitleLabel } from '@/features/gamification/core/rewards';
import { ACHIEVEMENTS } from '@/features/gamification/core/achievements';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import { useAuth } from '@/features/sync/hooks/useAuth';
import {
  clearLastSyncedUserId,
  clearLocalUserData,
  useSyncEngine,
} from '@/features/sync/hooks/useSyncEngine';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useProfileStore } from '@/features/users/store/profile.store';
import { FramedAvatar } from '@/features/users/components/FramedAvatar';
import { ProfileSettingsDialog } from '@/features/users/components/ProfileSettingsDialog';
import { useSocialStore } from '@/features/social/store/social.store';
import { getPendingReceivedRequests } from '@/features/social/core/friendships';
import { AccountMenu } from '@/features/sync/components/AccountMenu';
import { AuthDialog } from '@/features/sync/components/AuthDialog';
import { WrappedDialog } from '@/features/gamification/components/WrappedDialog';
import { NotificationsMenu } from '@/features/social/components/NotificationsMenu';
import { WhatsNewModal } from '@/components/custom/WhatsNewModal';
import { IosInstallGuideModal } from '@/components/custom/IosInstallGuideModal';
import { APP_CHANGELOG } from '@/config/changelog';
import {
  APP_STAGE,
  APP_VERSION,
  APP_VERSION_BADGE_LABEL,
} from '@/config/version';

export interface Props {
  className?: string;
}

export function Header({ className }: Props) {
  const { theme, toggleTheme } = useTheme();
  const { user, isSupabaseConfigured, signOut } = useAuth();
  const { syncNow, syncStatus, syncError } = useSyncEngine();
  const {
    canInstall,
    isIosInstallable,
    showIosGuide,
    openIosGuide,
    closeIosGuide,
    promptInstall,
  } = usePwaInstall();
  const {
    canPromptEnable: canPromptNotifications,
    requiresIosInstall: notificationsRequireIosInstall,
    requestPermission: requestNotificationPermission,
  } = useSystemNotifications();
  const showInstallOption = canInstall || isIosInstallable;
  const navigate = useNavigate();
  const friendships = useSocialStore((state) => state.friendships);
  const profile = useProfileStore((state) => state.profile);
  const totalXp = useGamificationStore((state) => state.totalXp);
  const streak = useGamificationStore((state) => state.streak);
  const unlockedAchievements = useGamificationStore(
    (state) => state.unlockedAchievements
  );
  const equippedFrameId = useGamificationStore(
    (state) => state.equippedFrameId
  );
  const equippedTitleId = useGamificationStore(
    (state) => state.equippedTitleId
  );
  const equippedPresetAvatarId = useGamificationStore(
    (state) => state.equippedPresetAvatarId
  );

  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isWrappedOpen, setIsWrappedOpen] = useState(false);
  const [isWhatsNewOpen, setIsWhatsNewOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isProfileSettingsOpen, setIsProfileSettingsOpen] = useState(false);

  const pendingReceivedCount = user
    ? getPendingReceivedRequests(friendships, user.id).length
    : 0;

  const levelProgress = calculateLevelProgress(totalXp);
  const equippedTitle =
    equippedTitleId && equippedTitleId !== 'title_initiated'
      ? getEquippedTitleLabel(equippedTitleId, totalXp)
      : levelProgress.title;
  const displayName = profile?.displayName || user?.email || 'Modo invitado';
  const username = profile?.username;

  const handleMobileSignOut = async () => {
    setIsMobileMenuOpen(false);
    clearLastSyncedUserId();
    await signOut();
    clearLocalUserData();
    window.scrollTo({ top: 0 });
    navigate('/', { replace: true });
  };

  const handleManualSync = async () => {
    await syncNow();
    const latest = useSyncStore.getState();
    if (latest.syncStatus === 'synced') {
      toast.success('Sincronización completada.');
    }
  };

  const handleMobileInstallClick = () => {
    setIsMobileMenuOpen(false);
    if (canInstall) {
      void promptInstall();
    } else if (isIosInstallable) {
      openIosGuide();
    }
  };

  return (
    <header
      className={`sticky top-0 z-40 w-full pt-[env(safe-area-inset-top)] border-b border-zinc-200/90 dark:border-border/60 bg-white/95 dark:bg-background/95 shadow-xs backdrop-blur-md supports-backdrop-filter:bg-white/85 dark:supports-backdrop-filter:bg-background/80 ${
        className ?? ''
      }`}
    >
      <div className="container mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5 min-w-0">
          <Link
            to="/"
            aria-label="Hoardex — Inicio"
            className="flex shrink-0 items-center gap-2 sm:gap-2.5 transition-opacity hover:opacity-85 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-md"
          >
            <div className="flex h-9 w-9 md:h-8 md:w-8 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-primary dark:text-primary-foreground shadow-xs">
              <Layers className="h-4 w-4" />
            </div>
            <span className="font-heading text-base sm:text-lg font-bold tracking-tight text-foreground">
              Hoardex
            </span>
          </Link>
          <button
            type="button"
            data-testid="header-version-badge"
            onClick={() => setIsWhatsNewOpen(true)}
            aria-label={`Ver novedades de ${APP_VERSION_BADGE_LABEL}`}
            title={`Hoardex ${APP_STAGE} v${APP_VERSION} · Ver novedades`}
            className="inline-flex shrink-0 items-center rounded-full border border-indigo-500/25 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] sm:px-2 sm:text-[11px] font-semibold tracking-tight leading-none text-indigo-700 hover:bg-indigo-500/20 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25 transition-colors cursor-pointer whitespace-nowrap select-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            {APP_VERSION_BADGE_LABEL}
          </button>
        </div>

        <div className="flex items-center gap-2 md:gap-2.5 min-w-0">
          {/* Barra de gamificación (solo escritorio) */}
          <GamificationHeaderBar className="hidden md:flex" />

          {/* Enlace accesible a Comunidad / Social (solo escritorio) */}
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
            className="hidden md:inline-flex relative items-center justify-center gap-1.5 rounded-full border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100 dark:border-border/80 dark:bg-background/80 dark:text-foreground dark:hover:bg-muted px-3 h-8 text-sm font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring shrink-0"
          >
            <Users
              className="h-3.5 w-3.5 text-zinc-900 dark:text-primary"
              aria-hidden="true"
            />
            <span>Social</span>
            {pendingReceivedCount > 0 && (
              <span
                data-testid="social-pending-badge"
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white leading-none"
              >
                {pendingReceivedCount}
              </span>
            )}
          </Link>

          {/* Centro de Notificaciones Sociales (móvil y escritorio, solo autenticado) */}
          <NotificationsMenu />

          {/* Botón destacado Hoardex Wrapped (solo escritorio) */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsWrappedOpen(true)}
            className="hidden md:inline-flex gap-1.5 text-sm font-semibold rounded-full px-3 h-8 border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800 hover:text-white dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300 shrink-0"
            aria-label="Ver Hoardex Wrapped"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-300 dark:text-indigo-400" />
            <span>Wrapped</span>
          </Button>

          {/* Menú de cuenta / Iniciar sesión (solo escritorio) */}
          <div className="hidden md:flex items-center gap-1.5">
            {user ? (
              <>
                {isSupabaseConfigured && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => void handleManualSync()}
                    disabled={syncStatus === 'syncing'}
                    aria-label="Sincronizar ahora"
                    title={
                      syncStatus === 'error'
                        ? `Error de sincronización: ${syncError ?? 'Reintentar'}`
                        : syncStatus === 'syncing'
                          ? 'Sincronizando...'
                          : 'Sincronizar ahora'
                    }
                    className={
                      syncStatus === 'error'
                        ? 'h-8 w-8 rounded-full text-amber-500 hover:bg-amber-500/10 hover:text-amber-600'
                        : 'h-8 w-8 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground'
                    }
                  >
                    {syncStatus === 'syncing' ? (
                      <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : syncStatus === 'error' ? (
                      <CloudAlert className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Cloud className="h-4 w-4" aria-hidden="true" />
                    )}
                  </Button>
                )}
                <AccountMenu />
              </>
            ) : (
              isSupabaseConfigured && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsAuthOpen(true)}
                  aria-label="Iniciar sesión"
                  className="gap-1.5 text-sm font-medium rounded-full px-3 h-8 border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800 hover:text-white dark:border-border/80 dark:bg-transparent dark:text-foreground dark:hover:bg-muted shrink-0"
                >
                  <LogIn className="h-3.5 w-3.5 text-white dark:text-primary" />
                  <span>Iniciar sesión</span>
                </Button>
              )
            )}
          </div>

          {/* Selector de tema (siempre visible en móvil y escritorio) */}
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={
              theme === 'dark'
                ? 'Cambiar a modo claro'
                : 'Cambiar a modo oscuro'
            }
            className="rounded-full border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100 dark:border-transparent dark:bg-transparent dark:text-foreground/80 dark:hover:bg-muted dark:hover:text-foreground min-h-10 min-w-10 h-10 w-10 md:min-h-8 md:min-w-8 md:h-8 md:w-8 shrink-0"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </Button>

          {/* Botón de Menú móvil (< md) */}
          <Button
            type="button"
            variant={user ? 'ghost' : 'outline'}
            size="icon"
            onClick={() => setIsMobileMenuOpen(true)}
            aria-label="Abrir menú de navegación"
            aria-expanded={isMobileMenuOpen}
            className={
              user
                ? 'relative inline-flex md:hidden items-center justify-center rounded-full border-0 bg-transparent hover:bg-transparent shadow-none overflow-visible min-h-10 min-w-10 h-10 w-10 p-0 shrink-0'
                : 'relative inline-flex md:hidden items-center justify-center rounded-full border border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800 dark:border-border/80 dark:bg-muted/40 dark:text-foreground min-h-10 min-w-10 h-10 w-10 p-0 shrink-0'
            }
          >
            {user ? (
              <FramedAvatar
                avatarUrl={profile?.avatarUrl}
                displayName={displayName}
                username={username}
                frameId={equippedFrameId}
                presetAvatarId={equippedPresetAvatarId}
                size="sm"
                className="h-9 w-9 text-2xs"
              />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
            {pendingReceivedCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-background bg-rose-500"
              />
            )}
          </Button>
        </div>
      </div>

      {/* Sheet de menú móvil cómodo y táctil */}
      <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
        <SheetContent
          side="right"
          className="w-[88vw] max-w-sm overflow-y-auto px-5 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)]"
        >
          <SheetHeader className="text-left pb-3">
            {user && username ? (
              <Link
                to={`/u/${username}`}
                onClick={() => setIsMobileMenuOpen(false)}
                aria-label={`Ver mi perfil (@${username})`}
                className="flex items-center gap-3 pr-6 -mx-2 px-2 py-1.5 rounded-xl transition-colors hover:bg-muted/70 active:scale-[0.99] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                <FramedAvatar
                  avatarUrl={profile?.avatarUrl}
                  displayName={displayName}
                  username={username}
                  frameId={equippedFrameId}
                  presetAvatarId={equippedPresetAvatarId}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <SheetTitle className="text-base font-bold truncate">
                    {displayName}
                  </SheetTitle>
                  <SheetDescription className="text-xs truncate">
                    @{username}
                  </SheetDescription>
                </div>
              </Link>
            ) : (
              <div className="flex items-center gap-3 pr-6">
                {user ? (
                  <FramedAvatar
                    avatarUrl={profile?.avatarUrl}
                    displayName={displayName}
                    username={username}
                    frameId={equippedFrameId}
                    presetAvatarId={equippedPresetAvatarId}
                    size="md"
                  />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white dark:bg-primary dark:text-primary-foreground">
                    <Layers className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <SheetTitle className="text-base font-bold truncate">
                    {user ? displayName : 'Hoardex'}
                  </SheetTitle>
                  <SheetDescription className="text-xs truncate">
                    {user
                      ? user.email
                      : 'Modo invitado en memoria'}
                  </SheetDescription>
                </div>
              </div>
            )}
          </SheetHeader>

          <div className="mt-2 space-y-5">
            {/* Resumen de Nivel / Racha / Logros */}
            <Link
              to="/achievements"
              onClick={() => setIsMobileMenuOpen(false)}
              className="block rounded-xl border border-amber-200/80 bg-amber-50/70 p-3.5 transition-colors hover:bg-amber-100/60 dark:border-border/70 dark:bg-muted/40 dark:hover:bg-muted/70"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-heading font-bold text-foreground">
                  <Sparkles className="h-4 w-4 text-amber-500" />
                  Nv. {levelProgress.level} · {equippedTitle}
                </span>
                <span className="font-mono text-2xs text-muted-foreground">
                  {levelProgress.progressPercentage}%
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-muted">
                <div
                  className="h-full bg-amber-500 rounded-full"
                  style={{ width: `${levelProgress.progressPercentage}%` }}
                />
              </div>
              <div className="mt-2.5 flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Flame className="h-3.5 w-3.5 text-amber-500" />
                  Racha: <strong className="text-foreground">{streak.currentStreak}d</strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Trophy className="h-3.5 w-3.5 text-amber-500" />
                  Logros:{' '}
                  <strong className="text-foreground">
                    {unlockedAchievements.length}/{ACHIEVEMENTS.length}
                  </strong>
                </span>
              </div>
            </Link>

            {/* Navegación principal */}
            <nav aria-label="Menú móvil" className="space-y-2">
              <Link
                to="/"
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-zinc-200 bg-zinc-50/80 hover:bg-zinc-100 dark:bg-card dark:border-border/60 dark:hover:bg-muted px-3.5 py-2.5 text-sm font-medium text-foreground transition-colors"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-200/80 text-zinc-800 dark:bg-muted dark:text-foreground">
                  <FolderKanban className="h-4 w-4" />
                </span>
                <span>Mis Colecciones</span>
              </Link>

              <Link
                to="/social"
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/80 hover:bg-zinc-100 dark:bg-card dark:border-border/60 dark:hover:bg-muted px-3.5 py-2.5 text-sm font-medium text-foreground transition-colors"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400">
                    <Users className="h-4 w-4" />
                  </span>
                  <span>Social</span>
                </span>
                {pendingReceivedCount > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-xs font-bold text-white">
                    {pendingReceivedCount}
                  </span>
                )}
              </Link>

              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsWrappedOpen(true);
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50/80 text-indigo-950 hover:bg-indigo-100/80 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25 px-3.5 py-2.5 text-sm font-semibold transition-colors cursor-pointer"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-600 dark:bg-indigo-500/25 dark:text-indigo-300">
                  <Sparkles className="h-4 w-4" />
                </span>
                <span>Wrapped</span>
              </button>
            </nav>

            <Separator />

            {/* Opciones de cuenta */}
            <div className="space-y-2">
              {user ? (
                <>
                  {username && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        navigate(`/u/${username}`);
                      }}
                      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                    >
                      <ExternalLink className="h-4 w-4 text-primary" />
                      <span>Ver mi perfil</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setIsProfileSettingsOpen(true);
                    }}
                    className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                  >
                    <UserCog className="h-4 w-4 text-primary" />
                    <span>Editar perfil</span>
                  </button>

                  {showInstallOption && (
                    <button
                      type="button"
                      onClick={handleMobileInstallClick}
                      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                    >
                      <Download className="h-4 w-4 text-primary" />
                      <span>Instalar app</span>
                    </button>
                  )}

                  {canPromptNotifications && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        if (notificationsRequireIosInstall) {
                          openIosGuide();
                        } else {
                          void requestNotificationPermission();
                        }
                      }}
                      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                    >
                      <BellRing className="h-4 w-4 text-primary" />
                      <span>Activar notificaciones en el móvil</span>
                    </button>
                  )}

                  {isSupabaseConfigured && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        void handleManualSync();
                      }}
                      disabled={syncStatus === 'syncing'}
                      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <span className="flex items-center gap-3">
                        <RefreshCw
                          className={`h-4 w-4 ${
                            syncStatus === 'syncing'
                              ? 'animate-spin text-primary'
                              : syncStatus === 'error'
                                ? 'text-amber-500'
                                : 'text-primary'
                          }`}
                        />
                        <span>
                          {syncStatus === 'syncing'
                            ? 'Sincronizando...'
                            : syncStatus === 'error'
                              ? 'Reintentar sincronización'
                              : 'Sincronizar ahora'}
                        </span>
                      </span>
                      {syncStatus === 'error' && (
                        <CloudAlert className="h-4 w-4 text-amber-500 shrink-0" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleMobileSignOut()}
                    className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Cerrar sesión</span>
                  </button>
                </>
              ) : (
                <>
                  {showInstallOption && (
                    <button
                      type="button"
                      onClick={handleMobileInstallClick}
                      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                    >
                      <Download className="h-4 w-4 text-primary" />
                      <span>Instalar app</span>
                    </button>
                  )}

                  {canPromptNotifications && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        if (notificationsRequireIosInstall) {
                          openIosGuide();
                        } else {
                          void requestNotificationPermission();
                        }
                      }}
                      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors cursor-pointer"
                    >
                      <BellRing className="h-4 w-4 text-primary" />
                      <span>Activar notificaciones en el móvil</span>
                    </button>
                  )}
                  {isSupabaseConfigured && (
                    <Button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        setIsAuthOpen(true);
                      }}
                      className="min-h-11 w-full gap-2 text-sm font-semibold"
                    >
                      <LogIn className="h-4 w-4" />
                      <span>Iniciar sesión o registrarse</span>
                    </Button>
                  )}
                </>
              )}
            </div>

            {/* Pie del menú lateral con etapa y versión */}
            <div className="border-t border-border/60 pt-3 flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium">Versión actual</span>
              <button
                type="button"
                data-testid="mobile-menu-version-badge"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsWhatsNewOpen(true);
                }}
                aria-label={`Ver novedades de ${APP_VERSION_BADGE_LABEL}`}
                className="inline-flex items-center rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold tracking-tight leading-none text-indigo-700 hover:bg-indigo-500/20 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-300 transition-colors cursor-pointer"
              >
                {APP_VERSION_BADGE_LABEL}
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Diálogos modales */}
      <AuthDialog open={isAuthOpen} onOpenChange={setIsAuthOpen} />
      <WrappedDialog open={isWrappedOpen} onOpenChange={setIsWrappedOpen} />
      <WhatsNewModal
        open={isWhatsNewOpen}
        onOpenChange={setIsWhatsNewOpen}
        entries={APP_CHANGELOG}
        currentVersion={APP_VERSION}
      />
      <IosInstallGuideModal
        open={showIosGuide}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) closeIosGuide();
        }}
      />
      {user && (
        <ProfileSettingsDialog
          open={isProfileSettingsOpen}
          onOpenChange={setIsProfileSettingsOpen}
        />
      )}
    </header>
  );
}
