import { useEffect, useCallback } from 'react';
import type { User } from '@supabase/supabase-js';
import { toast } from 'sonner';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useProfileStore } from '@/features/users/store/profile.store';
import { validateStrongPassword } from '@/features/sync/core/passwordPolicy';

export interface AuthActionResult {
  success: boolean;
  error?: string;
  requiresEmailConfirmation?: boolean;
}

export interface UseAuthReturn {
  user: User | null;
  isSupabaseConfigured: boolean;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signInWithPassword: (
    email: string,
    password: string
  ) => Promise<AuthActionResult>;
  signInWithOAuth: (
    provider: 'google' | 'apple' | 'github'
  ) => Promise<AuthActionResult>;
  signInWithGoogle: () => Promise<AuthActionResult>;
  signUp: (email: string, password: string) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
}

/**
 * Hook para gestión de autenticación con Supabase, reactividad de sesión y modo local-first.
 */
export function useAuth(): UseAuthReturn {
  const user = useSyncStore((state) => state.user);
  const setUser = useSyncStore((state) => state.setUser);
  const setSyncStatus = useSyncStore((state) => state.setSyncStatus);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      return;
    }

    // Inicializar sesión activa si no se ha hidratado
    void supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (!error && session?.user) {
        setUser(session.user);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setUser(null);
        setSyncStatus('local');
      } else if (session?.user) {
        setUser(session.user);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [setUser, setSyncStatus]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      if (!isSupabaseConfigured || !supabase) {
        return { success: false, error: 'Supabase no está configurado.' };
      }

      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) {
          return { success: false, error: error.message };
        }

        if (data.user) {
          setUser(data.user);
        }

        return { success: true };
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Error al iniciar sesión.';
        return { success: false, error: message };
      }
    },
    [setUser]
  );

  const signUp = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      if (!isSupabaseConfigured || !supabase) {
        return { success: false, error: 'Supabase no está configurado.' };
      }

      const passwordCheck = validateStrongPassword(password);
      if (!passwordCheck.isValid) {
        return {
          success: false,
          error:
            passwordCheck.error ??
            'La contraseña no cumple los requisitos mínimos de seguridad.',
        };
      }

      try {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
        });

        if (error) {
          return { success: false, error: error.message };
        }

        if (data.session?.user) {
          setUser(data.session.user);
          return {
            success: true,
            requiresEmailConfirmation: !data.session.user.email_confirmed_at,
          };
        }

        // Si Supabase requiere confirmar email antes de emitir sesión,
        // mantenemos modo local silencioso hasta que el usuario confirme el enlace.
        return {
          success: true,
          requiresEmailConfirmation: true,
        };
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Error al registrar usuario.';
        return { success: false, error: message };
      }
    },
    [setUser]
  );

  const signInWithOAuth = useCallback(
    async (
      provider: 'google' | 'apple' | 'github'
    ): Promise<AuthActionResult> => {
      if (!isSupabaseConfigured || !supabase) {
        return { success: false, error: 'Supabase no está configurado.' };
      }

      try {
        const { error } = await supabase.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo: window.location.origin,
            ...(provider === 'google'
              ? {
                  queryParams: {
                    prompt: 'select_account',
                  },
                }
              : {}),
          },
        });

        if (error) {
          return { success: false, error: error.message };
        }

        return { success: true };
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : 'Error al iniciar sesión con OAuth.';
        return { success: false, error: message };
      }
    },
    []
  );

  const signInWithGoogle = useCallback(
    () => signInWithOAuth('google'),
    [signInWithOAuth]
  );

  const signOut = useCallback(async (): Promise<void> => {
    setUser(null);
    setSyncStatus('local');
    useProfileStore.getState().clearProfile();

    try {
      if (isSupabaseConfigured && supabase) {
        // Cierre local inmediato sin petición global que pueda devolver 403 si el token ya expiró
        const { error } = await supabase.auth.signOut({ scope: 'local' });
        if (error && error.status !== 401 && error.status !== 403) {
          console.warn('Aviso al cerrar sesión local en Supabase:', error.message);
        }
      }
    } catch {
      // Ignorar errores de sesión ya caducada al cerrar sesión
    } finally {
      toast.info('Sesión cerrada. Ahora estás en modo local.');
    }
  }, [setUser, setSyncStatus]);

  return {
    user,
    isSupabaseConfigured,
    signIn,
    signInWithPassword: signIn,
    signInWithOAuth,
    signInWithGoogle,
    signUp,
    signOut,
  };
}
