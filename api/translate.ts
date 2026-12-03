import type { IncomingMessage, ServerResponse } from 'node:http';

interface TranslateRequestBody {
  text?: unknown;
  tl?: unknown;
}

const MAX_CACHE_ENTRIES = 500;
const MAX_CHUNK_LENGTH = 1400;
const translationCache = new Map<string, string>();

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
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
  const cleanText = text.trim();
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
    const endpoint = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
      safeTargetLang
    )}&dt=t&q=${encodeURIComponent(chunk)}`;

    const response = await fetch(endpoint, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Hoardex/1.0 (https://hoardex.app)',
      },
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
    sendJson(res, 405, { error: 'Método no permitido' });
    return;
  }

  try {
    let text = '';
    let targetLang = 'es';

    if (method === 'GET') {
      const reqUrl = new URL(req.url ?? '/', 'http://localhost');
      text = reqUrl.searchParams.get('text')?.trim() ?? '';
      targetLang = reqUrl.searchParams.get('tl')?.trim() || 'es';
    } else {
      const rawBody = await readRequestBody(req);
      if (rawBody.trim()) {
        const parsed = JSON.parse(rawBody) as TranslateRequestBody;
        text = typeof parsed.text === 'string' ? parsed.text.trim() : '';
        targetLang =
          typeof parsed.tl === 'string' && parsed.tl.trim()
            ? parsed.tl.trim()
            : 'es';
      }
    }

    if (!text) {
      sendJson(res, 200, { translatedText: '' });
      return;
    }

    const translatedText = await translateTextToSpanish(text, targetLang);
    sendJson(res, 200, { translatedText });
  } catch {
    sendJson(res, 200, { translatedText: '' });
  }
}
