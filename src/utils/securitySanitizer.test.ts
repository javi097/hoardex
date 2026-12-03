import { describe, expect, it } from 'vitest';
import {
  isSafeImageUrl,
  sanitizeExternalLinkUrl,
  sanitizePlainText,
  sanitizeSafeUrl,
} from './securitySanitizer';

describe('securitySanitizer', () => {
  describe('sanitizeSafeUrl & isSafeImageUrl', () => {
    it('allows valid https, http and safe relative paths', () => {
      expect(sanitizeSafeUrl('https://image.tmdb.org/t/p/w500/poster.jpg')).toBe(
        'https://image.tmdb.org/t/p/w500/poster.jpg'
      );
      expect(sanitizeSafeUrl('http://static.tvmaze.com/uploads/img.jpg')).toBe(
        'http://static.tvmaze.com/uploads/img.jpg'
      );
      expect(sanitizeSafeUrl('/covers/sample.webp')).toBe('/covers/sample.webp');
      expect(isSafeImageUrl('https://media.rawg.io/media/game.jpg')).toBe(true);
    });

    it('blocks dangerous schemes such as javascript:, vbscript:, data:text/html and SVG data URIs', () => {
      expect(sanitizeSafeUrl('javascript:alert(1)')).toBeUndefined();
      expect(sanitizeSafeUrl('  JaVaScRiPt:alert(document.cookie)')).toBeUndefined();
      expect(sanitizeSafeUrl('java\nscript:alert(1)')).toBeUndefined();
      expect(sanitizeSafeUrl('vbscript:msgbox("xss")')).toBeUndefined();
      expect(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
      expect(
        sanitizeSafeUrl('data:image/svg+xml,<svg onload=alert(1)>', {
          allowDataImage: true,
        })
      ).toBeUndefined();
      expect(sanitizeSafeUrl('//evil.example/payload.js')).toBeUndefined();
      expect(isSafeImageUrl('javascript:alert(1)')).toBe(false);
    });

    it('allows safe raster base64 and blob image previews only when explicitly enabled', () => {
      const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAE=';
      const blobPreview = 'blob:https://hoardex.app/avatar-123';

      expect(sanitizeSafeUrl(pngDataUrl)).toBeUndefined();
      expect(sanitizeSafeUrl(blobPreview)).toBeUndefined();
      expect(sanitizeSafeUrl(pngDataUrl, { allowDataImage: true })).toBe(
        pngDataUrl
      );
      expect(sanitizeSafeUrl(blobPreview, { allowBlobImage: true })).toBe(
        blobPreview
      );
      expect(isSafeImageUrl(pngDataUrl)).toBe(true);
      expect(isSafeImageUrl(blobPreview)).toBe(true);
    });
  });

  describe('sanitizeExternalLinkUrl', () => {
    it('permits only explicit http/https URLs and rejects relative or data URLs', () => {
      expect(sanitizeExternalLinkUrl('https://letterboxd.com/film/dune/')).toBe(
        'https://letterboxd.com/film/dune/'
      );
      expect(sanitizeExternalLinkUrl('/internal/path')).toBeUndefined();
      expect(sanitizeExternalLinkUrl('javascript:void(0)')).toBeUndefined();
      expect(
        sanitizeExternalLinkUrl('data:image/png;base64,AAAA')
      ).toBeUndefined();
    });
  });

  describe('sanitizePlainText', () => {
    it('strips scripts, HTML tags and control characters while preserving normal text', () => {
      expect(
        sanitizePlainText(
          'Hola <script>alert(1)</script><b>mundo</b>\u0000 limpio'
        )
      ).toBe('Hola  mundo limpio');
      expect(sanitizePlainText('Nota: 1 < 2 y juego divertido')).toBe(
        'Nota: 1 < 2 y juego divertido'
      );
      expect(sanitizePlainText('Texto muy largo', 5)).toBe('Texto');
    });
  });
});
