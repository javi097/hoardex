import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_AVATAR_FILE_SIZE_BYTES,
  resizeAvatarToBlob,
  uploadUserAvatar,
  validateAvatarFile,
} from './avatarUpload';

const mockUpload = vi.fn();
const mockGetPublicUrl = vi.fn();
let mockIsConfigured = true;

vi.mock('@/lib/supabase', () => ({
  get isSupabaseConfigured() {
    return mockIsConfigured;
  },
  supabase: {
    storage: {
      from: (bucket: string) => {
        if (bucket !== 'avatars') {
          throw new Error(`Unexpected bucket: ${bucket}`);
        }
        return {
          upload: (...args: unknown[]) => mockUpload(...args),
          getPublicUrl: (...args: unknown[]) => mockGetPublicUrl(...args),
        };
      },
    },
  },
}));

describe('avatarUpload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsConfigured = true;
    mockUpload.mockResolvedValue({ error: null });
    mockGetPublicUrl.mockReturnValue({
      data: {
        publicUrl:
          'https://proj.supabase.co/storage/v1/object/public/avatars/user-1/avatar.webp',
      },
    });
  });

  describe('validateAvatarFile', () => {
    it('accepts valid JPEG, PNG and WebP files under 5 MB', () => {
      expect(validateAvatarFile({ type: 'image/jpeg', size: 1024 }).isValid).toBe(true);
      expect(validateAvatarFile({ type: 'image/png', size: 2048 }).isValid).toBe(true);
      expect(
        validateAvatarFile({
          type: 'image/webp',
          size: MAX_AVATAR_FILE_SIZE_BYTES,
        }).isValid
      ).toBe(true);
    });

    it('rejects unsupported MIME types', () => {
      const gifResult = validateAvatarFile({ type: 'image/gif', size: 1024 });
      expect(gifResult.isValid).toBe(false);
      expect(gifResult.error).toMatch(/formato no compatible/i);

      const pdfResult = validateAvatarFile({
        type: 'application/pdf',
        size: 1024,
      });
      expect(pdfResult.isValid).toBe(false);
    });

    it('rejects empty files and files larger than 5 MB', () => {
      const emptyResult = validateAvatarFile({ type: 'image/png', size: 0 });
      expect(emptyResult.isValid).toBe(false);
      expect(emptyResult.error).toMatch(/vacío/i);

      const oversizedResult = validateAvatarFile({
        type: 'image/jpeg',
        size: MAX_AVATAR_FILE_SIZE_BYTES + 1,
      });
      expect(oversizedResult.isValid).toBe(false);
      expect(oversizedResult.error).toMatch(/5 mb/i);
    });
  });

  describe('resizeAvatarToBlob', () => {
    it('returns original file defensively when canvas 2d context is unavailable', async () => {
      const file = new File(['raw-bytes'], 'avatar.png', { type: 'image/png' });
      const blob = await resizeAvatarToBlob(file, 256);

      expect(blob).toBe(file);
    });

    it('center-crops to 256x256 and exports image/webp when canvas is supported', async () => {
      const drawImageMock = vi.fn();
      const webpBlob = new Blob(['webp-data'], { type: 'image/webp' });
      const createElementSpy = vi.spyOn(document, 'createElement');

      const mockCanvas = {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: drawImageMock }),
        toBlob: (cb: (b: Blob | null) => void, mime: string) => {
          cb(mime === 'image/webp' ? webpBlob : null);
        },
      } as unknown as HTMLCanvasElement;

      createElementSpy.mockImplementation((tagName: string) => {
        if (tagName === 'canvas') return mockCanvas;
        return document.createElementNS('http://www.w3.org/1999/xhtml', tagName);
      });

      const origCreateObjectUrl = URL.createObjectURL;
      const origRevokeObjectUrl = URL.revokeObjectURL;
      URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-src');
      URL.revokeObjectURL = vi.fn();

      const OriginalImage = globalThis.Image;
      class MockImage {
        width = 800;
        height = 400;
        naturalWidth = 800;
        naturalHeight = 400;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_val: string) {
          queueMicrotask(() => {
            this.onload?.();
          });
        }
      }
      globalThis.Image = MockImage as unknown as typeof Image;

      try {
        const file = new File(['img-bytes'], 'photo.jpg', { type: 'image/jpeg' });
        const result = await resizeAvatarToBlob(file, 256);

        expect(result).toBe(webpBlob);
        expect(mockCanvas.width).toBe(256);
        expect(mockCanvas.height).toBe(256);
        // Center crop from 800x400 -> sx = 200, sy = 0, sw = 400, sh = 400
        expect(drawImageMock).toHaveBeenCalledWith(
          expect.anything(),
          200,
          0,
          400,
          400,
          0,
          0,
          256,
          256
        );
      } finally {
        createElementSpy.mockRestore();
        URL.createObjectURL = origCreateObjectUrl;
        URL.revokeObjectURL = origRevokeObjectUrl;
        globalThis.Image = OriginalImage;
      }
    });

    it('falls back to image/jpeg when webp encoding returns null', async () => {
      const jpegBlob = new Blob(['jpeg-data'], { type: 'image/jpeg' });
      const createElementSpy = vi.spyOn(document, 'createElement');

      const mockCanvas = {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: vi.fn() }),
        toBlob: (cb: (b: Blob | null) => void, mime: string) => {
          cb(mime === 'image/jpeg' ? jpegBlob : null);
        },
      } as unknown as HTMLCanvasElement;

      createElementSpy.mockImplementation((tagName: string) => {
        if (tagName === 'canvas') return mockCanvas;
        return document.createElementNS('http://www.w3.org/1999/xhtml', tagName);
      });

      const origCreateObjectUrl = URL.createObjectURL;
      const origRevokeObjectUrl = URL.revokeObjectURL;
      URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-src');
      URL.revokeObjectURL = vi.fn();

      const OriginalImage = globalThis.Image;
      class MockImage {
        width = 300;
        height = 300;
        naturalWidth = 300;
        naturalHeight = 300;
        onload: (() => void) | null = null;
        set src(_val: string) {
          queueMicrotask(() => {
            this.onload?.();
          });
        }
      }
      globalThis.Image = MockImage as unknown as typeof Image;

      try {
        const file = new File(['img-bytes'], 'photo.png', { type: 'image/png' });
        const result = await resizeAvatarToBlob(file, 256);
        expect(result).toBe(jpegBlob);
      } finally {
        createElementSpy.mockRestore();
        URL.createObjectURL = origCreateObjectUrl;
        URL.revokeObjectURL = origRevokeObjectUrl;
        globalThis.Image = OriginalImage;
      }
    });
  });

  describe('uploadUserAvatar', () => {
    it('rejects invalid files before touching Supabase Storage', async () => {
      const invalidFile = new File(['gif'], 'anim.gif', { type: 'image/gif' });

      await expect(uploadUserAvatar('user-1', invalidFile)).rejects.toThrow(
        /formato no compatible/i
      );
      expect(mockUpload).not.toHaveBeenCalled();
    });

    it('throws when Supabase is not configured', async () => {
      mockIsConfigured = false;
      const file = new File(['png'], 'avatar.png', { type: 'image/png' });

      await expect(uploadUserAvatar('user-1', file)).rejects.toThrow(
        /supabase no está configurado/i
      );
    });

    it('uploads to avatars bucket with upsert and returns cache-busted publicUrl', async () => {
      const file = new File(['png-bytes'], 'avatar.png', { type: 'image/png' });

      const publicUrl = await uploadUserAvatar('user-1', file);

      expect(mockUpload).toHaveBeenCalledWith(
        'user-1/avatar.webp',
        expect.any(Blob),
        expect.objectContaining({
          upsert: true,
        })
      );
      expect(mockGetPublicUrl).toHaveBeenCalledWith('user-1/avatar.webp');
      expect(publicUrl).toMatch(
        /^https:\/\/proj\.supabase\.co\/storage\/v1\/object\/public\/avatars\/user-1\/avatar\.webp\?v=\d+$/
      );
    });

    it('throws when storage upload returns an error', async () => {
      mockUpload.mockResolvedValue({
        error: { message: 'Bucket limit exceeded' },
      });
      const file = new File(['png-bytes'], 'avatar.png', { type: 'image/png' });

      await expect(uploadUserAvatar('user-1', file)).rejects.toThrow(
        'Bucket limit exceeded'
      );
    });
  });
});
