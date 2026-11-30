# Tareas — Spec 010: Reacciones ("Me gusta") y Comentarios Cortos en el Feed Social

**Spec asociada:** `specs/010-feed-likes-comments/spec.md` (`Estado: aprobada`)
**Plan asociado:** `specs/010-feed-likes-comments/plan.md`

---

- [x] **T1. Esquema SQL de interacciones sociales (`feed_likes`, `feed_comments`, índices, `GRANT` y RLS) y contratos tipados en `social.interface.ts` y `sync.interface.ts`.** RF-01, RF-02.1, RF-02.2
  - **Alcance:**
    - Actualizar `supabase/schema.sql` de forma idempotente creando las tablas `public.feed_likes` (con `UNIQUE (target_event_id, user_id)`) y `public.feed_comments` (con `CHECK (char_length(trim(content)) BETWEEN 1 AND 280)`), índices por `target_event_id`, `GRANT SELECT, INSERT, DELETE` para `authenticated` y políticas RLS estrictas (`SELECT`/`INSERT` para `auth.uid() = target_owner_id` o amistad `'accepted'` en `public.friendships`, y `DELETE` solo para `auth.uid() = user_id`).
    - Añadir en `src/interfaces/social.interface.ts` (con cero `any`) los tipos `FeedLikeRow`, `FeedLike`, `FeedCommentRow`, `FeedComment` y `FeedEventInteractions`.
    - Añadir en `src/interfaces/sync.interface.ts` las definiciones `Row`, `Insert`, `Update` y `Relationships` de `feed_likes` y `feed_comments` dentro de `Database['public']['Tables']`.
  - Hecho cuando: `supabase/schema.sql` contiene ambas tablas, restricciones, índices, `GRANT` y políticas RLS; `src/interfaces/social.interface.ts` y `src/interfaces/sync.interface.ts` compilan con `npx tsc --noEmit` sin errores ni usos de `any`.

- [x] **T2. Lógica pura de interacciones (`interactions.ts`) y suite de tests unitarios (`interactions.test.ts`).** RF-02.3, RF-02.4
  - **Alcance:**
    - Crear `src/features/social/core/interactions.ts` sin dependencias de React, DOM, Zustand ni reloj del sistema: `COMMENT_MAX_LENGTH = 280`, `mapFeedLikeRowToFeedLike`, `mapFeedCommentRowToFeedComment`, `validateCommentContent` y `groupFeedInteractions` (deduplicando likes por usuario dentro del evento, calculando `likedByMe`, adjuntando perfil desde `profilesById` y ordenando comentarios ascendentemente por `createdAt`).
    - Crear `src/features/social/core/interactions.test.ts` cubriendo mappers, validación (vacío, espacios, 1..280 caracteres, > 280), deduplicación de likes, `likedByMe`, orden cronológico ascendente y fallback cuando falta perfil de autor.
  - Hecho cuando: `npm run test -- src/features/social/core/interactions.test.ts` pasa al 100% y `npx tsc --noEmit` no reporta errores.

- [x] **T3. Ampliación de `social.store.ts` y creación del hook `useFeedInteractions.ts` con sus tests unitarios.** RF-03.1, RF-03.2, RF-03.3, RF-03.4, RNF-01, CL-01, CL-02, CL-03, CL-04
  - **Alcance:**
    - Ampliar `src/features/social/store/social.store.ts` (+ `social.store.test.ts`) añadiendo `interactionsByEvent: Record<string, FeedEventInteractions>`, `isLoadingInteractions: boolean`, acciones inmutables (`setInteractionsByEvent`, `setEventInteractions`, `setIsLoadingInteractions`) y limpieza en `clearSocialState()`.
    - Crear `src/features/social/hooks/useFeedInteractions.ts` (+ `useFeedInteractions.test.ts`) con carga en lote de likes y comentarios por `target_event_id`, resolución de perfiles faltantes de comentaristas en `profiles`, `toggleLike` optimista con bloqueo anti-concurrencia por `eventId` y reversión + `toast.error` ante fallo remoto, `addComment` validado y `deleteComment` con `toast.success('Comentario eliminado')`.
  - Hecho cuando: `social.store.test.ts` y `useFeedInteractions.test.ts` pasan al 100% en Vitest y `npx tsc --noEmit` queda limpio.

- [ ] **T4. Barra de reacciones, hilo colapsado y formulario de comentarios en `SocialFeedCard.tsx` + integración en `SocialPage.tsx` con tests.** RF-04.1, RF-04.2, RNF-04
  - **Alcance:**
    - Actualizar `src/features/social/components/SocialFeedCard.tsx` (+ `SocialFeedCard.test.tsx`) con barra inferior accesible: botón *"Me gusta"* (`Heart`, `aria-pressed`, contador si `> 0`) y botón *"Comentar"* (`MessageCircle`, `aria-expanded`, contador si `> 0`), hilo colapsado por defecto con listado cronológico (`<UserAvatar size="sm" />`, enlace `@username`, fecha legible, botón de eliminar directo solo si `comment.userId === currentUserId`) y formulario compacto con contador `0/280`, envío con `Enter` (sin `Shift`) o botón *"Publicar"*.
    - Conectar `useFeedInteractions(feedEvents)` en `src/pages/SocialPage.tsx` (+ `SocialPage.test.tsx`) pasando interacciones, `currentUserId` y callbacks a cada `SocialFeedCard`.
  - Hecho cuando: `SocialFeedCard.test.tsx` y `SocialPage.test.tsx` pasan al 100%, validando accesibilidad (`aria-pressed`, `aria-expanded`), colapso inicial, alta/borrado directo de comentarios y límite de 280 caracteres.

- [ ] **T5. Puerta de calidad, verificación visual en Chrome DevTools MCP y cierre documental.** RNF-02, RNF-03, RNF-04, RNF-05
  - **Alcance:**
    - Ejecutar `npx tsc --noEmit` (0 errores, 0 `any`), `npm run lint` (0 errores ni warnings), `npm run test` (100% en verde) y `npm run build` (compilación limpia).
    - Levantar `npm run dev` y verificar en Chrome DevTools MCP la ruta `/social` en escritorio y móvil (`375x667`), en tema claro y oscuro, con 0 errores en consola y sin desbordamientos horizontales.
    - Actualizar `specs/010-feed-likes-comments/spec.md` a `Estado: implementada` (marcando los criterios de finalización) y actualizar `MEMORY.md` (< 50 líneas).
  - Hecho cuando: toda la puerta de calidad (`tsc`, `lint`, `test`, `build`) y la inspección visual están en verde y `spec.md` + `MEMORY.md` reflejan el cierre de la Spec 010.
