import type {
  SearchOptions,
  SearchProvider,
  SearchResult,
} from '@/interfaces/provider.interface';

export interface RawgPlatform {
  platform: {
    id: number;
    name: string;
    slug: string;
  };
}

export interface RawgGenre {
  id: number;
  name: string;
}

export interface RawgStoreEntry {
  id?: number;
  url?: string;
  store?: {
    id?: number;
    name?: string;
    slug?: string;
  };
}

export interface RawgGame {
  id: number;
  name: string;
  released: string | null;
  background_image: string | null;
  platforms?: RawgPlatform[] | null;
  genres?: RawgGenre[] | null;
  stores?: RawgStoreEntry[] | null;
  rating?: number;
}

const STEAM_APP_URL_REGEX = /store\.steampowered\.com\/app\/(\d+)/i;

export function extractSteamAppId(
  stores?: RawgStoreEntry[] | null
): string | undefined {
  if (!Array.isArray(stores)) return undefined;
  for (const entry of stores) {
    const url = entry?.url;
    if (typeof url === 'string') {
      const match = STEAM_APP_URL_REGEX.exec(url);
      if (match?.[1]) {
        return match[1];
      }
    }
  }
  return undefined;
}

export function buildSteamVerticalCoverUrl(appId: string): string {
  return `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/library_600x900.jpg`;
}

export function hasSteamStore(stores?: RawgStoreEntry[] | null): boolean {
  if (!Array.isArray(stores)) return false;
  return stores.some((entry) => {
    if (typeof entry?.url === 'string' && STEAM_APP_URL_REGEX.test(entry.url)) {
      return true;
    }
    return entry?.store?.slug?.toLowerCase() === 'steam';
  });
}

interface RawgStoresListResponse {
  results?: Array<{
    url?: string;
    store_id?: number;
  }>;
}

async function fetchSteamAppIdFromRawgStores(
  rawgId: number,
  apiKey: string,
  signal?: AbortSignal
): Promise<string | undefined> {
  try {
    const endpoint = `https://api.rawg.io/api/games/${rawgId}/stores?key=${encodeURIComponent(
      apiKey
    )}`;
    const response = await fetch(endpoint, { signal });
    if (!response.ok) return undefined;
    const data = (await response.json()) as RawgStoresListResponse;
    for (const item of data.results ?? []) {
      if (typeof item.url === 'string') {
        const match = STEAM_APP_URL_REGEX.exec(item.url);
        if (match?.[1]) {
          return match[1];
        }
      }
    }
    return undefined;
  } catch {
    return undefined;
  }
}

async function fetchSteamCoverViaApi(
  title: string,
  signal?: AbortSignal
): Promise<string | undefined> {
  try {
    if (typeof window === 'undefined') return undefined;
    const response = await fetch(
      `/api/steam-cover?title=${encodeURIComponent(title)}`,
      { signal }
    );
    if (!response.ok) return undefined;
    const data = (await response.json()) as { appId?: string | null };
    return typeof data.appId === 'string' && data.appId.trim().length > 0
      ? data.appId.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

export interface RawgResponse {
  count: number;
  results: RawgGame[];
}

export function normalizeRawgGame(game: RawgGame): SearchResult {
  let releaseYear: number | undefined;
  if (game.released) {
    const yearParsed = parseInt(game.released.slice(0, 4), 10);
    if (Number.isInteger(yearParsed) && yearParsed > 0) {
      releaseYear = yearParsed;
    }
  }

  const platformsList = game.platforms?.map((p) => p.platform.name).filter(Boolean) ?? [];
  const subtitle = platformsList.length > 0 ? platformsList.slice(0, 3).join(', ') : undefined;

  const meta: Record<string, string | number | boolean> = {
    rawgId: game.id,
  };
  if (platformsList.length > 0) {
    meta.platforms = platformsList.join(', ');
  }
  const genresList = game.genres?.map((g) => g.name).filter(Boolean) ?? [];
  if (genresList.length > 0) {
    meta.genres = genresList.join(', ');
  }
  if (typeof game.rating === 'number') {
    meta.rating = game.rating;
  }

  const steamAppId = extractSteamAppId(game.stores);
  const rawgImage = game.background_image || undefined;
  if (steamAppId) {
    meta.steamAppId = steamAppId;
    if (rawgImage) {
      meta.fallbackCoverUrl = rawgImage;
    }
  }

  return {
    externalId: String(game.id),
    title: game.name,
    subtitle,
    releaseYear,
    coverUrl: steamAppId ? buildSteamVerticalCoverUrl(steamAppId) : rawgImage,
    meta,
  };
}

export const rawgProvider: SearchProvider = {
  async search(query: string, options?: SearchOptions): Promise<SearchResult[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      return [];
    }

    const apiKey = import.meta.env.VITE_RAWG_API_KEY as string | undefined;
    if (!apiKey || !apiKey.trim()) {
      throw new Error(
        'Clave de API de RAWG no configurada. Configura VITE_RAWG_API_KEY en tu entorno o archivo .env.local.'
      );
    }

    const endpoint = `https://api.rawg.io/api/games?key=${encodeURIComponent(
      apiKey.trim()
    )}&search=${encodeURIComponent(cleanQuery)}&page_size=10`;

    const response = await fetch(endpoint, {
      signal: options?.signal,
    });

    if (!response.ok) {
      if (response.status === 401) {
        throw new Error('Clave de API de RAWG inválida o caducada.');
      }
      if (response.status === 429) {
        throw new Error('Límite de peticiones de RAWG excedido. Espera unos momentos.');
      }
      throw new Error(`Error al consultar la API de RAWG (código HTTP ${response.status}).`);
    }

    const data = (await response.json()) as RawgResponse;
    const games = data.results ?? [];

    return Promise.all(
      games.map(async (game) => {
        const normalized = normalizeRawgGame(game);
        if (normalized.meta.steamAppId || !hasSteamStore(game.stores)) {
          return normalized;
        }

        const resolvedAppId =
          (await fetchSteamAppIdFromRawgStores(
            game.id,
            apiKey.trim(),
            options?.signal
          )) ?? (await fetchSteamCoverViaApi(game.name, options?.signal));

        if (!resolvedAppId) {
          return normalized;
        }

        const nextMeta: Record<string, string | number | boolean> = {
          ...normalized.meta,
          steamAppId: resolvedAppId,
        };
        if (normalized.coverUrl && !nextMeta.fallbackCoverUrl) {
          nextMeta.fallbackCoverUrl = normalized.coverUrl;
        }

        return {
          ...normalized,
          coverUrl: buildSteamVerticalCoverUrl(resolvedAppId),
          meta: nextMeta,
        };
      })
    );
  },
};
