# MEMORY.md — Hoardex

## Estado actual
- **Etapa 2 completada al 100%:** Specs `008-oauth-public-profiles` (OAuth, perfiles `/u/:username`, privacidad estilo Instagram, Storage `avatars`, `syncRuntime`) y `009-friends-social-feed` (`friendships`, `buildSocialFeed` max 30 eventos, `/social`, badge en `Header`).
- **Etapa 3 iniciada — Spec 010 (`010-feed-likes-comments`) implementada:**
  - Tablas `public.feed_likes` (`UNIQUE (target_event_id, user_id)`) y `public.feed_comments` (`CHECK 1..280` chars) con `GRANT SELECT, INSERT, DELETE` y RLS estricta para dueño o amigos aceptados.
  - Núcleo puro en `src/features/social/core/interactions.ts` (`validateCommentContent`, `groupFeedInteractions`, orden ascendente y fallback de autor), estado en `useSocialStore` y hook `useFeedInteractions` (carga en lote, `toggleLike` optimista con rollback + bloqueo anti-concurrencia, `addComment` y `deleteComment`).
  - `SocialFeedCard` conectado en `SocialPage` con barra accesible (`aria-pressed`, `aria-expanded`), hilo colapsado por defecto, borrado directo con `toast.success('Comentario eliminado')` y formulario `0/280`.
- **Métricas globales:** 69 suites, 450 tests pasando (100% verde), 0 errores `tsc`, 0 `any` o `as any`, 0 warnings lint, build limpio en `dist/`.

## Decisiones de arquitectura (y su porqué)
- **Coordinación singleton en hooks globales:** `useSyncEngine` y `useFriendships` usan control en módulo (`syncRuntime` / `socialRuntime`) para evitar bucles o peticiones duplicadas.
- **Privacidad en red del feed:** `useSocialFeed` consulta primero colecciones con `is_public = true` y filtra `items` por `.in('collection_id', publicCollectionIds)`.
- **Vínculo polimórfico `target_event_id` + `target_owner_id`:** Desacopla likes/comentarios del esquema de catálogo y permite evaluar RLS de amistad directamente.
- **Hilo colapsado por defecto y borrado ágil:** Mantiene compacto el feed estilo Letterboxd y agiliza la gestión de comentarios cortos.

## Errores a evitar
- **No llamar a `clearProfile()` si `!isSupabaseConfigured`:** Solo limpiar el store de perfil cuando `!user`.
- **Evitar `asChild` en `@base-ui/react`:** Envolver `<Button>` en `<Link>` o estilizar enlaces directamente.
- **Cuidar ancho en móvil (`375px`):** Compactar botones del `Header` (`w-8 sm:w-auto`) para evitar desbordamiento horizontal.
- **Encadenar en PowerShell Windows:** Usar `;` en lugar de `&&`.
