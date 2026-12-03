import type { Collection, CollectionStatus } from './collection.interface';
import type { Item } from './item.interface';
import type {
  StreakInfo,
  UnlockedAchievement,
  XpEvent,
} from './gamification.interface';
import type { ProfileRow } from './user.interface';
import type {
  FeedCommentRow,
  FeedLikeRow,
  FriendshipRow,
} from './social.interface';

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';

export type SavedItemRow = {
  id: string;
  user_id: string;
  external_id: string | null;
  title: string;
  subtitle: string | null;
  release_year: number | null;
  cover_url: string | null;
  fallback_cover_url: string | null;
  provider: string;
  subcollection: string;
  source_collection_name: string | null;
  source_owner_username: string | null;
  source_owner_name: string | null;
  meta: Record<string, string | number | boolean>;
  saved_at: string;
  updated_at: string;
};

/**
 * Fila relacional en PostgreSQL para colecciones (Supabase snake_case).
 */
export type CollectionRow = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  icon: string;
  accent_color: string;
  provider: string;
  statuses: CollectionStatus[];
  is_public?: boolean;
  created_at: string;
  updated_at: string;
};

/**
 * Fila relacional en PostgreSQL para ítems catalogados (Supabase snake_case).
 */
export type ItemRow = {
  id: string;
  user_id: string;
  collection_id: string;
  title: string;
  subtitle: string | null;
  release_year: number | null;
  cover_url: string | null;
  status_id: string;
  rating: number | null;
  notes: string | null;
  meta: Record<string, unknown>;
  xp_awarded: boolean;
  review_xp_awarded: boolean;
  created_at: string;
  updated_at: string;
};

/**
 * Fila relacional en PostgreSQL para el estado consolidado de gamificación (Supabase snake_case).
 */
export type GamificationStateRow = {
  user_id: string;
  total_xp: number;
  streak: StreakInfo;
  unlocked_achievements: UnlockedAchievement[];
  claimed_challenge_ids: string[];
  rewarded_collection_ids: string[];
  xp_history: XpEvent[];
  equipped_frame_id?: string | null;
  equipped_title_id?: string | null;
  equipped_preset_avatar_id?: string | null;
  updated_at: string;
};

/**
 * Esquema de base de datos tipado para SupabaseClient<Database>.
 */
export interface Database {
  public: {
    Tables: {
      collections: {
        Row: CollectionRow;
        Insert: CollectionRow;
        Update: Partial<CollectionRow>;
        Relationships: [];
      };
      items: {
        Row: ItemRow;
        Insert: ItemRow;
        Update: Partial<ItemRow>;
        Relationships: [];
      };
      gamification_state: {
        Row: GamificationStateRow;
        Insert: GamificationStateRow;
        Update: Partial<GamificationStateRow>;
        Relationships: [];
      };
      profiles: {
        Row: ProfileRow;
        Insert: ProfileRow;
        Update: Partial<ProfileRow>;
        Relationships: [];
      };
      friendships: {
        Row: FriendshipRow;
        Insert: Omit<
          FriendshipRow,
          'id' | 'status' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          status?: FriendshipRow['status'];
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<FriendshipRow>;
        Relationships: [];
      };
      feed_likes: {
        Row: FeedLikeRow;
        Insert: Omit<FeedLikeRow, 'id' | 'created_at'> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<FeedLikeRow>;
        Relationships: [];
      };
      feed_comments: {
        Row: FeedCommentRow;
        Insert: Omit<FeedCommentRow, 'id' | 'created_at'> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<FeedCommentRow>;
        Relationships: [];
      };
      saved_items: {
        Row: SavedItemRow;
        Insert: SavedItemRow;
        Update: Partial<SavedItemRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
  };
}

/**
 * Estado completo de gamificación desacoplado de Zustand para conciliación y copias de seguridad.
 */
export interface PersistedGamificationData {
  totalXp: number;
  streak: StreakInfo;
  unlockedAchievements: UnlockedAchievement[];
  claimedChallengeIds: string[];
  rewardedCollectionIds: string[];
  xpHistory: XpEvent[];
  equippedFrameId?: string;
  equippedTitleId?: string;
  equippedPresetAvatarId?: string | null;
}

/**
 * Formato oficial versionado de respaldo local JSON de Hoardex.
 */
export interface HoardexBackup {
  version: 1;
  exportedAt: string;
  collections: Collection[];
  items: Item[];
  gamification: PersistedGamificationData;
}
