# MEMORY.md — Hoardex

## Estado actual
- **Etapa 2 completada al 100%:** Specs `008-oauth-public-profiles` (OAuth, `/u/:username`, cuentas privadas estilo Instagram, Storage `avatars`, `syncRuntime`) y `009-friends-social-feed` (`friendships`, `buildSocialFeed` max 30 eventos, `/social`).
- **Etapa 3 en progreso — Spec 010 + Notificaciones Sociales + Aislamiento Multi-Cuenta:**
  - **Spec 010 (`010-feed-likes-comments`) implementada:** Tablas `feed_likes` y `feed_comments` con RLS estricta, núcleo puro `interactions.ts`, `useFeedInteractions`, barra accesible e hilo colapsado en `SocialFeedCard`.
  - **Feed propio + amigos:** `useSocialFeed` incluye `user.id` junto a `acceptedFriendIds` para ver y responder publicaciones propias en `/social`, con soporte de deep-link `/social?event=...` (apertura automática del hilo y scroll).
  - **Centro de Notificaciones Sociales (`NotificationsMenu` en `Header`):** Combina solicitudes pendientes, likes y comentarios recibidos (`buildSocialNotifications`, max 25, `hoardex-notifications-last-seen:${userId}`), marcado automático al abrir y enlace **"Ver hilo"** a `/social?event=...` en comentarios.
  - **Aislamiento multi-cuenta y menú limpio:** `useSyncEngine` usa `hoardex-last-synced-user-id` y filtra `.eq('user_id', user.id)`; `AccountMenu` simplificado sin chrome técnico y limpia datos locales al cerrar sesión.
- **Métricas globales:** 72 suites, 461 tests pasando (100% verde), 0 errores `tsc`, 0 `any`, 0 warnings lint, build limpio en `dist/`.

## Decisiones de arquitectura (y su porqué)
- **Notificaciones derivadas sin tabla adicional:** Se construyen combinando `friendships` del store con consultas acotadas (`limit(20)`) de `feed_likes` y `feed_comments` donde `target_owner_id = user.id`.
- **Navegación directa al hilo en lugar de respuestas dentro del popover:** Mantiene `NotificationsMenu` compacto y reutiliza el hilo completo de `SocialFeedCard` vía `/social?event=...`.
- **Coordinación singleton en hooks globales:** `useSyncEngine` y `useFriendships` usan control en módulo (`syncRuntime` / `socialRuntime`).

## Errores a evitar
- **No llamar a `clearProfile()` si `!isSupabaseConfigured`:** Solo limpiar el store de perfil cuando `!user`.
- **Evitar `asChild` en `@base-ui/react`:** Envolver `<Button>` en `<Link>` o estilizar enlaces directamente.
- **Cuidar ancho en móvil (`375px`):** Compactar botones del `Header` (`w-8 sm:w-auto`) y usar popover `fixed inset-x-3` en móvil para evitar desbordamiento horizontal.
- **Encadenar en PowerShell Windows:** Usar `;` en lugar de `&&`.
