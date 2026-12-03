import { describe, expect, it, vi } from 'vitest';
import {
  compressImageFile,
  DEFAULT_MAX_RAW_IMAGE_BYTES,
  validateImageFile,
} from './imageCompressor';

describe('imageCompressor', () => {
  it('validates MIME types and rejects files exceeding 3 MB', () => {
    expect(
      validateImageFile({ type: 'image/jpeg', size: 1024 }).isValid
    ).toBe(true);
    expect(
      validateImageFile({
        type: 'image/webp',
        size: DEFAULT_MAX_RAW_IMAGE_BYTES,
      }).isValid
    ).toBe(true);

    const oversized = validateImageFile({
      type: 'image/png',
      size: DEFAULT_MAX_RAW_IMAGE_BYTES + 1,
    });
    expect(oversized.isValid).toBe(false);
    expect(oversized.error).toBe('La imagen supera el límite máximo de 3 MB');

    const badMime = validateImageFile({ type: 'image/gif', size: 500 });
    expect(badMime.isValid).toBe(false);
    expect(badMime.error).toMatch(/formato no compatible/i);
  });

  it('rejects oversized (> 3 MB) files before decoding or drawing in compressImageFile', async () => {
    const bigFile = new File(['x'], 'oversized.jpg', { type: 'image/jpeg' });
    Object.defineProperty(bigFile, 'size', {
      value: DEFAULT_MAX_RAW_IMAGE_BYTES + 1024,
    });

    await expect(compressImageFile(bigFile)).rejects.toThrow(
      'La imagen supera el límite máximo de 3 MB'
    );
  });

  it('resizes proportionally to maxDimension (800px) and compresses to image/webp at quality 0.8', async () => {
    const drawImageMock = vi.fn();
    const toBlobArgs: Array<{ mime: string; quality: number }> = [];
    const compressedBlob = new Blob(['webp-small'], { type: 'image/webp' });
    const createElementSpy = vi.spyOn(document, 'createElement');

    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: drawImageMock }),
      toBlob: (
        cb: (b: Blob | null) => void,
        mime: string,
        quality: number
      ) => {
        toBlobArgs.push({ mime, quality });
        cb(mime === 'image/webp' ? compressedBlob : null);
      },
    } as unknown as HTMLCanvasElement;

    createElementSpy.mockImplementation((tagName: string) => {
      if (tagName === 'canvas') return mockCanvas;
      return document.createElementNS('http://www.w3.org/1999/xhtml', tagName);
    });

    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-cover');
    URL.revokeObjectURL = vi.fn();

    const OriginalImage = globalThis.Image;
    class MockImage {
      width = 1600;
      height = 1200;
      naturalWidth = 1600;
      naturalHeight = 1200;
      onload: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => {
          this.onload?.();
        });
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    try {
      const file = new File(['big-raw-cover'], 'cover.png', {
        type: 'image/png',
      });
      const result = await compressImageFile(file, {
        maxDimension: 800,
        quality: 0.8,
      });

      expect(result).toBe(compressedBlob);
      expect(mockCanvas.width).toBe(800);
      expect(mockCanvas.height).toBe(600);
      expect(drawImageMock).toHaveBeenCalledWith(
        expect.anything(),
        0,
        0,
        800,
        600
      );
      expect(toBlobArgs).toEqual([{ mime: 'image/webp', quality: 0.8 }]);
    } finally {
      createElementSpy.mockRestore();
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
      globalThis.Image = OriginalImage;
    }
  });
});
