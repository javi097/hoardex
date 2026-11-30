import type {
  Friendship,
  FriendshipRow,
  RelationshipStatus,
} from '@/interfaces/social.interface';

/**
 * Mapea una fila PostgREST de friendships a la entidad de dominio Friendship.
 */
export function mapFriendshipRowToFriendship(row: FriendshipRow): Friendship {
  return {
    id: row.id,
    requesterId: row.requester_id,
    addresseeId: row.addressee_id,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Mapea una entidad parcial Friendship a la fila FriendshipRow para Supabase.
 */
export function mapFriendshipToRow(
  friendship: Partial<Friendship> & {
    requesterId: string;
    addresseeId: string;
  }
): Partial<FriendshipRow> {
  const row: Partial<FriendshipRow> = {
    requester_id: friendship.requesterId,
    addressee_id: friendship.addresseeId,
  };

  if (friendship.id !== undefined) row.id = friendship.id;
  if (friendship.status !== undefined) row.status = friendship.status;
  if (friendship.createdAt !== undefined) row.created_at = friendship.createdAt;
  if (friendship.updatedAt !== undefined) row.updated_at = friendship.updatedAt;

  return row;
}

/**
 * Deriva de forma pura el estado de la relación entre currentUserId y targetUserId.
 */
export function getRelationshipStatus(
  friendships: Friendship[],
  currentUserId: string,
  targetUserId: string
): { status: RelationshipStatus; friendshipId?: string } {
  if (!currentUserId || !targetUserId || currentUserId === targetUserId) {
    return { status: 'none' };
  }

  const match = friendships.find(
    (f) =>
      (f.requesterId === currentUserId && f.addresseeId === targetUserId) ||
      (f.requesterId === targetUserId && f.addresseeId === currentUserId)
  );

  if (!match) {
    return { status: 'none' };
  }

  if (match.status === 'accepted') {
    return { status: 'accepted', friendshipId: match.id };
  }

  if (match.requesterId === currentUserId) {
    return { status: 'pending_sent', friendshipId: match.id };
  }

  return { status: 'pending_received', friendshipId: match.id };
}

/**
 * Devuelve los IDs únicos de los amigos aceptados del usuario actual.
 */
export function getAcceptedFriendIds(
  friendships: Friendship[],
  currentUserId: string
): string[] {
  if (!currentUserId) return [];

  const ids = new Set<string>();
  for (const f of friendships) {
    if (f.status !== 'accepted') continue;
    if (f.requesterId === currentUserId) {
      ids.add(f.addresseeId);
    } else if (f.addresseeId === currentUserId) {
      ids.add(f.requesterId);
    }
  }

  return Array.from(ids);
}

/**
 * Devuelve las solicitudes de amistad recibidas que siguen pendientes de respuesta.
 */
export function getPendingReceivedRequests(
  friendships: Friendship[],
  currentUserId: string
): Friendship[] {
  if (!currentUserId) return [];
  return friendships.filter(
    (f) => f.status === 'pending' && f.addresseeId === currentUserId
  );
}

/**
 * Devuelve las solicitudes de amistad enviadas por el usuario que siguen pendientes.
 */
export function getPendingSentRequests(
  friendships: Friendship[],
  currentUserId: string
): Friendship[] {
  if (!currentUserId) return [];
  return friendships.filter(
    (f) => f.status === 'pending' && f.requesterId === currentUserId
  );
}
