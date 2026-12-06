import type { AchievementTier } from './gamification.interface';
import type { ProviderType } from './collection.interface';

/**
 * Estado persistido en base de datos para una relación de amistad.
 */
export type FriendshipStatus = 'pending' | 'accepted';

/**
 * Fila relacional en PostgreSQL para la tabla friendships (Supabase snake_case).
 */
export type FriendshipRow = {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
  created_at: string;
  updated_at: string;
};

/**
 * Entidad de dominio que representa una relación de amistad o solicitud entre dos usuarios.
 */
export interface Friendship {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: FriendshipStatus;
  createdAt: string;
  updatedAt: string;
}

/**
 * Estado derivado de la relación desde la perspectiva del usuario autenticado.
 */
export type RelationshipStatus =
  | 'none'
  | 'pending_sent'
  | 'pending_received'
  | 'accepted';

/**
 * Resumen público de un perfil de usuario devuelto por el buscador o asociado a un amigo.
 */
export interface UserSearchResult {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  equippedFrameId?: string | null;
  equippedTitleId?: string | null;
  equippedPresetAvatarId?: string | null;
}

/**
 * Relación de amistad enriquecida con el perfil del otro usuario y el estado direccional.
 */
export interface FriendRelation {
  friendship: Friendship;
  profile: UserSearchResult;
  relationshipStatus: Exclude<RelationshipStatus, 'none'>;
}

/**
 * Tipos de eventos soportados en el feed social cronológico.
 */
export type SocialFeedEventType =
  | 'item_added'
  | 'item_completed'
  | 'achievement_unlocked'
  | 'letterboxd_batch'
  | 'goodreads_batch';

/**
 * Origen de visibilidad del evento dentro del feed (bloque prioritario vs comunidad).
 */
export type SocialFeedAudience = 'self' | 'friend' | 'community';

/**
 * Ítem individual contenido dentro de un lote agrupado de Letterboxd.
 */
export interface SocialFeedBatchItem {
  id: string;
  title: string;
  subtitle?: string;
  releaseYear?: number;
  externalId?: string;
  coverUrl?: string;
  rating?: number;
  notes?: string;
  meta?: Record<string, string | number | boolean>;
  statusLabel: 'Completado' | 'Añadido';
  timestamp: string;
}

/**
 * Resumen agrupado de una importación masiva desde Letterboxd.
 */
export interface SocialFeedLetterboxdBatch {
  totalCount: number;
  items: SocialFeedBatchItem[];
}

/**
 * Evento normalizado del feed de actividad social estilo Letterboxd.
 */
export interface SocialFeedEvent {
  id: string;
  type: SocialFeedEventType;
  timestamp: string;
  author: UserSearchResult;
  audience?: SocialFeedAudience;
  collection?: {
    id: string;
    name: string;
    icon: string;
    accentColor: string;
    provider?: ProviderType;
  };
  item?: {
    id: string;
    title: string;
    subtitle?: string;
    releaseYear?: number;
    externalId?: string;
    coverUrl?: string;
    rating?: number;
    notes?: string;
    meta?: Record<string, string | number | boolean>;
  };
  batch?: SocialFeedLetterboxdBatch;
  achievement?: {
    id: string;
    title: string;
    description: string;
    icon: string;
    tier: AchievementTier;
  };
}

/**
 * Fila relacional en PostgreSQL para la tabla feed_likes (Supabase snake_case).
 */
export type FeedLikeRow = {
  id: string;
  target_event_id: string;
  target_owner_id: string;
  user_id: string;
  created_at: string;
};

/**
 * Entidad de dominio que representa un "Me gusta" sobre un evento del feed social.
 */
export interface FeedLike {
  id: string;
  targetEventId: string;
  targetOwnerId: string;
  userId: string;
  createdAt: string;
}

/**
 * Fila relacional en PostgreSQL para la tabla feed_comments (Supabase snake_case).
 */
export type FeedCommentRow = {
  id: string;
  target_event_id: string;
  target_owner_id: string;
  user_id: string;
  content: string;
  created_at: string;
};

/**
 * Entidad de dominio que representa un comentario corto sobre un evento del feed social.
 */
export interface FeedComment {
  id: string;
  targetEventId: string;
  targetOwnerId: string;
  userId: string;
  content: string;
  createdAt: string;
  author?: UserSearchResult;
}

/**
 * Resumen agrupado de interacciones (reacciones y comentarios) para una tarjeta del feed.
 */
export interface FeedEventInteractions {
  likeCount: number;
  likedByMe: boolean;
  comments: FeedComment[];
}

/**
 * Tipos de notificación social generados a partir de amistades, likes y comentarios.
 */
export type SocialNotificationType =
  | 'friend_request'
  | 'feed_like'
  | 'feed_comment';

/**
 * Notificación social normalizada para el Centro de Notificaciones de la cabecera.
 */
export interface SocialNotification {
  id: string;
  type: SocialNotificationType;
  actor: UserSearchResult;
  targetEventId?: string;
  targetLabel?: string;
  commentPreview?: string;
  createdAt: string;
  isUnread: boolean;
}
