import type { Collection, ProviderType } from './collection.interface';

export interface SavedItem {
  id: string;
  externalId?: string;
  title: string;
  subtitle?: string;
  releaseYear?: number;
  coverUrl?: string;
  fallbackCoverUrl?: string;
  provider: ProviderType;
  subcollection: string;
  sourceCollectionName?: string;
  sourceOwnerUsername?: string;
  sourceOwnerName?: string;
  meta: Record<string, string | number | boolean>;
  savedAt: string;
  updatedAt: string;
}

export interface SavedCollectionConfig {
  color: string;
  icon: string;
  updatedAt: string;
}

export interface SaveItemInput {
  externalId?: string;
  title: string;
  subtitle?: string;
  releaseYear?: number;
  coverUrl?: string;
  fallbackCoverUrl?: string;
  provider?: ProviderType;
  sourceCollectionName?: string;
  itemCategoryHint?: string;
  sourceOwnerUsername?: string;
  sourceOwnerName?: string;
  meta?: Record<string, string | number | boolean>;
  now?: string;
}

export interface SaveItemResult {
  savedItem: SavedItem;
  alreadyExisted: boolean;
}

export type CompatibleCollectionMatch = Pick<
  Collection,
  'id' | 'name' | 'provider' | 'icon'
>;
