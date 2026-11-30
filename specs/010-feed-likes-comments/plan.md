# Plan Técnico — Spec 010: Reacciones ("Me gusta") y Comentarios Cortos en el Feed Social

**Spec asociada:** `specs/010-feed-likes-comments/spec.md` (`Estado: aprobada`)

---

## 1. Archivos y responsabilidades

| Archivo | Acción | Responsabilidad |
| :--- | :--- | :--- |
| `supabase/schema.sql` | Modificar | Añadir tablas `public.feed_likes` y `public.feed_comments` (con restricción `UNIQUE (target_event_id, user_id)` y `CHECK (char_length(trim(content)) BETWEEN 1 AND 280)`), índices por `target_event_id`, `GRANT SELECT, INSERT, DELETE` a `authenticated` y políticas RLS estrictas para dueño o amigos aceptados. |
| `src/interfaces/social.interface.ts` | Modificar | Definir con tipado estricto (cero `any`) `FeedLikeRow`, `FeedLike`, `FeedCommentRow`, `FeedComment` y `FeedEventInteractions`. |
| `src/interfaces/sync.interface.ts` | Modificar | Añadir definiciones `Row`, `Insert`, `Update` y `Relationships` para `feed_likes` y `feed_comments` dentro de `Database['public']['Tables']`. |
| `src/features/social/core/interactions.ts` | Crear | Lógica pura sin efectos secundarios: `COMMENT_MAX_LENGTH = 280`, `mapFeedLikeRowToFeedLike`, `mapFeedCommentRowToFeedComment`, `validateCommentContent`, `groupFeedInteractions` y `buildFallbackAuthorProfile`. |
| `src/features/social/core/interactions.test.ts` | Crear | Suite de tests unitarios para mappers, validación de longitud/espacios, agrupación cronológica ascendente, cálculo de `likedByMe` y fallback de autor. |
| `src/features/social/store/social.store.ts` | Modificar | Añadir `interactionsByEvent: Record<string, FeedEventInteractions>` y `isLoadingInteractions: boolean` con acciones inmutables (`setInteractionsByEvent`, `setEventInteractions`, `setIsLoadingInteractions`) y limpieza en `clearSocialState()`. |
| `src/features/social/store/social.store.test.ts` | Modificar | Ampliar tests de store para verificar hidratación, actualización inmutable por `eventId` y reseteo de `interactionsByEvent` en `clearSocialState`. |
| `src/features/social/hooks/useFeedInteractions.ts` | Crear | Hook que carga en lote likes y comentarios de los `eventIds` visibles, resuelve perfiles faltantes de comentaristas, y expone `toggleLike`, `addComment` y `deleteComment` con control anti-concurrencia por `eventId`, actualización optimista + rollback y feedback `sonner`. |
| `src/features/social/hooks/useFeedInteractions.test.ts` | Crear | Tests con mock de Supabase para carga en lote, resolución de perfiles, `toggleLike` optimista y reversión ante error, `addComment` y `deleteComment`. |
| `src/features/social/components/SocialFeedCard.tsx` | Modificar | Incorporar barra inferior accesible (*"Me gusta"* y *"Comentar"*), estado colapsado por defecto del hilo, listado cronológico con `<UserAvatar size="sm" />`, enlace `@username`, borrado directo con `toast.success('Comentario eliminado')` y formulario compacto `0/280`. |
| `src/features/social/components/SocialFeedCard.test.tsx` | Modificar | Tests de renderizado de contadores, `aria-pressed`, `aria-expanded`, despliegue/colapso, envío con `Enter` / botón *"Publicar"*, deshabilitación > 280 o vacío, y borrado exclusivo en comentarios propios. |
| `src/pages/SocialPage.tsx` | Modificar | Conectar `useFeedInteractions(feedEvents)` y pasar `interactions`, `currentUserId`, `onToggleLike`, `onAddComment`, `onDeleteComment` y estado pendiente por evento a cada `SocialFeedCard`. |
| `src/pages/SocialPage.test.tsx` | Modificar | Verificar que `SocialPage` pasa correctamente las interacciones y callbacks a `SocialFeedCard`. |

---

## 2. Funciones puras de lógica (`src/features/social/core/interactions.ts`)

Todas las funciones son deterministas, inmutables, sin llamadas a `Date.now()`, `new Date()` ni dependencias de React/Zustand/DOM:

```ts
export const COMMENT_MAX_LENGTH = 280;

export interface CommentValidationResult {
  valid: boolean;
  trimmed: string;
  length: number;
  error?: string;
}

export function mapFeedLikeRowToFeedLike(row: FeedLikeRow): FeedLike;

export function mapFeedCommentRowToFeedComment(
  row: FeedCommentRow,
  author?: UserSearchResult
): FeedComment;

export function validateCommentContent(content: string): CommentValidationResult;

export function groupFeedInteractions(params: {
  eventIds: string[];
  likes: FeedLike[];
  comments: FeedComment[];
  profilesById: Record<string, UserSearchResult>;
  currentUserId: string | null;
}): Record<string, FeedEventInteractions>;
```

### Detalles de diseño puro
- `validateCommentContent(content)`: recorta con `content.trim()`. Si `trimmed.length === 0`, devuelve `{ valid: false, trimmed, length: 0, error: 'Escribe un comentario antes de publicar.' }`. Si `trimmed.length > COMMENT_MAX_LENGTH`, devuelve `{ valid: false, trimmed, length: trimmed.length, error: 'El comentario supera el límite de 280 caracteres.' }`. En otro caso devuelve `{ valid: true, trimmed, length: trimmed.length }`.
- `groupFeedInteractions`:
  - Inicializa cada `eventId` de `eventIds` con `{ likeCount: 0, likedByMe: false, comments: [] }`.
  - Recorre `likes`: incrementa `likeCount` y marca `likedByMe = true` si `like.userId === currentUserId` (deduplicando defensivamente por `userId` dentro del mismo `targetEventId`).
  - Recorre `comments`: adjunta `author` desde `profilesById[comment.userId]` (o mantiene `comment.author` si ya venía resuelto) y ordena cada lista de comentarios ascendentemente por `createdAt` (`a.createdAt.localeCompare(b.createdAt)`).

---

## 3. Algoritmo y flujo de datos

1. **Carga agrupada en `useFeedInteractions(events: SocialFeedEvent[])`:**
   - Extrae `eventIds = events.map((e) => e.id)`. Si `eventIds.length === 0` o no hay `user` / Supabase, limpia o no consulta.
   - Ejecuta en paralelo (`Promise.all`) dos consultas `SELECT`:
     - `supabase.from('feed_likes').select('*').in('target_event_id', eventIds)`
     - `supabase.from('feed_comments').select('*').in('target_event_id', eventIds).order('created_at', { ascending: true })`
   - Recopila los `user_id` de comentarios que no existan aún en `useSocialStore.getState().friendProfiles`. Si faltan perfiles, realiza una única consulta `.from('profiles').select('id, username, display_name, avatar_url, bio').in('id', missingUserIds)` y los fusiona con `mergeFriendProfiles`.
   - Llama a `groupFeedInteractions` y guarda el resultado en `useSocialStore` mediante `setInteractionsByEvent`.

2. **Toggle optimista de "Me gusta" (`toggleLike(eventId, targetOwnerId)`):**
   - Comprueba un `Set<string>` en `useRef` (`pendingLikeEventsRef`) para bloquear dobles clics concurrentes sobre el mismo `eventId` (`CL-03`).
   - Lee el estado previo de `interactionsByEvent[eventId]`.
   - Aplica actualización optimista inmediata en `setEventInteractions`:
     - Si `likedByMe` era `true`: `likedByMe = false`, `likeCount = Math.max(0, likeCount - 1)`.
     - Si era `false`: `likedByMe = true`, `likeCount = likeCount + 1`.
   - Ejecuta `DELETE` (por `target_event_id` y `user_id`) o `INSERT` (`{ target_event_id: eventId, target_owner_id: targetOwnerId, user_id: user.id }`).
   - Si Supabase devuelve error: restaura el objeto previo (`setEventInteractions(eventId, previous)`) y muestra `toast.error('No se pudo actualizar tu Me gusta')`.

3. **Alta de comentario (`addComment(eventId, targetOwnerId, content)`):**
   - Valida con `validateCommentContent(content)`. Si no es válido, muestra `toast.error(validation.error)` y retorna `false`.
   - Envía `INSERT` a `feed_comments` con `.select('*').single()`.
   - Mapea con `mapFeedCommentRowToFeedComment` usando el perfil actual del usuario (`currentUserProfile` o `profilesById[user.id]`), lo añade al final del array `comments` del evento (manteniendo orden cronológico ascendente) y retorna `true`.
   - Si falla, muestra `toast.error('No se pudo publicar el comentario')` y retorna `false`.

4. **Borrado ágil de comentario (`deleteComment(eventId, commentId)`):**
   - Ejecuta `DELETE` en `feed_comments` filtrando por `.eq('id', commentId).eq('user_id', user.id)`.
   - Al confirmarse, filtra el comentario del evento en `social.store.ts` y muestra `toast.success('Comentario eliminado')`.
   - Si falla, muestra `toast.error('No se pudo eliminar el comentario')`.

---

## 4. Integración de interfaz (`SocialFeedCard` y `SocialPage`)

- **`SocialPage.tsx`:**
  - Invoca `useFeedInteractions(feedEvents)` cuando el usuario está autenticado.
  - Pasa a cada `<SocialFeedCard />`:
    - `interactions={interactionsByEvent[event.id]}`
    - `currentUserId={user?.id ?? null}`
    - `isLikePending={pendingLikeIds.has(event.id)}`
    - `onToggleLike={(eventId, ownerId) => void toggleLike(eventId, ownerId)}`
    - `onAddComment={addComment}`
    - `onDeleteComment={deleteComment}`
- **`SocialFeedCard.tsx`:**
  - Añade una barra inferior (`border-t border-border/50 pt-3 mt-3 flex items-center gap-2`) con:
    - Botón *"Me gusta"*: icono `Heart` (`fill-rose-500 text-rose-500` cuando `likedByMe`), `aria-pressed={likedByMe}`, `aria-label` descriptivo y contador si `likeCount > 0`.
    - Botón *"Comentar"*: icono `MessageCircle`, `aria-expanded={isCommentsOpen}`, `aria-controls={`comments-${event.id}`}` y contador si `comments.length > 0`.
  - Estado local `isCommentsOpen = useState(false)` (**colapsado por defecto** según la decisión aprobada en `Duda 1`).
  - Cuando `isCommentsOpen === true`:
    - Lista `<ul>` de comentarios con `<UserAvatar size="sm" />`, enlace a `/u/${username}`, fecha legible, texto `whitespace-pre-wrap break-words`, y botón *"Eliminar comentario"* (`Trash2`) solo cuando `comment.userId === currentUserId` (borrado directo sin `ConfirmDialog`, según `Duda 2`).
    - Si `comments.length === 0`, muestra una línea sutil `"Sé el primero en comentar."`.
    - Formulario compacto con `<textarea>` o `<input>` accesible, contador `trimmedLength/280`, envío con `Enter` (sin `Shift`) o botón *"Publicar"* deshabilitado cuando `!validation.valid || isSubmitting`.

---

## 5. Decisiones técnicas justificadas

1. **Vínculo polimórfico por `target_event_id` + `target_owner_id`:**
   - *Decisión:* Usar `target_event_id` (text, ej. `item:<uuid>` o `achievement:<userId>:<achId>`) junto con `target_owner_id` (UUID FK a `profiles.id`) en `feed_likes` y `feed_comments`.
   - *Alternativa descartada:* Añadir columnas FK separadas (`item_id`, `achievement_id`) con `CHECK` excluyentes. Se descarta porque acoplaría los eventos del feed al esquema del catálogo y dificultaría futuras variantes de eventos en `SocialFeedEvent`. Además, `target_owner_id` permite evaluar RLS de amistad directamente en índice sin unir múltiples tablas.
2. **Hilo de comentarios colapsado por defecto:**
   - *Decisión:* Mantener `isCommentsOpen` inicialmente en `false` y mostrar el contador en el botón *"Comentar"*.
   - *Alternativa descartada:* Expandir automáticamente todos los hilos con comentarios. Se descarta para preservar la densidad editorial del feed estilo Letterboxd y evitar scroll excesivo en móvil.
3. **Borrado directo de comentario propio:**
   - *Decisión:* Eliminar el comentario directamente al pulsar el botón de eliminar con feedback `toast.success('Comentario eliminado')`.
   - *Alternativa descartada:* Abrir `ConfirmDialog` antes de borrar. Se descarta para ofrecer una interacción ágil en comentarios cortos (<= 280 caracteres) manteniendo la simplicidad del hilo.
4. **Control de concurrencia por `eventId` en `toggleLike`:**
   - *Decisión:* Bloquear clics repetidos mientras una petición sobre el mismo `eventId` está en vuelo mediante un `Set` de IDs pendientes.
   - *Alternativa descartada:* Debounce con temporizador. Se descarta porque retrasaría la actualización optimista instantánea y no evitaría colisiones si la red tarda más que el debounce.

---

## 6. Estrategia de tests (`npm test`)

- **`interactions.test.ts`:**
  - `mapFeedLikeRowToFeedLike` y `mapFeedCommentRowToFeedComment` (con y sin perfil).
  - `validateCommentContent`: vacío, solo espacios, exacto 1 char, exacto 280 chars, 281 chars, espacios laterales que tras `trim()` caben en 280.
  - `groupFeedInteractions`: inicialización de eventos sin interacciones, conteo y `likedByMe`, deduplicación de likes repetidos, orden ascendente de comentarios y resolución de perfil desde `profilesById`.
- **`social.store.test.ts`:**
  - `setInteractionsByEvent`, `setEventInteractions` (inmutabilidad respecto a otros eventos) y limpieza en `clearSocialState`.
- **`useFeedInteractions.test.ts`:**
  - Carga agrupada de likes, comentarios y perfiles faltantes de comentaristas (`CL-04`).
  - `toggleLike` optimista (añadir y quitar) y rollback con `toast.error` si Supabase falla (`RNF-01`).
  - Bloqueo de doble clic concurrente sobre el mismo `eventId` (`CL-03`).
  - `addComment` válido, rechazo de comentario inválido (`CL-01`, `CL-02`) y `deleteComment` con `toast.success('Comentario eliminado')`.
- **`SocialFeedCard.test.tsx` y `SocialPage.test.tsx`:**
  - Renderizado de contadores (`> 0`), estado inicial colapsado (`aria-expanded="false"`), apertura al pulsar *"Comentar"*, envío con botón *"Publicar"* / `Enter`, ocultamiento del botón eliminar en comentarios ajenos y ejecución directa en propios.

---

## 7. Trazabilidad (RF -> Archivos -> Funciones / Pruebas)

| Requisito | Archivos | Funciones / Elementos | Pruebas |
| :--- | :--- | :--- | :--- |
| **RF-01** | `supabase/schema.sql` | Tablas `feed_likes`, `feed_comments`, índices, `GRANT`, RLS `SELECT`/`INSERT`/`DELETE` | Validación SQL idempotente + revisión de esquema |
| **RF-02.1, RF-02.2** | `src/interfaces/social.interface.ts`, `src/interfaces/sync.interface.ts` | `FeedLikeRow`, `FeedLike`, `FeedCommentRow`, `FeedComment`, `FeedEventInteractions`, `Database` | `npx tsc --noEmit` |
| **RF-02.3, RF-02.4** | `src/features/social/core/interactions.ts` | `mapFeedLikeRowToFeedLike`, `mapFeedCommentRowToFeedComment`, `validateCommentContent`, `groupFeedInteractions` | `interactions.test.ts` |
| **RF-03.1..RF-03.4** | `src/features/social/store/social.store.ts`, `src/features/social/hooks/useFeedInteractions.ts` | `useSocialStore` (`interactionsByEvent`), `useFeedInteractions` (`toggleLike`, `addComment`, `deleteComment`) | `social.store.test.ts`, `useFeedInteractions.test.ts` |
| **RF-04.1, RF-04.2** | `src/features/social/components/SocialFeedCard.tsx`, `src/pages/SocialPage.tsx` | Barra inferior (`Heart` `aria-pressed`, `MessageCircle` `aria-expanded`), hilo colapsable, borrado directo y formulario `0/280` | `SocialFeedCard.test.tsx`, `SocialPage.test.tsx` |
