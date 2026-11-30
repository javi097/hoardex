import { describe, expect, it } from 'vitest';
import {
  COMMENT_MAX_LENGTH,
  buildFallbackAuthorProfile,
  groupFeedInteractions,
  mapFeedCommentRowToFeedComment,
  mapFeedLikeRowToFeedLike,
  validateCommentContent,
} from './interactions';
import type {
  FeedComment,
  FeedCommentRow,
  FeedLike,
  FeedLikeRow,
  UserSearchResult,
} from '@/interfaces/social.interface';

const ALICE: UserSearchResult = {
  id: 'user-alice',
  username: 'alice',
  displayName: 'Alice',
  avatarUrl: 'https://example.com/alice.png',
  bio: 'Coleccionista retro',
};

const BOB: UserSearchResult = {
  id: 'user-bob',
  username: 'bob',
  displayName: 'Bob',
  avatarUrl: null,
  bio: null,
};

describe('interactions pure core', () => {
  describe('mappers', () => {
    it('mapea FeedLikeRow a FeedLike correctamente', () => {
      const row: FeedLikeRow = {
        id: 'like-1',
        target_event_id: 'item:123',
        target_owner_id: 'user-alice',
        user_id: 'user-bob',
        created_at: '2026-11-30T10:00:00Z',
      };

      expect(mapFeedLikeRowToFeedLike(row)).toEqual({
        id: 'like-1',
        targetEventId: 'item:123',
        targetOwnerId: 'user-alice',
        userId: 'user-bob',
        createdAt: '2026-11-30T10:00:00Z',
      });
    });

    it('mapea FeedCommentRow a FeedComment con y sin autor', () => {
      const row: FeedCommentRow = {
        id: 'comment-1',
        target_event_id: 'item:123',
        target_owner_id: 'user-alice',
        user_id: 'user-bob',
        content: '¡Gran adquisición!',
        created_at: '2026-11-30T10:05:00Z',
      };

      expect(mapFeedCommentRowToFeedComment(row)).toEqual({
        id: 'comment-1',
        targetEventId: 'item:123',
        targetOwnerId: 'user-alice',
        userId: 'user-bob',
        content: '¡Gran adquisición!',
        createdAt: '2026-11-30T10:05:00Z',
      });

      expect(mapFeedCommentRowToFeedComment(row, BOB)).toEqual({
        id: 'comment-1',
        targetEventId: 'item:123',
        targetOwnerId: 'user-alice',
        userId: 'user-bob',
        content: '¡Gran adquisición!',
        createdAt: '2026-11-30T10:05:00Z',
        author: BOB,
      });
    });
  });

  describe('validateCommentContent', () => {
    it('rechaza cadenas vacías o solo con espacios', () => {
      expect(validateCommentContent('')).toEqual({
        valid: false,
        trimmed: '',
        length: 0,
        error: 'Escribe un comentario antes de publicar.',
      });

      expect(validateCommentContent('   \n\t  ')).toEqual({
        valid: false,
        trimmed: '',
        length: 0,
        error: 'Escribe un comentario antes de publicar.',
      });
    });

    it('acepta comentarios de 1 a 280 caracteres tras trim()', () => {
      expect(validateCommentContent('  a  ')).toEqual({
        valid: true,
        trimmed: 'a',
        length: 1,
      });

      const exact280 = 'x'.repeat(COMMENT_MAX_LENGTH);
      expect(validateCommentContent(`  ${exact280}  `)).toEqual({
        valid: true,
        trimmed: exact280,
        length: 280,
      });
    });

    it('rechaza comentarios que superan 280 caracteres tras trim()', () => {
      const tooLong = 'x'.repeat(COMMENT_MAX_LENGTH + 1);
      const result = validateCommentContent(tooLong);

      expect(result.valid).toBe(false);
      expect(result.length).toBe(281);
      expect(result.error).toContain('280');
    });
  });

  describe('groupFeedInteractions', () => {
    it('inicializa todos los eventIds visibles incluso sin likes ni comentarios', () => {
      const grouped = groupFeedInteractions({
        eventIds: ['item:1', 'achievement:user-alice:first_item'],
        likes: [],
        comments: [],
        profilesById: {},
        currentUserId: 'user-bob',
      });

      expect(grouped).toEqual({
        'item:1': { likeCount: 0, likedByMe: false, comments: [] },
        'achievement:user-alice:first_item': {
          likeCount: 0,
          likedByMe: false,
          comments: [],
        },
      });
    });

    it('deduplica likes repetidos del mismo usuario en un mismo evento y calcula likedByMe', () => {
      const likes: FeedLike[] = [
        {
          id: 'l1',
          targetEventId: 'item:1',
          targetOwnerId: 'user-alice',
          userId: 'user-bob',
          createdAt: '2026-11-30T10:00:00Z',
        },
        {
          id: 'l2',
          targetEventId: 'item:1',
          targetOwnerId: 'user-alice',
          userId: 'user-bob',
          createdAt: '2026-11-30T10:01:00Z',
        },
        {
          id: 'l3',
          targetEventId: 'item:1',
          targetOwnerId: 'user-alice',
          userId: 'user-alice',
          createdAt: '2026-11-30T10:02:00Z',
        },
        {
          id: 'l4',
          targetEventId: 'item:other',
          targetOwnerId: 'user-alice',
          userId: 'user-bob',
          createdAt: '2026-11-30T10:03:00Z',
        },
      ];

      const grouped = groupFeedInteractions({
        eventIds: ['item:1', 'item:2'],
        likes,
        comments: [],
        profilesById: { 'user-alice': ALICE, 'user-bob': BOB },
        currentUserId: 'user-bob',
      });

      expect(grouped['item:1']).toEqual({
        likeCount: 2,
        likedByMe: true,
        comments: [],
      });
      expect(grouped['item:2']).toEqual({
        likeCount: 0,
        likedByMe: false,
        comments: [],
      });
      expect(grouped['item:other']).toBeUndefined();
    });

    it('ordena los comentarios cronológicamente de forma ascendente y aplica fallback si falta perfil', () => {
      const comments: FeedComment[] = [
        {
          id: 'c2',
          targetEventId: 'item:1',
          targetOwnerId: 'user-alice',
          userId: 'user-unknown',
          content: 'Segundo comentario',
          createdAt: '2026-11-30T12:00:00Z',
        },
        {
          id: 'c1',
          targetEventId: 'item:1',
          targetOwnerId: 'user-alice',
          userId: 'user-bob',
          content: 'Primer comentario',
          createdAt: '2026-11-30T11:00:00Z',
        },
      ];

      const grouped = groupFeedInteractions({
        eventIds: ['item:1'],
        likes: [],
        comments,
        profilesById: { 'user-bob': BOB },
        currentUserId: null,
      });

      expect(grouped['item:1'].comments).toHaveLength(2);
      expect(grouped['item:1'].comments[0].id).toBe('c1');
      expect(grouped['item:1'].comments[0].author).toEqual(BOB);

      expect(grouped['item:1'].comments[1].id).toBe('c2');
      expect(grouped['item:1'].comments[1].author).toEqual(
        buildFallbackAuthorProfile('user-unknown')
      );
    });
  });
});
