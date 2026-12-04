import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import { Toaster } from 'sonner';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { HomePage } from '@/pages/HomePage';
import { CollectionPage } from '@/pages/CollectionPage';
import { AchievementsPage } from '@/pages/AchievementsPage';
import { PublicProfilePage } from '@/pages/PublicProfilePage';
import { SocialPage } from '@/pages/SocialPage';
import { SavedCollectionPage } from '@/pages/SavedCollectionPage';
import { useGamificationSync } from '@/features/gamification/hooks/useGamificationSync';
import { useAuth } from '@/features/sync/hooks/useAuth';
import { useSyncEngine } from '@/features/sync/hooks/useSyncEngine';
import { useProfile } from '@/features/users/hooks/useProfile';
import { useFriendships } from '@/features/social/hooks/useFriendships';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { EmailVerificationModal } from '@/features/sync/components/EmailVerificationModal';
import { useTheme } from '@/hooks/useTheme';
import { WhatsNewModal } from '@/components/custom/WhatsNewModal';
import {
  getUnseenChangelogEntries,
  LAST_SEEN_VERSION_STORAGE_KEY,
  type ChangelogEntry,
} from '@/config/changelog';
import { APP_VERSION } from '@/config/version';

function readLastSeenVersion(): string | null {
  try {
    return typeof localStorage !== 'undefined'
      ? localStorage.getItem(LAST_SEEN_VERSION_STORAGE_KEY)
      : null;
  } catch {
    return null;
  }
}

function saveLastSeenVersion(version: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LAST_SEEN_VERSION_STORAGE_KEY, version);
    }
  } catch {
    // Ignorar errores en entornos sin almacenamiento persistente
  }
}

function App() {
  useGamificationSync();
  useAuth();
  useSyncEngine();
  useProfile();
  useFriendships();
  const { theme } = useTheme();
  const pendingVerificationEmail = useSyncStore(
    (state) => state.pendingVerificationEmail
  );
  const setPendingVerificationEmail = useSyncStore(
    (state) => state.setPendingVerificationEmail
  );

  const [unseenEntries] = useState<ChangelogEntry[]>(() =>
    getUnseenChangelogEntries(readLastSeenVersion(), APP_VERSION)
  );
  const [isWhatsNewOpen, setIsWhatsNewOpen] = useState(false);

  useEffect(() => {
    if (unseenEntries.length === 0) return;

    const timer = window.setTimeout(() => {
      if (document.querySelector('[role="dialog"]')) {
        return;
      }
      setIsWhatsNewOpen(true);
    }, 400);

    return () => {
      window.clearTimeout(timer);
    };
  }, [unseenEntries.length]);

  const handleAcknowledgeWhatsNew = () => {
    saveLastSeenVersion(APP_VERSION);
  };

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/collection/:id" element={<CollectionPage />} />
        <Route path="/achievements" element={<AchievementsPage />} />
        <Route path="/u/:username" element={<PublicProfilePage />} />
        <Route path="/social" element={<SocialPage />} />
        <Route path="/saved" element={<SavedCollectionPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <div
        data-testid="toast-container"
        className="relative z-[9999] pointer-events-auto"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <Toaster
          theme={theme}
          position="bottom-right"
          closeButton
          className="z-[9999] pointer-events-auto"
          icons={{
            success: (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </span>
            ),
            error: (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-red-500/15 text-red-600 dark:text-red-400">
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
              </span>
            ),
            info: (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400">
                <Info className="h-4 w-4" aria-hidden="true" />
              </span>
            ),
            warning: (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              </span>
            ),
          }}
          toastOptions={{
            unstyled: true,
            classNames: {
              toast:
                'pointer-events-auto z-[9999] flex w-full items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 shadow-lg dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:shadow-xl',
              title: 'font-medium leading-snug',
              description: 'text-xs text-zinc-500 dark:text-zinc-400',
              icon: 'shrink-0',
              actionButton:
                'pointer-events-auto shrink-0 rounded-lg bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90 transition-colors cursor-pointer border-0',
              closeButton:
                'hoardex-toast-close pointer-events-auto order-last ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-900 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 cursor-pointer border-0',
            },
          }}
        />
      </div>
      <EmailVerificationModal
        open={pendingVerificationEmail !== null}
        email={pendingVerificationEmail}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setPendingVerificationEmail(null);
          }
        }}
      />
      <WhatsNewModal
        open={isWhatsNewOpen}
        onOpenChange={setIsWhatsNewOpen}
        entries={unseenEntries}
        currentVersion={APP_VERSION}
        onAcknowledge={handleAcknowledgeWhatsNew}
      />
    </BrowserRouter>
  );
}

export default App;
