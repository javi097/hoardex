# Plan Técnico y de Arquitectura — Spec 009
**Buscador de Usuarios, Sistema de Amistades y Feed de Actividad estilo Letterboxd**

---

## 1. Archivos y Responsabilidades

### Contratos e Interfaces (`src/interfaces/`)
- **`src/interfaces/social.interface.ts` (Nuevo):**
  - `FriendshipStatus = 'pending' | 'accepted'`.
  - `FriendshipRow`: fila relacional en PostgreSQL (`id`, `requester_id`, `addressee_id`, `status`, `created_at`, `updated_at`).
  - `Friendship`: entidad de dominio (`id`, `requesterId`, `addresseeId`, `status`, `createdAt`, `updatedAt`).
  - `RelationshipStatus = 'none' | 'pending_sent' | 'pending_received' | 'accepted'`.
  - `UserSearchResult`: perfil público resumido (`id`, `username`, `displayName`, `avatarUrl`, `bio`).
  - `FriendRelation`: amistad enriquecida con el `Profile` del otro usuario y su `RelationshipStatus`.
  - `SocialFeedEventType = 'item_added' | 'item_completed' | 'achievement_unlocked'`.
  - `SocialFeedEvent`: evento normalizado del feed cronológico con datos del autor (`author: UserSearchResult`), tipo, marca temporal (`timestamp`), metadatos de colección/ítem (si aplica) o logro (si aplica).
- **`src/interfaces/sync.interface.ts` (Modificado):**
  - Añadir la definición tipada de la tabla `friendships` (`Row`, `Insert`, `Update`) dentro de `Database['public']['Tables']` para eliminar cualquier necesidad de `any` en consultas de Supabase.

### Esquema y Migración SQL (`supabase/`)
- **`supabase/schema.sql` (Modificado):**
  - Crear tabla `public.friendships` con restricción `CHECK (requester_id <> addressee_id)` y `CHECK (status IN ('pending', 'accepted'))`.
  - Crear índice único funcional `idx_friendships_unique_pair` sobre `(least(requester_id, addressee_id), greatest(requester_id, addressee_id))`.
  - Crear índices auxiliares sobre `requester_id`, `addressee_id` y `status`.
  - Configurar permisos explícitos `GRANT SELECT, INSERT, UPDATE, DELETE ON public.friendships TO authenticated;`.
  - Habilitar RLS y crear políticas estrictas para `SELECT`, `INSERT`, `UPDATE` y `DELETE` según `RF-01.5`.

### Dominio Social (`src/features/social/`)
- **`src/features/social/core/friendships.ts` & `friendships.test.ts` (Nuevos):**
  - Mappers puros `mapFriendshipRowToFriendship(row)` y `mapFriendshipToRow(friendship)`.
  - Función pura `getRelationshipStatus(friendships, currentUserId, targetUserId)`.
  - Funciones puras de clasificación: `getAcceptedFriendIds`, `getPendingReceivedRequests`, `getPendingSentRequests`.
- **`src/features/social/core/feed.ts` & `feed.test.ts` (Nuevos):**
  - Constructor puro `buildSocialFeed(params)` que transforma los datos públicos de amigos aceptados (perfiles, colecciones públicas, ítems y logros) en `SocialFeedEvent[]` ordenados descendentemente por `timestamp` y acotados a `limit = 30`.
- **`src/features/social/store/social.store.ts` & `social.store.test.ts` (Nuevos):**
  - Store Zustand ligero para mantener sincronizado el listado de `friendships`, `friendProfiles`, `feedEvents` y `isLoading` (útil para compartir el contador de solicitudes pendientes entre `Header` y `SocialPage`).
- **`src/features/social/hooks/useFriendships.ts` & `useFriendships.test.ts` (Nuevos):**
  - Hook para cargar amistades del usuario autenticado, buscar usuarios públicos (`searchUsers(query)`), enviar solicitudes (`sendFriendRequest(targetId)`), aceptar (`acceptFriendRequest(friendshipId)`), rechazar/cancelar/eliminar (`removeFriendship(friendshipId)`).
- **`src/features/social/hooks/useSocialFeed.ts` & `useSocialFeed.test.ts` (Nuevos):**
  - Hook que consulta en Supabase los perfiles públicos de los amigos aceptados, sus colecciones (`is_public = true`), sus ítems y su estado público de gamificación (`unlocked_achievements`), invocando `buildSocialFeed` con `limit = 30`.
- **`src/features/social/components/UserSearchPanel.tsx` & `UserSearchPanel.test.tsx` (Nuevos):**
  - Buscador reactivo con debounce o envío controlado por `@username` / `displayName`, tarjetas de resultado con `<UserAvatar />` y botones contextuales según `RelationshipStatus`.
- **`src/features/social/components/FriendsManagementPanel.tsx` & `FriendsManagementPanel.test.tsx` (Nuevos):**
  - Listado de solicitudes recibidas pendientes (Aceptar/Rechazar), solicitudes enviadas (Cancelar) y lista de amigos aceptados (enlace a `/u/:username` y eliminar amistad con `ConfirmDialog`).
- **`src/features/social/components/SocialFeedCard.tsx` & `SocialFeedCard.test.tsx` (Nuevos):**
  - Tarjeta accesible estilo Letterboxd para cada `SocialFeedEvent`: autor enlazado a `/u/:username`, acción, portada `<CoverImage />` o insignia de logro, colección con acento, `<StarRating readonly />`, reseña/nota y fecha legible.

### Navegación, Páginas y Rutas (`src/components/custom/`, `src/pages/`, `src/App.tsx`)
- **`src/components/custom/Header.tsx` & `Header.test.tsx` (Modificados):**
  - Añadir enlace accesible *"Social"* (`to="/social"`) con icono `Users` y badge numérico de solicitudes recibidas pendientes cuando sea `> 0`.
- **`src/pages/SocialPage.tsx` & `SocialPage.test.tsx` (Nuevos):**
  - Página `/social`: pantalla amigable en modo invitado/sin conexión, pestañas o secciones accesibles para **Actividad (Feed)**, **Amigos y Solicitudes** y **Buscar coleccionistas**.
- **`src/App.tsx` (Modificado):**
  - Montar `useFriendships()` (cuando hay sesión) o mantener la carga de pendientes para el badge en `Header` y registrar `<Route path="/social" element={<SocialPage />} />`.

---

## 2. Funciones Puras de Lógica

### `src/features/social/core/friendships.ts`
```typescript
export function mapFriendshipRowToFriendship(row: FriendshipRow): Friendship;

export function mapFriendshipToRow(
  friendship: Partial<Friendship> & { requesterId: string; addresseeId: string }
): Partial<FriendshipRow>;

export function getRelationshipStatus(
  friendships: Friendship[],
  currentUserId: string,
  targetUserId: string
): { status: RelationshipStatus; friendshipId?: string };

export function getAcceptedFriendIds(
  friendships: Friendship[],
  currentUserId: string
): string[];

export function getPendingReceivedRequests(
  friendships: Friendship[],
  currentUserId: string
): Friendship[];

export function getPendingSentRequests(
  friendships: Friendship[],
  currentUserId: string
): Friendship[];
```

### `src/features/social/core/feed.ts`
```typescript
export interface FriendPublicActivityInput {
  profile: UserSearchResult;
  collections: Collection[];
  items: Item[];
  unlockedAchievements: UnlockedAchievement[];
}

export interface BuildSocialFeedParams {
  friendsActivity: FriendPublicActivityInput[];
  achievementCatalog: Achievement[];
  limit?: number; // por defecto 30
}

export function buildSocialFeed(params: BuildSocialFeedParams): SocialFeedEvent[];
```
Reglas puras dentro de `buildSocialFeed`:
1. Para cada amigo en `friendsActivity`:
   - Filtra colecciones públicas (`c.isPublic !== false`) y construye un `Map<collectionId, Collection>`.
   - Para cada ítem en `items`: si su `collectionId` no está en el mapa de colecciones públicas, se descarta (aislamiento estricto de colecciones privadas e ítems huérfanos).
   - Genera **un único evento** por ítem público:
     - Si `item.xpAwarded === true`: `type = 'item_completed'`, `timestamp = item.updatedAt`.
     - En caso contrario: `type = 'item_added'`, `timestamp = item.createdAt`.
   - Para cada logro en `unlockedAchievements`: busca la definición en `achievementCatalog` y genera evento `type = 'achievement_unlocked'` con `timestamp = unlocked.unlockedAt`.
2. Ordena todos los eventos descendentemente por `timestamp` (`Date.parse(b.timestamp) - Date.parse(a.timestamp)`).
3. Corta el resultado con `.slice(0, limit)` (`limit = 30` por defecto).

---

## 3. Algoritmo y Flujo de Datos

1. **Carga de relaciones (`useFriendships`):**
   - Si `!user || !isSupabaseConfigured`, limpia `useSocialStore` y no realiza llamadas remotas.
   - Consulta `supabase.from('friendships').select('*').or(\`requester_id.eq.${user.id},addressee_id.eq.${user.id}\`)`.
   - Extrae los IDs de las contrapartes y consulta sus filas en `public.profiles` para hidratar `friendProfiles` en `useSocialStore`.
2. **Búsqueda de usuarios (`searchUsers(query)`):**
   - Normaliza `query.trim()`. Si está vacío, devuelve `[]` sin consultar.
   - Consulta `public.profiles` con `is_public = true`, `neq('id', user.id)` y `or(\`username.ilike.%${sanitized}%,display_name.ilike.%${sanitized}%\`)` limitado a 20 resultados.
3. **Mutaciones de amistad:**
   - **Enviar solicitud:** inserta `{ requester_id: user.id, addressee_id: targetId, status: 'pending' }`. Si Postgres devuelve `23505` (solicitud cruzada simultánea `CL-01`), recarga relaciones y notifica con `toast.info`.
   - **Aceptar solicitud:** actualiza `status = 'accepted'` y `updated_at = now` filtrando por `id` y `addressee_id = user.id`.
   - **Rechazar / Cancelar / Eliminar:** ejecuta `delete` por `id` sobre `friendships` (permitiendo futuras solicitudes según `CL-04`).
4. **Carga del feed social (`useSocialFeed`):**
   - Obtiene `friendIds = getAcceptedFriendIds(friendships, user.id)`.
   - Si `friendIds.length === 0`, devuelve `[]`.
   - Consulta en paralelo `profiles` (`is_public = true`), `collections` (`is_public = true`), `items` y `gamification_state` (`user_id, unlocked_achievements`) filtrando por `.in('user_id', friendIds)`.
   - Agrupa por `user_id` y llama a `buildSocialFeed({ friendsActivity, achievementCatalog: ACHIEVEMENTS, limit: 30 })`.

---

## 4. Integración de Interfaz

- **`Header.tsx`:** Añade junto al botón *Wrapped* un enlace compacto y accesible hacia `/social` con icono `Users`, etiqueta *"Social"* (visible en `sm:` o `aria-label` en móvil) y un badge rojo/primario con el recuento de solicitudes pendientes recibidas cuando el usuario está autenticado y `pendingReceivedCount > 0`.
- **`SocialPage.tsx` (`/social`):**
  - Mantiene el layout estándar `<Header />` + `<main className="container mx-auto max-w-5xl ...">`.
  - Si `!user || !isSupabaseConfigured`: muestra `<EmptyState />` amigable invitando a iniciar sesión (con botón directo para abrir `AuthDialog` si Supabase está configurado).
  - Si autenticado: cabecera con título *"Comunidad y Amigos"* y navegación por pestañas accesibles (`role="tablist"`):
    1. **Actividad:** Feed cronológico (`SocialFeedCard[]`) con botón de recarga manual.
    2. **Amigos (`N`):** Solicitudes pendientes arriba + cuadrícula de amigos aceptados con acceso a `/u/:username` y eliminación confirmada mediante `<ConfirmDialog />`.
    3. **Buscar:** `<UserSearchPanel />` para localizar coleccionistas por `@username` o nombre.

---

## 5. Decisiones Técnicas Justificadas

1. **Construcción pura del feed en cliente (`buildSocialFeed`) frente a vista SQL materializada / RPC compleja:**
   - *Decisión:* Consultar en paralelo las 4 tablas protegidas por RLS y ensamblar/ordenar el feed en TypeScript puro (`core/feed.ts`).
   - *Justificación:* Mantiene las consultas simples, tipadas con `Database` y 100% auditables por RLS; además permite testear al 100% en Vitest toda la lógica de priorización (`item_completed` vs `item_added`), filtrado de privacidad y límite de 30 eventos sin depender de PostgreSQL.
   - *Alternativa descartada:* Crear una función RPC SQL `get_social_feed()` en Postgres, que dificultaría el testeo unitario en Vitest y duplicaría el mapeo de contratos.
2. **Eliminación física de fila al rechazar/eliminar amistad frente a estado `'rejected'`:**
   - *Decisión:* Borrar la fila en `friendships` al rechazar, cancelar o eliminar amigo.
   - *Justificación:* Cumple `CL-04` permitiendo que dos usuarios puedan volver a conectar en el futuro sin quedar bloqueados por el índice único funcional ni requerir lógica compleja de re-solicitud.
3. **Store ligero `useSocialStore` frente a estado local aislado en `SocialPage`:**
   - *Decisión:* Usar un store Zustand pequeño para `friendships` y el contador de pendientes.
   - *Justificación:* Permite que `Header.tsx` muestre el badge de solicitudes pendientes en cualquier ruta (`/`, `/collection/:id`, `/achievements`) sin volver a consultar Supabase en cada navegación ni duplicar estado.

---

## 6. Estrategia de Tests (`npm run test`)

- **`src/features/social/core/friendships.test.ts`:** Mappers bidireccionales, `getRelationshipStatus` en los 4 estados (`none`, `pending_sent`, `pending_received`, `accepted`), separación de listas y casos vacíos.
- **`src/features/social/core/feed.test.ts`:** Ordenación descendente por fecha, límite por defecto a 30 eventos, regla de 1 evento por ítem (`item_completed` si `xpAwarded`, `item_added` si no), inclusión de logros y aislamiento estricto de colecciones privadas (`isPublic: false`) e ítems huérfanos.
- **`src/features/social/store/social.store.test.ts`:** Inmutabilidad de mutaciones y limpieza en `clearSocialState`.
- **`src/features/social/hooks/useFriendships.test.ts` & `useSocialFeed.test.ts`:** Mocks de Supabase cubriendo carga inicial, búsqueda, colisión `23505`, aceptación, rechazo/borrado y errores de red.
- **`src/features/social/components/*.test.tsx`:** Tests de renderizado accesible y acciones en `UserSearchPanel`, `FriendsManagementPanel` y `SocialFeedCard`.
- **`src/pages/SocialPage.test.tsx` & `src/components/custom/Header.test.tsx`:** Modo invitado, modo autenticado con cambio de pestañas, badge de pendientes en `Header` y verificación cero `any`.

---

## 7. Trazabilidad

| Requisito | Archivos / Funciones / Tests |
|---|---|
| **RF-01** | `supabase/schema.sql` (`friendships`, índice único funcional, `GRANT`, RLS) |
| **RF-02** | `src/interfaces/social.interface.ts`, `sync.interface.ts`, `core/friendships.ts` + `.test.ts`, `core/feed.ts` + `.test.ts` |
| **RF-03** | `social.store.ts`, `useFriendships.ts`, `UserSearchPanel.tsx`, `FriendsManagementPanel.tsx`, `Header.tsx` (badge) + tests |
| **RF-04** | `useSocialFeed.ts`, `SocialFeedCard.tsx`, `SocialPage.tsx`, `App.tsx`, `Header.tsx` (enlace `/social`) + tests |
| **RNF-01..05** | Modo invitado en `SocialPage`, tipado estricto cero `any`, accesibilidad ARIA, puerta `tsc` + `lint` + `test` + `build` |
