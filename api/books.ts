import type { IncomingMessage, ServerResponse } from 'node:http';

export interface GoogleBooksIndustryIdentifier {
  type?: string;
  identifier?: string;
}

export interface GoogleBooksImageLinks {
  extraLarge?: string;
  large?: string;
  medium?: string;
  small?: string;
  thumbnail?: string;
  smallThumbnail?: string;
}

export interface GoogleBooksVolumeInfo {
  title?: string;
  authors?: string[];
  publisher?: string;
  publishedDate?: string;
  description?: string;
  industryIdentifiers?: GoogleBooksIndustryIdentifier[];
  pageCount?: number;
  categories?: string[];
  imageLinks?: GoogleBooksImageLinks;
  language?: string;
}

export interface GoogleBooksApiVolume {
  id: string;
  volumeInfo?: GoogleBooksVolumeInfo;
}

export interface GoogleBooksApiResponse {
  totalItems?: number;
  items?: GoogleBooksApiVolume[];
  error?: {
    code?: number;
    message?: string;
  };
}

const GOOGLE_BOOKS_ORIGIN = 'https://www.googleapis.com';
const MAX_QUERY_LENGTH = 160;
const DEFAULT_MAX_RESULTS = 12;
const MIN_RESULTS = 1;
const MAX_RESULTS_LIMIT = 20;
const UPSTREAM_TIMEOUT_MS = 8000;

function stripControlChars(raw: string): string {
  let result = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      result += raw[i];
    }
  }
  return result.trim();
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  cacheControl = 'no-store'
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', cacheControl);
  res.end(JSON.stringify(body));
}

function clampMaxResults(raw: string | null): number {
  if (!raw) return DEFAULT_MAX_RESULTS;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed)) return DEFAULT_MAX_RESULTS;
  return Math.min(Math.max(parsed, MIN_RESULTS), MAX_RESULTS_LIMIT);
}

export async function fetchBooksFromGoogle(
  query: string,
  maxResults = DEFAULT_MAX_RESULTS
): Promise<GoogleBooksApiVolume[]> {
  const cleanQuery = stripControlChars(query);
  if (!cleanQuery) {
    return [];
  }

  const upstreamUrl = new URL('/books/v1/volumes', GOOGLE_BOOKS_ORIGIN);
  upstreamUrl.searchParams.set('q', cleanQuery);
  upstreamUrl.searchParams.set('printType', 'books');
  upstreamUrl.searchParams.set('maxResults', String(maxResults));

  const apiKey =
    process.env.GOOGLE_BOOKS_API_KEY?.trim() ||
    process.env.VITE_GOOGLE_BOOKS_API_KEY?.trim();
  if (apiKey) {
    upstreamUrl.searchParams.set('key', apiKey);
  }

  const response = await fetch(upstreamUrl.toString(), {
    headers: {
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Google Books HTTP ${response.status}`);
  }

  const data = (await response.json()) as GoogleBooksApiResponse;
  return Array.isArray(data.items) ? data.items : [];
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const method = req.method?.toUpperCase() ?? 'GET';
  if (method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Método no permitido', items: [] });
    return;
  }

  const reqUrl = new URL(req.url ?? '/', 'http://localhost');
  const q = stripControlChars(reqUrl.searchParams.get('q') ?? '');

  if (!q) {
    sendJson(res, 400, {
      error: 'El parámetro de búsqueda "q" es obligatorio.',
      items: [],
    });
    return;
  }

  if (q.length > MAX_QUERY_LENGTH) {
    sendJson(res, 400, {
      error: `La búsqueda supera el límite máximo permitido (${MAX_QUERY_LENGTH} caracteres).`,
      items: [],
    });
    return;
  }

  const maxResults = clampMaxResults(reqUrl.searchParams.get('maxResults'));

  try {
    const items = await fetchBooksFromGoogle(q, maxResults);
    sendJson(
      res,
      200,
      { items },
      'public, s-maxage=300, stale-while-revalidate=600'
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Error al consultar Google Books';
    sendJson(res, 502, { error: message, items: [] });
  }
}
