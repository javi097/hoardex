import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { BellRing, Download, ExternalLink, LogOut, UserCog } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/features/sync/hooks/useAuth';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { useSystemNotifications } from '@/hooks/useSystemNotifications';
import {
  clearLastSyncedUserId,
  clearLocalUserData,
} from '@/features/sync/hooks/useSyncEngine';
import { useProfileStore } from '@/features/users/store/profile.store';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import { FramedAvatar } from '@/features/users/components/FramedAvatar';
import { ProfileSettingsDialog } from '@/features/users/components/ProfileSettingsDialog';
import { IosInstallGuideModal } from '@/components/custom/IosInstallGuideModal';
import { APP_VERSION_BADGE_LABEL } from '@/config/version';

export interface Props {
  className?: string;
}

export function AccountMenu({ className }: Props) {
  const { user, signOut } = useAuth();
  const profile = useProfileStore((state) => state.profile);
  const equippedFrameId = useGamificationStore(
    (state) => state.equippedFrameId
  );
  const equippedPresetAvatarId = useGamificationStore(
    (state) => state.equippedPresetAvatarId
  );
  const navigate = useNavigate();
  const {
    platform,
    canNativeInstall,
    isStandalone,
    showInstallGuide,
    openInstallGuide,
    closeInstallGuide,
    promptInstall,
  } = usePwaInstall();
  const {
    canPromptEnable: canPromptNotifications,
    requiresIosInstall: notificationsRequireIosInstall,
    requestPermission: requestNotificationPermission,
  } = useSystemNotifications();
  const showInstallOption = !isStandalone;

  const [isOpen, setIsOpen] = useState(false);
  const [isProfileSettingsOpen, setIsProfileSettingsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Cerrar el menú al hacer clic fuera o pulsar Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!user) {
    return null;
  }

  const handleSignOutClick = async () => {
    setIsOpen(false);
    clearLastSyncedUserId();
    await signOut();
    clearLocalUserData();
    window.scrollTo({ top: 0 });
    navigate('/', { replace: true });
  };

  const displayName = profile?.displayName || user.email || 'Usuario';
  const username = profile?.username;

  return (
    <div ref={menuRef} className={`relative inline-block ${className ?? ''}`}>
      {/* Botón trigger accesible */}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="Menú de cuenta"
        className="relative flex items-center gap-2 rounded-full border border-border/60 bg-transparent pl-1 pr-2.5 py-1 hover:bg-muted/50 overflow-visible focus-visible:ring-2 focus-visible:ring-ring"
      >
        <FramedAvatar
          avatarUrl={profile?.avatarUrl}
          displayName={displayName}
          username={username}
          frameId={equippedFrameId}
          presetAvatarId={equippedPresetAvatarId}
          size="xs"
        />

        <span className="hidden sm:inline-block max-w-[120px] truncate text-xs font-medium text-foreground">
          {displayName}
        </span>
      </Button>

      {/* Menú desplegable */}
      {isOpen && (
        <div
          role="menu"
          aria-label="Opciones de cuenta"
          className="absolute right-0 top-full mt-2 w-64 rounded-xl border border-border/80 bg-popover/95 p-2 shadow-xl backdrop-blur-md z-50 text-foreground animate-in fade-in-0 zoom-in-95"
        >
          {/* Cabecera con avatar, nombre y username */}
          <div className="px-2 py-2">
            <div className="flex items-center gap-2.5">
              <FramedAvatar
                avatarUrl={profile?.avatarUrl}
                displayName={displayName}
                username={username}
                frameId={equippedFrameId}
                presetAvatarId={equippedPresetAvatarId}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <p
                  className="text-sm font-semibold text-foreground truncate"
                  title={displayName}
                >
                  {displayName}
                </p>
                {username ? (
                  <p
                    className="text-xs text-muted-foreground truncate"
                    title={`@${username}`}
                  >
                    @{username}
                  </p>
                ) : (
                  <p
                    className="text-xs text-muted-foreground truncate"
                    title={user.email}
                  >
                    {user.email}
                  </p>
                )}
              </div>
            </div>
          </div>

          <Separator className="my-1.5" />

          {/* Opciones de perfil y sesión */}
          <div className="space-y-0.5">
            {username && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsOpen(false);
                  navigate(`/u/${username}`);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs sm:text-sm font-medium text-foreground hover:bg-muted transition-colors"
              >
                <ExternalLink className="h-4 w-4 text-primary" />
                <span>Ver mi perfil</span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                setIsProfileSettingsOpen(true);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs sm:text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              <UserCog className="h-4 w-4 text-primary" />
              <span>Editar perfil</span>
            </button>

            {showInstallOption && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsOpen(false);
                  if (canNativeInstall) {
                    void promptInstall();
                  } else {
                    openInstallGuide();
                  }
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs sm:text-sm font-medium text-foreground hover:bg-muted transition-colors"
              >
                <Download className="h-4 w-4 text-primary" />
                <span>Instalar app</span>
              </button>
            )}

            {canPromptNotifications && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsOpen(false);
                  if (notificationsRequireIosInstall) {
                    openInstallGuide();
                  } else {
                    void requestNotificationPermission();
                  }
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs sm:text-sm font-medium text-foreground hover:bg-muted transition-colors"
              >
                <BellRing className="h-4 w-4 text-primary" />
                <span>Activar notificaciones en el móvil</span>
              </button>
            )}
          </div>

          <Separator className="my-1.5" />

          {/* Cerrar sesión */}
          <button
            type="button"
            role="menuitem"
            onClick={handleSignOutClick}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs sm:text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span>Cerrar sesión</span>
          </button>

          {/* Pie con versión */}
          <div className="mt-1.5 border-t border-border/50 px-2.5 pt-2 pb-0.5 flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Hoardex</span>
            <span
              data-testid="account-menu-version-badge"
              className="inline-flex items-center rounded-full border border-indigo-500/25 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-tight leading-none text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-300"
            >
              {APP_VERSION_BADGE_LABEL}
            </span>
          </div>
        </div>
      )}

      {/* Modal de edición de perfil */}
      <ProfileSettingsDialog
        open={isProfileSettingsOpen}
        onOpenChange={setIsProfileSettingsOpen}
      />
      <IosInstallGuideModal
        open={showInstallGuide}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) closeInstallGuide();
        }}
        platform={platform}
      />
    </div>
  );
}
