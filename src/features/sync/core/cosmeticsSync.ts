import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSyncStore } from '@/features/sync/store/sync.store';
import { useProfileStore } from '@/features/users/store/profile.store';

export interface CloudEquippedCosmetics {
  equippedFrameId?: string;
  equippedTitleId?: string;
  equippedPresetAvatarId?: string | null;
}

let pendingCosmeticsPush = false;

export function markPendingCosmeticsPush(): void {
  pendingCosmeticsPush = true;
}

export function clearPendingCosmeticsPush(): void {
  pendingCosmeticsPush = false;
}

export function hasPendingCosmeticsPush(): boolean {
  return pendingCosmeticsPush;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function asOptionalPresetAvatar(value: unknown): string | null | undefined {
  if (value === null) return null;
  return asOptionalString(value);
}

/**
 * Extrae de forma pura los cosméticos equipados desde metadatos de Supabase Auth o filas de profiles.
 */
export function extractEquippedCosmeticsFromSource(
  source: Record<string, unknown> | null | undefined
): CloudEquippedCosmetics {
  if (!source || typeof source !== 'object') {
    return {};
  }

  const frame = asOptionalString(source.equipped_frame_id);
  const title = asOptionalString(source.equipped_title_id);
  const presetAvatar = asOptionalPresetAvatar(source.equipped_preset_avatar_id);

  return {
    ...(frame !== undefined ? { equippedFrameId: frame } : {}),
    ...(title !== undefined ? { equippedTitleId: title } : {}),
    ...(presetAvatar !== undefined ? { equippedPresetAvatarId: presetAvatar } : {}),
  };
}

/**
 * Combina cosméticos procedentes de la tabla profiles y de auth user_metadata.
 */
export function mergeCloudCosmeticsSources(
  profileSource: Record<string, unknown> | null | undefined,
  authMetaSource: Record<string, unknown> | null | undefined
): CloudEquippedCosmetics {
  const fromProfile = extractEquippedCosmeticsFromSource(profileSource);
  const fromAuthMeta = extractEquippedCosmeticsFromSource(authMetaSource);

  const equippedFrameId =
    fromProfile.equippedFrameId ?? fromAuthMeta.equippedFrameId;
  const equippedTitleId =
    fromProfile.equippedTitleId ?? fromAuthMeta.equippedTitleId;
  const equippedPresetAvatarId =
    fromProfile.equippedPresetAvatarId !== undefined
      ? fromProfile.equippedPresetAvatarId
      : fromAuthMeta.equippedPresetAvatarId;

  return {
    ...(equippedFrameId !== undefined ? { equippedFrameId } : {}),
    ...(equippedTitleId !== undefined ? { equippedTitleId } : {}),
    ...(equippedPresetAvatarId !== undefined ? { equippedPresetAvatarId } : {}),
  };
}

function isMissingColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? (error as { code?: unknown }).code : undefined;
  const msg = 'message' in error ? String((error as { message?: unknown }).message) : '';
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('equipped_frame_id') ||
    msg.includes('equipped_title_id') ||
    msg.includes('equipped_preset_avatar_id')
  );
}

/**
 * Persiste los cosméticos equipados del usuario tanto en Supabase Auth user_metadata
 * como en las columnas opcionales de `profiles` (con fallback seguro si aún no existen en BD).
 */
export async function persistEquippedRewardsToCloud(cosmetics: {
  equippedFrameId: string;
  equippedTitleId: string;
  equippedPresetAvatarId: string | null;
}): Promise<void> {
  const currentUser = useSyncStore.getState().user;
  useProfileStore.getState().updateProfile({
    equippedFrameId: cosmetics.equippedFrameId,
    equippedTitleId: cosmetics.equippedTitleId,
    equippedPresetAvatarId: cosmetics.equippedPresetAvatarId,
  });

  if (!currentUser || !isSupabaseConfigured || !supabase) {
    pendingCosmeticsPush = true;
    return;
  }

  pendingCosmeticsPush = true;
  let allSucceeded = true;

  const payload = {
    equipped_frame_id: cosmetics.equippedFrameId,
    equipped_title_id: cosmetics.equippedTitleId,
    equipped_preset_avatar_id: cosmetics.equippedPresetAvatarId,
  };

  const tasks: Promise<void>[] = [];

  if (typeof supabase.auth?.updateUser === 'function') {
    tasks.push(
      supabase.auth
        .updateUser({ data: payload })
        .then(({ error }) => {
          if (error) {
            allSucceeded = false;
            console.warn('No se pudieron guardar cosméticos en auth metadata:', error.message);
          }
        })
        .catch((err: unknown) => {
          allSucceeded = false;
          console.warn('Error al actualizar auth metadata de cosméticos:', err);
        })
    );
  }

  if (typeof supabase.from === 'function') {
    const updatedAt = new Date().toISOString();
    tasks.push(
      Promise.resolve(
        supabase
          .from('profiles')
          .update({
            ...payload,
            updated_at: updatedAt,
          })
          .eq('id', currentUser.id)
      )
        .then(({ error }) => {
          if (error && !isMissingColumnError(error)) {
            allSucceeded = false;
            console.warn('No se pudieron guardar cosméticos en profiles:', error.message);
          }
        })
        .catch((err: unknown) => {
          allSucceeded = false;
          console.warn('Error inesperado al guardar cosméticos en profiles:', err);
        })
    );

    tasks.push(
      Promise.resolve(
        supabase
          .from('gamification_state')
          .update({
            ...payload,
            updated_at: updatedAt,
          })
          .eq('user_id', currentUser.id)
      )
        .then(({ error }) => {
          if (error && !isMissingColumnError(error)) {
            console.warn(
              'No se pudieron guardar cosméticos en gamification_state:',
              error.message
            );
          }
        })
        .catch(() => {
          // Respaldo opcional no bloqueante
        })
    );
  }

  await Promise.all(tasks);
  if (allSucceeded) {
    pendingCosmeticsPush = false;
  }
}
