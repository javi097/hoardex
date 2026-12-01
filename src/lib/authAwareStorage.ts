import { createJSONStorage, type StateStorage } from 'zustand/middleware';
import { useSyncStore } from '@/features/sync/store/sync.store';

export const LAST_SYNCED_USER_STORAGE_KEY = 'hoardex-last-synced-user-id';

/**
 * Determina si los stores locales deben leer y escribir en localStorage.
 * En modo invitado (sin usuario autenticado ni sesión previa registrada),
 * el estado vive únicamente en memoria y se reinicia al recargar.
 */
export function isSessionPersistenceEnabled(): boolean {
  if (useSyncStore.getState().user !== null) {
    return true;
  }

  try {
    return Boolean(localStorage.getItem(LAST_SYNCED_USER_STORAGE_KEY));
  } catch {
    return false;
  }
}

export const authAwareStateStorage: StateStorage = {
  getItem: (name: string): string | null => {
    if (!isSessionPersistenceEnabled()) {
      return null;
    }

    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },

  setItem: (name: string, value: string): void => {
    if (!isSessionPersistenceEnabled()) {
      return;
    }

    try {
      localStorage.setItem(name, value);
    } catch {
      // Ignorar errores de cuota o acceso restringido a localStorage
    }
  },

  removeItem: (name: string): void => {
    try {
      localStorage.removeItem(name);
    } catch {
      // Ignorar errores de acceso a localStorage
    }
  },
};

export function createAuthAwareStorage<T>() {
  return createJSONStorage<T>(() => authAwareStateStorage);
}
