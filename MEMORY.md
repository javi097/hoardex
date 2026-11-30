# MEMORY.md — Hoardex

## Estado actual
- **Etapa 2 completada al 100%:** Specs `008-oauth-public-profiles` y `009-friends-social-feed` implementadas, probadas y listas para producción.
- **Spec 008 (`008-oauth-public-profiles`):**
  - OAuth multi-proveedor (Google, Apple, GitHub), perfiles públicos `/u/:username`, subida real de avatar con recorte `256x256` a Supabase Storage (`avatars`) y privacidad granular por colección (`isPublic` + candado `Lock`).
  - `useSyncEngine` refactorizado a coordinador singleton (`syncRuntime`) con `syncError` y permisos `GRANT` completos en `supabase/schema.sql`.
- **Spec 009 (`009-friends-social-feed`):**
  - Tabla `public.friendships` con índice único funcional `(least(requester_id, addressee_id), greatest(requester_id, addressee_id))`, `CHECK (requester_id <> addressee_id)` y políticas RLS estrictas.
  - Núcleo puro en `src/features/social/core/` (`friendships.ts` y `buildSocialFeed` en `feed.ts` limitado a 30 eventos, 1 único evento por ítem y aislamiento de colecciones privadas).
  - Buscador público, gestión de solicitudes/amigos, feed estilo Letterboxd en `/social` (`SocialPage`) y enlace *"Social"* en `Header.tsx` con badge numérico de pendientes y layout responsive sin desbordamiento en `375px`.
- **Métricas globales:** 67 suites, 430 tests pasando (100% verde), 0 errores `tsc`, 0 `any` o `as any`, 0 warnings lint, build limpio en `dist/`.

## Decisiones de arquitectura (y su porqué)
- **Coordinación singleton en hooks globales:** `useSyncEngine` y `useFriendships` usan control en módulo (`syncRuntime` / `socialRuntime`) para evitar bucles o peticiones duplicadas al montarse en `App` y páginas/menús.
- **Privacidad en red del feed:** `useSocialFeed` consulta primero colecciones con `is_public = true` y filtra `items` por `.in('collection_id', publicCollectionIds)` para no transferir ítems privados.
- **Borrado físico al rechazar/eliminar amistad:** Permite volver a conectar en el futuro sin colisionar con el índice único funcional.

## Errores a evitar
- **No llamar a `clearProfile()` si `!isSupabaseConfigured`:** Solo limpiar el store de perfil cuando `!user`.
- **Evitar `asChild` en `@base-ui/react`:** Envolver `<Button>` en `<Link>` o estilizar enlaces directamente.
- **Cuidar ancho en móvil (`375px`):** Compactar botones del `Header` (`w-8 sm:w-auto`, `aria-label` explícito) para evitar desbordamiento horizontal.
- **Encadenar en PowerShell Windows:** Usar `;` en lugar de `&&`.
