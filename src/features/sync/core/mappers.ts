import type { Collection, ProviderType } from '@/interfaces/collection.interface';
import type { Item } from '@/interfaces/item.interface';
import type {
  CollectionRow,
  GamificationStateRow,
  ItemRow,
  PersistedGamificationData,
} from '@/interfaces/sync.interface';

const VALID_PROVIDERS: readonly ProviderType[] = [
  'manual',
  'rawg',
  'openLibrary',
  'tmdb',
  'musicbrainz',
  'bgg',
] as const;

function normalizeProvider(provider: string): ProviderType {
  if (provider === 'tvmaze') {
    return 'tmdb';
  }
  return VALID_PROVIDERS.includes(provider as ProviderType)
    ? (provider as ProviderType)
    : 'manual';
}

/**
 * Convierte una fila de PostgreSQL/Supabase en una entidad Collection de dominio.
 */
export function mapCollectionRowToCollection(row: CollectionRow): Collection {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? undefined,
    icon: row.icon,
    accentColor: row.accent_color,
    provider: normalizeProvider(row.provider),
    statuses: Array.isArray(row.statuses) ? row.statuses : [],
    isPublic: row.is_public ?? true,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sanitizeIsoTimestamp(
  value: string | undefined,
  fallback: string
): string {
  if (typeof value === 'string' && value.trim().length > 0) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) {
      return new Date(ms).toISOString();
    }
  }
  const fallbackMs = Date.parse(fallback);
  return Number.isFinite(fallbackMs)
    ? new Date(fallbackMs).toISOString()
    : new Date(0).toISOString();
}

function sanitizeReleaseYear(year: number | undefined): number | null {
  if (typeof year === 'number' && Number.isFinite(year)) {
    return Math.trunc(year);
  }
  return null;
}

function sanitizeRating(rating: number | undefined): number | null {
  if (typeof rating === 'number' && Number.isFinite(rating) && rating > 0) {
    return Math.round(rating * 10) / 10;
  }
  return null;
}

function sanitizeMetaJson(
  meta: Record<string, string | number | boolean> | undefined
): Record<string, string | number | boolean> {
  if (!meta || typeof meta !== 'object') return {};
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, val] of Object.entries(meta)) {
    if (typeof val === 'string' || typeof val === 'boolean') {
      clean[key] = val;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      clean[key] = val;
    }
  }
  return clean;
}

/**
 * Convierte una entidad Collection de dominio en una fila para PostgreSQL/Supabase.
 */
export function mapCollectionToRow(
  collection: Collection,
  userId: string,
  now: string = collection.updatedAt ?? collection.createdAt
): CollectionRow {
  return {
    id: collection.id,
    user_id: userId,
    name: collection.name,
    description: collection.description ?? null,
    icon: collection.icon,
    accent_color: collection.accentColor,
    provider: collection.provider,
    statuses: collection.statuses,
    is_public: collection.isPublic ?? true,
    created_at: sanitizeIsoTimestamp(collection.createdAt, now),
    updated_at: sanitizeIsoTimestamp(collection.updatedAt, now),
  };
}

/**
 * Convierte una fila de PostgreSQL/Supabase en una entidad Item de dominio.
 */
export function mapItemRowToItem(row: ItemRow): Item {
  return {
    id: row.id,
    collectionId: row.collection_id,
    title: row.title,
    subtitle: row.subtitle ?? undefined,
    releaseYear: row.release_year ?? undefined,
    coverUrl: row.cover_url ?? undefined,
    statusId: row.status_id,
    rating: row.rating ?? undefined,
    notes: row.notes ?? undefined,
    meta: (row.meta as Record<string, string | number | boolean>) ?? {},
    xpAwarded: Boolean(row.xp_awarded),
    reviewXpAwarded: Boolean(row.review_xp_awarded),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Convierte una entidad Item de dominio en una fila para PostgreSQL/Supabase.
 */
export function mapItemToRow(
  item: Item,
  userId: string,
  now: string = item.updatedAt ?? item.createdAt
): ItemRow {
  return {
    id: item.id,
    user_id: userId,
    collection_id: item.collectionId,
    title: item.title,
    subtitle: item.subtitle ?? null,
    release_year: sanitizeReleaseYear(item.releaseYear),
    cover_url: item.coverUrl ?? null,
    status_id: item.statusId,
    rating: sanitizeRating(item.rating),
    notes: item.notes ?? null,
    meta: sanitizeMetaJson(item.meta),
    xp_awarded: Boolean(item.xpAwarded),
    review_xp_awarded: Boolean(item.reviewXpAwarded),
    created_at: sanitizeIsoTimestamp(item.createdAt, now),
    updated_at: sanitizeIsoTimestamp(item.updatedAt, now),
  };
}

/**
 * Convierte una fila de PostgreSQL/Supabase en un estado desacoplado de gamificación.
 */
export function mapGamificationRowToState(
  row: GamificationStateRow
): PersistedGamificationData {
  return {
    totalXp: Math.max(0, row.total_xp ?? 0),
    streak: row.streak ?? {
      currentStreak: 0,
      longestStreak: 0,
      lastActivityDate: null,
      isActiveToday: false,
    },
    unlockedAchievements: Array.isArray(row.unlocked_achievements)
      ? row.unlocked_achievements
      : [],
    claimedChallengeIds: Array.isArray(row.claimed_challenge_ids)
      ? row.claimed_challenge_ids
      : [],
    rewardedCollectionIds: Array.isArray(row.rewarded_collection_ids)
      ? row.rewarded_collection_ids
      : [],
    xpHistory: Array.isArray(row.xp_history) ? row.xp_history : [],
    ...(typeof row.equipped_frame_id === 'string' && row.equipped_frame_id.trim()
      ? { equippedFrameId: row.equipped_frame_id }
      : {}),
    ...(typeof row.equipped_title_id === 'string' && row.equipped_title_id.trim()
      ? { equippedTitleId: row.equipped_title_id }
      : {}),
    ...(row.equipped_preset_avatar_id !== undefined
      ? { equippedPresetAvatarId: row.equipped_preset_avatar_id }
      : {}),
  };
}

/**
 * Convierte un estado de gamificación en una fila para PostgreSQL/Supabase.
 */
export function mapGamificationStateToRow(
  data: PersistedGamificationData,
  userId: string,
  now: string
): GamificationStateRow {
  return {
    user_id: userId,
    total_xp: Math.max(0, data.totalXp),
    streak: data.streak,
    unlocked_achievements: data.unlockedAchievements,
    claimed_challenge_ids: data.claimedChallengeIds,
    rewarded_collection_ids: data.rewardedCollectionIds,
    xp_history: data.xpHistory.slice(0, 50),
    updated_at: now,
  };
}
