import type {
  SearchOptions,
  SearchProvider,
  SearchResult,
} from '@/interfaces/provider.interface';

export interface MusicBrainzArtistCredit {
  name?: string;
  artist?: {
    id?: string;
    name?: string;
  };
}

export interface MusicBrainzReleaseGroup {
  id: string;
  title: string;
  'primary-type'?: string;
  'first-release-date'?: string;
  'artist-credit'?: MusicBrainzArtistCredit[];
}

export interface MusicBrainzSearchResponse {
  'release-groups'?: MusicBrainzReleaseGroup[];
}

function parseReleaseYear(dateStr?: string): number | undefined {
  if (!dateStr || dateStr.length < 4) return undefined;
  const parsed = Number.parseInt(dateStr.slice(0, 4), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export function normalizeMusicBrainzReleaseGroup(
  rg: MusicBrainzReleaseGroup
): SearchResult {
  const artistNames = (rg['artist-credit'] ?? [])
    .map((credit) => credit.name ?? credit.artist?.name ?? '')
    .filter(Boolean);

  const primaryType = rg['primary-type'];
  const artistText = artistNames.length > 0 ? artistNames.slice(0, 2).join(', ') : undefined;
  const subtitle =
    artistText && primaryType
      ? `${artistText} · ${primaryType}`
      : artistText ?? primaryType;

  const meta: Record<string, string | number | boolean> = {
    musicbrainzId: rg.id,
  };
  if (artistNames.length > 0) {
    meta.artist = artistNames.join(', ');
  }
  if (primaryType) {
    meta.releaseType = primaryType;
  }

  return {
    externalId: `mb:${rg.id}`,
    title: rg.title,
    subtitle,
    releaseYear: parseReleaseYear(rg['first-release-date']),
    coverUrl: `https://coverartarchive.org/release-group/${encodeURIComponent(
      rg.id
    )}/front-250`,
    meta,
  };
}

/**
 * Proveedor de búsqueda para Discos y Música usando MusicBrainz + Cover Art Archive
 * (sin API key requerida).
 */
export const musicbrainzProvider: SearchProvider = {
  async search(query: string, options?: SearchOptions): Promise<SearchResult[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      return [];
    }

    const endpoint = `https://musicbrainz.org/ws/2/release-group?query=${encodeURIComponent(
      cleanQuery
    )}&fmt=json&limit=10`;

    const response = await fetch(endpoint, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Hoardex/1.0 (https://hoardex.app)',
      },
      signal: options?.signal,
    });

    if (!response.ok) {
      throw new Error(
        `Error al consultar MusicBrainz (código HTTP ${response.status}).`
      );
    }

    const data = (await response.json()) as MusicBrainzSearchResponse;
    return (data['release-groups'] ?? [])
      .slice(0, 10)
      .map(normalizeMusicBrainzReleaseGroup);
  },
};
