import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockUpload = vi.fn();
const mockGetPublicUrl = vi.fn();
const mockRemove = vi.fn();
const mockStorageFrom = vi.fn((bucket: string) => {
  void bucket;
  return {
    upload: mockUpload,
    getPublicUrl: mockGetPublicUrl,
    remove: mockRemove,
  };
});

const mockCompressImageFile = vi.fn();
const mockBlobToDataUrl = vi.fn();

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    storage: {
      from: (bucket: string) => mockStorageFrom(bucket),
    },
  },
}));

vi.mock('@/utils/imageCompressor', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/utils/imageCompressor')>();
  return {
    ...actual,
    compressImageFile: (...args: unknown[]) => mockCompressImageFile(...args),
    blobToDataUrl: (...args: unknown[]) => mockBlobToDataUrl(...args),
  };
});

import {
  buildCoverStoragePath,
  COVERS_BUCKET_NAME,
  deleteCoverFromStorage,
  extractCoverStoragePath,
  MAX_COVER_DIMENSION,
  uploadCoverImage,
} from './coverUploadService';

describe('coverUploadService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const compressedBlob = new Blob(['webp-bytes'], { type: 'image/webp' });
    mockCompressImageFile.mockResolvedValue(compressedBlob);
    mockBlobToDataUrl.mockResolvedValue('data:image/webp;base64,d2VicC1ieXRlcw==');
    mockUpload.mockResolvedValue({ error: null });
    mockGetPublicUrl.mockReturnValue({
      data: {
        publicUrl:
          'https://proj.supabase.co/storage/v1/object/public/covers/user-123/item-9-1700000000.webp',
      },
    });
    mockRemove.mockResolvedValue({ error: null });
  });

  describe('buildCoverStoragePath', () => {
    it('builds valid ${userId}/${itemId}-${timestamp}.webp storage path', () => {
      expect(buildCoverStoragePath('user-123', 'item_9', 1700000000)).toBe(
        'user-123/item_9-1700000000.webp'
      );
    });

    it('rejects path traversal or invalid characters in userId or itemId', () => {
      expect(() =>
        buildCoverStoragePath('../other-user', 'item-1', 1700000000)
      ).toThrow(/Identificador de usuario inválido/);
      expect(() =>
        buildCoverStoragePath('user/nested', 'item-1', 1700000000)
      ).toThrow(/Identificador de usuario inválido/);
      expect(() =>
        buildCoverStoragePath('user-1', '../secret', 1700000000)
      ).toThrow(/Identificador de ítem inválido/);
    });
  });

  describe('extractCoverStoragePath', () => {
    it('extracts storage path from covers bucket public URLs and ignores external/data URLs', () => {
      expect(
        extractCoverStoragePath(
          'https://proj.supabase.co/storage/v1/object/public/covers/user-1/item-2-1700.webp?v=1'
        )
      ).toBe('user-1/item-2-1700.webp');

      expect(
        extractCoverStoragePath('data:image/webp;base64,AAAA')
      ).toBeNull();
      expect(
        extractCoverStoragePath('https://image.tmdb.org/t/p/w500/poster.jpg')
      ).toBeNull();
      expect(
        extractCoverStoragePath(
          'https://proj.supabase.co/storage/v1/object/public/avatars/user-1/avatar.webp'
        )
      ).toBeNull();
    });
  });

  describe('uploadCoverImage', () => {
    it('compresses to WebP (max 800px) and uploads to covers bucket when session is active', async () => {
      const file = new File(['img-content'], 'cover.png', { type: 'image/png' });

      const result = await uploadCoverImage(file, {
        itemId: 'item-9',
        userId: 'user-123',
        timestamp: 1700000000,
      });

      expect(mockCompressImageFile).toHaveBeenCalledWith(file, {
        maxDimension: MAX_COVER_DIMENSION,
        quality: 0.8,
        maxRawBytes: 3 * 1024 * 1024,
      });
      expect(mockStorageFrom).toHaveBeenCalledWith(COVERS_BUCKET_NAME);
      expect(mockUpload).toHaveBeenCalledWith(
        'user-123/item-9-1700000000.webp',
        expect.any(Blob),
        {
          upsert: true,
          contentType: 'image/webp',
        }
      );
      expect(mockBlobToDataUrl).not.toHaveBeenCalled();
      expect(result).toBe(
        'https://proj.supabase.co/storage/v1/object/public/covers/user-123/item-9-1700000000.webp'
      );
    });

    it('falls back to Base64 WebP Data URL in guest mode without calling Storage', async () => {
      const file = new File(['img-content'], 'cover.jpg', {
        type: 'image/jpeg',
      });

      const result = await uploadCoverImage(file, {
        itemId: 'item-guest-1',
        userId: null,
      });

      expect(mockStorageFrom).not.toHaveBeenCalled();
      expect(mockBlobToDataUrl).toHaveBeenCalledTimes(1);
      expect(result).toBe('data:image/webp;base64,d2VicC1ieXRlcw==');
    });

    it('rejects unsupported file formats before compressing or uploading', async () => {
      const badFile = new File(['<svg></svg>'], 'bad.svg', {
        type: 'image/svg+xml',
      });

      await expect(
        uploadCoverImage(badFile, {
          itemId: 'item-1',
          userId: 'user-123',
        })
      ).rejects.toThrow(/Formato no compatible/);
      expect(mockCompressImageFile).not.toHaveBeenCalled();
      expect(mockUpload).not.toHaveBeenCalled();
    });
  });

  describe('deleteCoverFromStorage', () => {
    it('deletes owned cover from covers bucket and blocks cross-user paths', async () => {
      const ownedUrl =
        'https://proj.supabase.co/storage/v1/object/public/covers/user-123/item-9-1700000000.webp';

      const deleted = await deleteCoverFromStorage(ownedUrl, 'user-123');
      expect(deleted).toBe(true);
      expect(mockStorageFrom).toHaveBeenCalledWith(COVERS_BUCKET_NAME);
      expect(mockRemove).toHaveBeenCalledWith([
        'user-123/item-9-1700000000.webp',
      ]);

      vi.clearAllMocks();
      const blocked = await deleteCoverFromStorage(ownedUrl, 'other-user');
      expect(blocked).toBe(false);
      expect(mockRemove).not.toHaveBeenCalled();
    });
  });
});
