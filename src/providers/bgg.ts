import type {
  SearchOptions,
  SearchProvider,
  SearchResult,
} from '@/interfaces/provider.interface';

export interface BoardgamesProxyItem {
  id: string;
  title: string;
  releaseYear?: number;
  coverUrl?: string;
  subtitle?: string;
}

export interface BoardgamesProxyResponse {
  items?: BoardgamesProxyItem[];
  error?: string;
}

export interface WikidataSparqlBindingValue {
  type: string;
  value: string;
}

export interface WikidataBoardgameBinding {
  item?: WikidataSparqlBindingValue;
  bggId?: WikidataSparqlBindingValue;
  itemLabel?: WikidataSparqlBindingValue;
  creatorLabel?: WikidataSparqlBindingValue;
  pubDate?: WikidataSparqlBindingValue;
  image?: WikidataSparqlBindingValue;
}

export interface WikidataSparqlResponse {
  results?: {
    bindings?: WikidataBoardgameBinding[];
  };
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}

export function normalizeProxyBoardgameItem(
  item: BoardgamesProxyItem
): SearchResult {
  return {
    externalId: item.id,
    title: item.title,
    subtitle: item.subtitle ?? 'Juego de mesa',
    releaseYear: item.releaseYear,
    coverUrl: item.coverUrl,
    meta: {
      bggId: item.id,
      source: 'bgg',
    },
  };
}

export function buildCommonsThumbnailUrl(rawImageUrl?: string): string | undefined {
  if (!rawImageUrl) return undefined;
  const trimmed = rawImageUrl.trim();
  if (!trimmed) return undefined;

  const specialPrefix = 'Special:FilePath/';
  const specialIdx = trimmed.indexOf(specialPrefix);
  if (specialIdx !== -1) {
    const filename = trimmed.slice(specialIdx + specialPrefix.length).split('?')[0];
    return filename
      ? `https://commons.wikimedia.org/wiki/Special:FilePath/${filename}?width=400`
      : undefined;
  }

  const lastSlash = trimmed.lastIndexOf('/');
  const filename = lastSlash !== -1 ? trimmed.slice(lastSlash + 1) : trimmed;
  return filename
    ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(
        decodeURIComponent(filename)
      )}?width=400`
    : undefined;
}

function parseSparqlYear(rawDate?: string): number | undefined {
  if (!rawDate) return undefined;
  const match = /^(\d{4})/.exec(rawDate.trim());
  if (!match) return undefined;
  const year = Number.parseInt(match[1], 10);
  return Number.isInteger(year) && year > 0 ? year : undefined;
}

function isWikidataQid(value?: string): boolean {
  return Boolean(value && /^Q\d+$/.test(value.trim()));
}

/**
 * Construye la consulta SPARQL en Wikidata restringida estrictamente a juegos de mesa
 * (wd:Q131436) catalogados en BoardGameGeek (wdt:P2339).
 */
export function buildBoardgamesSparqlQuery(query: string): string {
  const safeQuery = query.trim().replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `
SELECT DISTINCT ?item ?bggId ?itemLabel ?creatorLabel ?pubDate ?image WHERE {
  SERVICE wikibase:mwapi {
    bd:serviceParam wikibase:api "EntitySearch" .
    bd:serviceParam wikibase:endpoint "www.wikidata.org" .
    bd:serviceParam mwapi:search "${safeQuery}" .
    bd:serviceParam mwapi:language "en" .
    ?item wikibase:apiOutputItem mwapi:item .
  }
  ?item wdt:P31/wdt:P279* wd:Q131436 .
  ?item wdt:P2339 ?bggId .
  OPTIONAL { ?item wdt:P287 ?designer . }
  OPTIONAL { ?item wdt:P123 ?publisher . }
  BIND(COALESCE(?designer, ?publisher) AS ?creator)
  OPTIONAL { ?item wdt:P577 ?pubDate . }
  OPTIONAL { ?item wdt:P18 ?image . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en" . }
}
LIMIT 25
`.trim();
}

/**
 * Normaliza y deduplica por bggId los resultados SPARQL de Wikidata/BGG.
 */
export function normalizeWikidataSparqlResults(
  data: WikidataSparqlResponse
): SearchResult[] {
  const bindings = data.results?.bindings ?? [];
  const byBggId = new Map<string, SearchResult>();

  for (const row of bindings) {
    const bggId = row.bggId?.value?.trim();
    const title = row.itemLabel?.value?.trim();
    if (!bggId || !title || isWikidataQid(title)) {
      continue;
    }

    const creatorRaw = row.creatorLabel?.value?.trim();
    const creator =
      creatorRaw && !isWikidataQid(creatorRaw) ? creatorRaw : undefined;
    const releaseYear = parseSparqlYear(row.pubDate?.value);
    const coverUrl = buildCommonsThumbnailUrl(row.image?.value);

    const existing = byBggId.get(bggId);
    if (!existing) {
      const meta: Record<string, string | number | boolean> = {
        bggId,
        source: 'wikidata',
      };
      if (creator) {
        meta.creator = creator;
      }

      byBggId.set(bggId, {
        externalId: bggId,
        title,
        subtitle: creator ?? 'Juego de mesa',
        releaseYear,
        coverUrl,
        meta,
      });
    } else {
      // Enriquecer si una fila adicional aporta portada, año o creador faltante
      byBggId.set(bggId, {
        ...existing,
        coverUrl: existing.coverUrl ?? coverUrl,
        releaseYear: existing.releaseYear ?? releaseYear,
        subtitle:
          existing.subtitle === 'Juego de mesa' && creator
            ? creator
            : existing.subtitle,
      });
    }
  }

  return Array.from(byBggId.values()).slice(0, 10);
}

async function searchWikidataBoardgames(
  cleanQuery: string,
  signal?: AbortSignal
): Promise<SearchResult[]> {
  const sparql = buildBoardgamesSparqlQuery(cleanQuery);
  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(
    sparql
  )}`;

  const response = await fetch(url, {
    headers: {
      Accept: 'application/sparql-results+json',
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(
      `Error al consultar el catálogo de juegos de mesa en Wikidata (código HTTP ${response.status}).`
    );
  }

  const data = (await response.json()) as WikidataSparqlResponse;
  return normalizeWikidataSparqlResults(data);
}

/**
 * Proveedor de búsqueda para Juegos de mesa:
 * - Si VITE_BGG_API_TOKEN está configurado, intenta `/api/boardgames` con Bearer token.
 * - Por defecto (sin clave externa ni CORS) consulta el catálogo estructurado de
 *   BoardGameGeek en Wikidata (wd:Q131436 + wdt:P2339).
 */
export const bggProvider: SearchProvider = {
  async search(query: string, options?: SearchOptions): Promise<SearchResult[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      return [];
    }

    const token = (
      import.meta.env.VITE_BGG_API_TOKEN as string | undefined
    )?.trim();

    if (token) {
      try {
        const response = await fetch(
          `/api/boardgames?q=${encodeURIComponent(cleanQuery)}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            signal: options?.signal,
          }
        );

        if (response.ok) {
          const data = (await response.json()) as BoardgamesProxyResponse;
          const items = Array.isArray(data.items) ? data.items : [];
          if (items.length > 0) {
            return items.map(normalizeProxyBoardgameItem);
          }
        }
      } catch (error) {
        if (isAbortError(error)) {
          throw error;
        }
        // Fallback automático al catálogo estructurado de Wikidata/BGG
      }
    }

    try {
      return await searchWikidataBoardgames(cleanQuery, options?.signal);
    } catch (error) {
      if (isAbortError(error)) {
        throw error;
      }
      throw new Error(
        'No se pudo conectar con el catálogo de juegos de mesa. Puedes añadir el juego mediante Alta manual.',
        { cause: error }
      );
    }
  },
};
