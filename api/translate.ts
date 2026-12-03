import type { IncomingMessage, ServerResponse } from 'node:http';

interface TranslateRequestBody {
  text?: unknown;
  tl?: unknown;
}

const MAX_CACHE_ENTRIES = 500;
const MAX_CHUNK_LENGTH = 1400;
const MAX_TEXT_LENGTH = 5000;
const UPSTREAM_TIMEOUT_MS = 8000;
const TRANSLATE_ORIGIN = 'https://translate.googleapis.com';
const translationCache = new Map<string, string>();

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

function sanitizeInputText(raw: string): string {
  let result = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code === 127) continue;
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) continue;
    result += raw[i];
  }
  return result.trim();
}

function setCachedTranslation(key: string, value: string): void {
  if (translationCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = translationCache.keys().next().value;
    if (typeof oldestKey === 'string') {
      translationCache.delete(oldestKey);
    }
  }
  translationCache.set(key, value);
}

function parseGtxResponse(data: unknown): string | undefined {
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    return undefined;
  }

  const segments: string[] = [];
  for (const part of data[0] as unknown[]) {
    if (Array.isArray(part) && typeof part[0] === 'string') {
      segments.push(part[0]);
    }
  }

  const joined = segments.join('').trim();
  return joined.length > 0 ? joined : undefined;
}

function splitIntoChunks(text: string): string[] {
  if (text.length <= MAX_CHUNK_LENGTH) {
    return [text];
  }

  const paragraphs = text.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if (current.length + trimmed.length + 2 <= MAX_CHUNK_LENGTH) {
      current = current ? `${current}\n\n${trimmed}` : trimmed;
    } else if (trimmed.length <= MAX_CHUNK_LENGTH) {
      if (current) chunks.push(current);
      current = trimmed;
    } else {
      if (current) {
        chunks.push(current);
        current = '';
      }
      const sentences = trimmed.split(/(?<=[.!?])\s+/);
      for (const sentence of sentences) {
        if (current.length + sentence.length + 1 <= MAX_CHUNK_LENGTH) {
          current = current ? `${current} ${sentence}` : sentence;
        } else {
          if (current) chunks.push(current);
          current = sentence.slice(0, MAX_CHUNK_LENGTH);
        }
      }
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks.length > 0 ? chunks : [text.slice(0, MAX_CHUNK_LENGTH)];
}

async function readRequestBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk: Buffer | string) => {
      raw += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      if (raw.length > 32768) {
        reject(new Error('Payload demasiado grande'));
      }
    });
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

export async function translateTextToSpanish(
  text: string,
  targetLang = 'es'
): Promise<string> {
  const cleanText = sanitizeInputText(text).slice(0, MAX_TEXT_LENGTH);
  if (!cleanText) {
    return '';
  }

  const safeTargetLang = /^[a-z]{2}(-[A-Z]{2})?$/.test(targetLang)
    ? targetLang
    : 'es';
  const cacheKey = `${safeTargetLang}:${cleanText}`;
  const cached = translationCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const chunks = splitIntoChunks(cleanText);
  const translatedChunks: string[] = [];

  for (const chunk of chunks) {
    const endpointUrl = new URL('/translate_a/single', TRANSLATE_ORIGIN);
    endpointUrl.searchParams.set('client', 'gtx');
    endpointUrl.searchParams.set('sl', 'auto');
    endpointUrl.searchParams.set('tl', safeTargetLang);
    endpointUrl.searchParams.set('dt', 't');
    endpointUrl.searchParams.set('q', chunk);

    const response = await fetch(endpointUrl.toString(), {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Hoardex/1.0 (https://hoardex.app)',
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!response.ok) {
      return cleanText;
    }

    const data: unknown = await response.json();
    const parsed = parseGtxResponse(data);
    translatedChunks.push(parsed ?? chunk);
  }

  const result = translatedChunks.join('\n\n').trim() || cleanText;
  setCachedTranslation(cacheKey, result);
  return result;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const method = req.method?.toUpperCase() ?? 'GET';
  if (method !== 'GET' && method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { error: 'Método no permitido' });
    return;
  }

  try {
    let text = '';
    let targetLang = 'es';

    if (method === 'GET') {
      const reqUrl = new URL(req.url ?? '/', 'http://localhost');
      text = sanitizeInputText(reqUrl.searchParams.get('text') ?? '');
      targetLang =
        sanitizeInputText(reqUrl.searchParams.get('tl') ?? '') || 'es';
    } else {
      const rawBody = await readRequestBody(req);
      if (rawBody.trim()) {
        const parsed = JSON.parse(rawBody) as TranslateRequestBody;
        text =
          typeof parsed.text === 'string' ? sanitizeInputText(parsed.text) : '';
        targetLang =
          typeof parsed.tl === 'string' && parsed.tl.trim()
            ? sanitizeInputText(parsed.tl)
            : 'es';
      }
    }

    if (!text) {
      sendJson(res, 200, { translatedText: '' });
      return;
    }

    if (text.length > MAX_TEXT_LENGTH) {
      sendJson(res, 400, {
        error: `El texto supera el límite máximo permitido (${MAX_TEXT_LENGTH} caracteres).`,
        translatedText: '',
      });
      return;
    }

    const translatedText = await translateTextToSpanish(text, targetLang);
    const cacheHeader =
      method === 'GET'
        ? 'public, s-maxage=86400, stale-while-revalidate=604800'
        : 'no-store';
    sendJson(res, 200, { translatedText }, cacheHeader);
  } catch {
    sendJson(res, 200, { translatedText: '' });
  }
}
