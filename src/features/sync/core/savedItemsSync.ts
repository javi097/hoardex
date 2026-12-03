import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { ProviderType } from '@/interfaces/collection.interface';
import type { SavedItemRow } from '@/interfaces/sync.interface';
import type {
  SavedCollectionConfig,
  SavedItem,
} from '@/interfaces/saved.interface';
import {
  DEFAULT_SAVED_VISUAL_CONFIG,
  resolveSavedSubcollection,
} from '@/stores/savedItems.store';

export interface CloudSavedStatePayload {
  items: SavedItem[];
  config: SavedCollectionConfig;
}

const VALID_PROVIDERS = new Set<ProviderType>([
  'manual',
  'rawg',
  'openLibrary',
  'bgg',
  'tmdb',
  'musicbrainz',
]);

function isMissingSavedTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code) : '';
  const msg =
    'message' in error
      ? String((error as { message?: unknown }).message).toLowerCase()
      : '';
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    msg.includes('saved_items') ||
    msg.includes('does not exist')
  );
}

function parseTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function sanitizeMeta(
  raw: unknown
): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const clean: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (
      typeof v === 'string' ||
      typeof v === 'number' ||
      typeof v === 'boolean'
    ) {
      clean[k] = v;
    }
  }
  return clean;
}

function normalizeSavedItem(raw: unknown): SavedItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.title !== 'string') {
    return null;
  }

  const rawProvider =
    typeof obj.provider === 'string' &&
    VALID_PROVIDERS.has(obj.provider as ProviderType)
      ? (obj.provider as ProviderType)
      : 'manual';

  const subcollection = resolveSavedSubcollection(
    typeof obj.subcollection === 'string'
      ? obj.subcollection
      : typeof obj.sourceCollectionName === 'string'
        ? obj.sourceCollectionName
        : undefined,
    rawProvider
  );

  const nowIso = new Date().toISOString();
  const savedAt = typeof obj.savedAt === 'string' ? obj.savedAt : nowIso;
  const updatedAt =
    typeof obj.updatedAt === 'string' ? obj.updatedAt : savedAt;

  return {
    id: obj.id,
    externalId:
      typeof obj.externalId === 'string' ? obj.externalId : undefined,
    title: obj.title,
    subtitle: typeof obj.subtitle === 'string' ? obj.subtitle : undefined,
    releaseYear:
      typeof obj.releaseYear === 'number' ? obj.releaseYear : undefined,
    coverUrl: typeof obj.coverUrl === 'string' ? obj.coverUrl : undefined,
    fallbackCoverUrl:
      typeof obj.fallbackCoverUrl === 'string'
        ? obj.fallbackCoverUrl
        : undefined,
    provider: rawProvider,
    subcollection,
    sourceCollectionName:
      typeof obj.sourceCollectionName === 'string'
        ? obj.sourceCollectionName
        : undefined,
    sourceOwnerUsername:
      typeof obj.sourceOwnerUsername === 'string'
        ? obj.sourceOwnerUsername
        : undefined,
    sourceOwnerName:
      typeof obj.sourceOwnerName === 'string'
        ? obj.sourceOwnerName
        : undefined,
    meta: sanitizeMeta(obj.meta),
    savedAt,
    updatedAt,
  };
}

function mapRowToSavedItem(row: SavedItemRow): SavedItem {
  const provider = VALID_PROVIDERS.has(row.provider as ProviderType)
    ? (row.provider as ProviderType)
    : 'manual';
  return {
    id: row.id,
    externalId: row.external_id ?? undefined,
    title: row.title,
    subtitle: row.subtitle ?? undefined,
    releaseYear: row.release_year ?? undefined,
    coverUrl: row.cover_url ?? undefined,
    fallbackCoverUrl: row.fallback_cover_url ?? undefined,
    provider,
    subcollection: resolveSavedSubcollection(
      row.subcollection || row.source_collection_name || undefined,
      provider
    ),
    sourceCollectionName: row.source_collection_name ?? undefined,
    sourceOwnerUsername: row.source_owner_username ?? undefined,
    sourceOwnerName: row.source_owner_name ?? undefined,
    meta: sanitizeMeta(row.meta),
    savedAt: row.saved_at,
    updatedAt: row.updated_at,
  };
}

function mapSavedItemToRow(item: SavedItem, userId: string): SavedItemRow {
  return {
    id: item.id,
    user_id: userId,
    external_id: item.externalId ?? null,
    title: item.title,
    subtitle: item.subtitle ?? null,
    release_year: item.releaseYear ?? null,
    cover_url: item.coverUrl ?? null,
    fallback_cover_url: item.fallbackCoverUrl ?? null,
    provider: item.provider,
    subcollection: item.subcollection,
    source_collection_name: item.sourceCollectionName ?? null,
    source_owner_username: item.sourceOwnerUsername ?? null,
    source_owner_name: item.sourceOwnerName ?? null,
    meta: item.meta ?? {},
    saved_at: item.savedAt,
    updated_at: item.updatedAt,
  };
}

/**
 * Extrae el estado de Guardados persistido en user_metadata de Supabase Auth.
 */
export function extractSavedStateFromMetadata(
  source: Record<string, unknown> | null | undefined
): CloudSavedStatePayload | null {
  if (!source || typeof source !== 'object') {
    return null;
  }

  const rawState = source.hoardex_saved_state;
  if (!rawState || typeof rawState !== 'object') {
    return null;
  }

  const stateObj = rawState as Record<string, unknown>;
  const items = Array.isArray(stateObj.items)
    ? stateObj.items
        .map(normalizeSavedItem)
        .filter((it): it is SavedItem => it !== null)
    : [];

  const rawConfig = stateObj.config as Record<string, unknown> | undefined;
  const config: SavedCollectionConfig =
    rawConfig &&
    typeof rawConfig.color === 'string' &&
    typeof rawConfig.icon === 'string'
      ? {
          color: rawConfig.color,
          icon: rawConfig.icon,
          updatedAt:
            typeof rawConfig.updatedAt === 'string'
              ? rawConfig.updatedAt
              : DEFAULT_SAVED_VISUAL_CONFIG.updatedAt,
        }
      : { ...DEFAULT_SAVED_VISUAL_CONFIG };

  return { items, config };
}

/**
 * Reconciliación LWW determinista para ítems guardados respetando tombstones locales.
 */
export function reconcileSavedItems(
  localItems: SavedItem[],
  remoteItems: SavedItem[],
  deletedIds: string[]
): SavedItem[] {
  const deletedSet = new Set(deletedIds);
  const byId = new Map<string, SavedItem>();

  for (const item of remoteItems) {
    if (!deletedSet.has(item.id)) {
      byId.set(item.id, item);
    }
  }

  for (const item of localItems) {
    if (deletedSet.has(item.id)) continue;
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }
    if (
      parseTimestampMs(item.updatedAt) >= parseTimestampMs(existing.updatedAt)
    ) {
      byId.set(item.id, item);
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => parseTimestampMs(b.savedAt) - parseTimestampMs(a.savedAt)
  );
}

export function reconcileSavedConfig(
  localConfig: SavedCollectionConfig,
  remoteConfig?: SavedCollectionConfig | null
): SavedCollectionConfig {
  if (!remoteConfig) return localConfig;
  return parseTimestampMs(remoteConfig.updatedAt) >
    parseTimestampMs(localConfig.updatedAt)
    ? remoteConfig
    : localConfig;
}

export async function fetchSavedStateFromCloud(
  userId: string,
  authMetadata?: Record<string, unknown>
): Promise<CloudSavedStatePayload | null> {
  const fromMeta = extractSavedStateFromMetadata(authMetadata);

  if (!isSupabaseConfigured || !supabase || typeof supabase.from !== 'function') {
    return fromMeta;
  }

  let tableItems: SavedItem[] | null = null;
  try {
    const res = await supabase
      .from('saved_items')
      .select('*')
      .eq('user_id', userId);
    if (!res.error && Array.isArray(res.data)) {
      tableItems = (res.data as SavedItemRow[]).map(mapRowToSavedItem);
    } else if (res.error && !isMissingSavedTableError(res.error)) {
      console.warn('No se pudo leer saved_items de Supabase:', res.error);
    }
  } catch {
    // Fallback automático a user_metadata
  }

  if (tableItems !== null && tableItems.length > 0) {
    return {
      items: tableItems,
      config: fromMeta?.config ?? { ...DEFAULT_SAVED_VISUAL_CONFIG },
    };
  }

  return fromMeta;
}

export async function pushSavedStateToCloud(params: {
  userId: string;
  items: SavedItem[];
  config: SavedCollectionConfig;
  deletedIds: string[];
}): Promise<string[]> {
  if (!isSupabaseConfigured || !supabase) {
    return [];
  }

  const tasks: Promise<void>[] = [];

  if (typeof supabase.auth?.updateUser === 'function') {
    // Guardar versión compacta en auth user_metadata para sincronización inmediata entre dispositivos
    const compactItems = params.items.slice(0, 60).map((item) => ({
      ...item,
      meta: {},
    }));

    tasks.push(
      supabase.auth
        .updateUser({
          data: {
            hoardex_saved_state: {
              items: compactItems,
              config: params.config,
            },
          },
        })
        .then(({ error }) => {
          if (error) {
            console.warn(
              'No se pudo sincronizar Guardados en auth metadata:',
              error.message
            );
          }
        })
        .catch(() => {
          // Respaldo no bloqueante
        })
    );
  }

  const clearedIds: string[] = [];
  if (typeof supabase.from === 'function') {
    if (params.deletedIds.length > 0) {
      tasks.push(
        Promise.resolve(
          supabase
            .from('saved_items')
            .delete()
            .in('id', params.deletedIds)
            .eq('user_id', params.userId)
        )
          .then(({ error }) => {
            if (!error || isMissingSavedTableError(error)) {
              clearedIds.push(...params.deletedIds);
            }
          })
          .catch(() => {
            // Respaldo no bloqueante
          })
      );
    }

    if (params.items.length > 0) {
      const rows = params.items.map((item) =>
        mapSavedItemToRow(item, params.userId)
      );
      tasks.push(
        Promise.resolve(supabase.from('saved_items').upsert(rows))
          .then(({ error }) => {
            if (error && !isMissingSavedTableError(error)) {
              console.warn(
                'No se pudo sincronizar saved_items con Supabase:',
                error
              );
            }
          })
          .catch(() => {
            // Respaldo no bloqueante
          })
      );
    }
  }

  await Promise.all(tasks);
  return clearedIds.length > 0 ? clearedIds : params.deletedIds;
}
