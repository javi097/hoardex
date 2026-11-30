import type {
  FeedComment,
  FeedCommentRow,
  FeedEventInteractions,
  FeedLike,
  FeedLikeRow,
  UserSearchResult,
} from '@/interfaces/social.interface';

export const COMMENT_MAX_LENGTH = 280;

export interface CommentValidationResult {
  valid: boolean;
  trimmed: string;
  length: number;
  error?: string;
}

/**
 * Convierte una fila de PostgreSQL (feed_likes) en la entidad de dominio FeedLike.
 */
export function mapFeedLikeRowToFeedLike(row: FeedLikeRow): FeedLike {
  return {
    id: row.id,
    targetEventId: row.target_event_id,
    targetOwnerId: row.target_owner_id,
    userId: row.user_id,
    createdAt: row.created_at,
  };
}

/**
 * Convierte una fila de PostgreSQL (feed_comments) en la entidad de dominio FeedComment.
 */
export function mapFeedCommentRowToFeedComment(
  row: FeedCommentRow,
  author?: UserSearchResult
): FeedComment {
  return {
    id: row.id,
    targetEventId: row.target_event_id,
    targetOwnerId: row.target_owner_id,
    userId: row.user_id,
    content: row.content,
    createdAt: row.created_at,
    ...(author ? { author } : {}),
  };
}

/**
 * Genera un perfil de respaldo seguro cuando el autor de un comentario aún no está resuelto.
 */
export function buildFallbackAuthorProfile(userId: string): UserSearchResult {
  return {
    id: userId,
    username: 'coleccionista',
    displayName: 'Coleccionista',
    avatarUrl: null,
    bio: null,
  };
}

/**
 * Valida de forma pura el contenido de un comentario corto (1..280 caracteres tras trim).
 */
export function validateCommentContent(
  content: string
): CommentValidationResult {
  const trimmed = content.trim();
  const length = trimmed.length;

  if (length === 0) {
    return {
      valid: false,
      trimmed,
      length: 0,
      error: 'Escribe un comentario antes de publicar.',
    };
  }

  if (length > COMMENT_MAX_LENGTH) {
    return {
      valid: false,
      trimmed,
      length,
      error: `El comentario no puede superar los ${COMMENT_MAX_LENGTH} caracteres.`,
    };
  }

  return {
    valid: true,
    trimmed,
    length,
  };
}

export interface GroupFeedInteractionsParams {
  eventIds: string[];
  likes: FeedLike[];
  comments: FeedComment[];
  profilesById: Record<string, UserSearchResult>;
  currentUserId: string | null;
}

/**
 * Agrupa de forma pura e inmutable likes y comentarios por cada eventId visible,
 * deduplicando likes por usuario y ordenando comentarios cronológicamente de forma ascendente.
 */
export function groupFeedInteractions({
  eventIds,
  likes,
  comments,
  profilesById,
  currentUserId,
}: GroupFeedInteractionsParams): Record<string, FeedEventInteractions> {
  const grouped: Record<string, FeedEventInteractions> = {};
  const seenLikeUsersByEvent = new Map<string, Set<string>>();

  for (const eventId of eventIds) {
    if (!grouped[eventId]) {
      grouped[eventId] = {
        likeCount: 0,
        likedByMe: false,
        comments: [],
      };
      seenLikeUsersByEvent.set(eventId, new Set<string>());
    }
  }

  for (const like of likes) {
    const bucket = grouped[like.targetEventId];
    const seenUsers = seenLikeUsersByEvent.get(like.targetEventId);
    if (!bucket || !seenUsers) continue;

    if (seenUsers.has(like.userId)) continue;
    seenUsers.add(like.userId);

    bucket.likeCount += 1;
    if (currentUserId !== null && like.userId === currentUserId) {
      bucket.likedByMe = true;
    }
  }

  for (const comment of comments) {
    const bucket = grouped[comment.targetEventId];
    if (!bucket) continue;

    const resolvedAuthor =
      profilesById[comment.userId] ??
      comment.author ??
      buildFallbackAuthorProfile(comment.userId);

    bucket.comments.push({
      ...comment,
      author: resolvedAuthor,
    });
  }

  for (const eventId of Object.keys(grouped)) {
    grouped[eventId].comments.sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt)
    );
  }

  return grouped;
}
