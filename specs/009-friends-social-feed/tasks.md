# Tareas de Implementación — Spec 009
**Etapa 2: Buscador de Usuarios, Sistema de Amistades y Feed de Actividad estilo Letterboxd**

---

- [x] **T1. Contratos sociales y esquema SQL de amistades con índice único funcional, `GRANT` y RLS.** RF-01.1, RF-01.2, RF-01.3, RF-01.4, RF-01.5, RF-02.1, RNF-02
  - Crear `src/interfaces/social.interface.ts`:
    - Definir con cero `any`: `FriendshipStatus`, `FriendshipRow`, `Friendship`, `RelationshipStatus`, `UserSearchResult`, `FriendRelation`, `SocialFeedEventType` y `SocialFeedEvent`.
  - Actualizar `src/interfaces/sync.interface.ts`:
    - Añadir la definición tipada de la tabla `friendships` (`Row`, `Insert`, `Update`, `Relationships`) dentro de `Database['public']['Tables']`.
  - Actualizar `supabase/schema.sql`:
    - Crear tabla `public.friendships` (`id` UUID PK, `requester_id` UUID references `public.profiles(id)` ON DELETE CASCADE, `addressee_id` UUID references `public.profiles(id)` ON DELETE CASCADE, `status` text `CHECK (status IN ('pending', 'accepted'))`, `created_at`, `updated_at`) y constraint `CHECK (requester_id <> addressee_id)`.
    - Crear índice único funcional sobre `(least(requester_id, addressee_id), greatest(requester_id, addressee_id))` e índices auxiliares sobre `requester_id`, `addressee_id` y `status`.
    - Añadir `grant select, insert, update, delete on public.friendships to authenticated;` y políticas RLS estrictas (`SELECT`, `INSERT`, `UPDATE`, `DELETE`).
  - Hecho cuando: `npx tsc --noEmit` compile sin errores y con cero `any`.

- [x] **T2. Lógica pura de amistades (`friendships.ts`) y constructor del feed (`feed.ts`) con tests unitarios.** RF-02.2, RF-02.3, RF-02.4, RF-04.3, RF-04.5, RNF-02, RNF-03
  - Crear `src/features/social/core/friendships.ts`:
    - Implementar mappers puros `mapFriendshipRowToFriendship(row)` y `mapFriendshipToRow(friendship)`.
    - Implementar `getRelationshipStatus(friendships, currentUserId, targetUserId)` y selectores puros `getAcceptedFriendIds`, `getPendingReceivedRequests` y `getPendingSentRequests`.
  - Crear `src/features/social/core/feed.ts`:
    - Implementar `buildSocialFeed(params)` procesando exclusivamente actividad pública de amigos aceptados:
      - Filtra colecciones con `isPublic !== false` y descarta ítems de colecciones privadas o huérfanos.
      - Genera **un único evento por ítem**: `'item_completed'` (con `updatedAt`) si `item.xpAwarded === true`, o `'item_added'` (con `createdAt`) en caso contrario.
      - Incluye eventos `'achievement_unlocked'` cruzando `unlockedAchievements` contra `achievementCatalog`.
      - Ordena descendentemente por `timestamp` y limita por defecto a `limit = 30`.
  - Crear `src/features/social/core/friendships.test.ts` y `src/features/social/core/feed.test.ts` cubriendo todos los casos límite (cero `any`).
  - Hecho cuando: `npm run test src/features/social/core/friendships.test.ts src/features/social/core/feed.test.ts` pase al 100%.

- [ ] **T3. Store social (`social.store.ts`) y hooks de datos (`useFriendships`, `useSocialFeed`) con tests.** RF-03.1, RF-03.2, RF-03.3, RF-04.3, RF-04.5, RNF-01, RNF-02
  - Crear `src/features/social/store/social.store.ts` (+ `social.store.test.ts`):
    - Store Zustand inmutable con `friendships: Friendship[]`, `friendProfiles: Record<string, UserSearchResult>`, `feedEvents: SocialFeedEvent[]`, `isLoadingFriendships: boolean`, `isLoadingFeed: boolean` y acciones para hidratar, actualizar y limpiar con `clearSocialState()`.
  - Crear `src/features/social/hooks/useFriendships.ts` (+ `useFriendships.test.ts`):
    - Control de carga única en módulo para evitar consultas duplicadas cuando se monta tanto en `App.tsx` (para el badge de pendientes) como en `SocialPage.tsx`.
    - Exponer acciones: `refreshFriendships`, `searchUsers(query)`, `sendFriendRequest(targetId)` (capturando colisión `23505` / CL-01), `acceptFriendRequest(friendshipId)` y `removeFriendship(friendshipId)`.
  - Crear `src/features/social/hooks/useSocialFeed.ts` (+ `useSocialFeed.test.ts`):
    - Consultar primero las colecciones públicas (`is_public = true`) de los amigos aceptados, obtener `publicCollectionIds` y consultar `items` filtrando directamente por `.in('collection_id', publicCollectionIds)` para no transferir por red ítems de colecciones privadas.
    - Consultar `profiles` (`is_public = true`) y `gamification_state` (`user_id, unlocked_achievements`), invocando `buildSocialFeed` con `limit = 30`.
  - Hecho cuando: `npm run test src/features/social/store/ src/features/social/hooks/` pase al 100%.

- [ ] **T4. Componentes sociales (`UserSearchPanel`, `FriendsManagementPanel`, `SocialFeedCard`) y tests unitarios.** RF-03.1, RF-03.2, RF-03.3, RF-04.3, RF-04.5, RNF-04
  - Crear `src/features/social/components/UserSearchPanel.tsx` (+ `UserSearchPanel.test.tsx`):
    - Buscador accesible por `@username` o `displayName` mostrando `<UserAvatar />`, nombre, `@username`, bio breve y botón contextual (*"Añadir amigo"*, *"Solicitud enviada"*, *"Aceptar / Rechazar"*, *"Amigos"* con enlace a `/u/:username`).
  - Crear `src/features/social/components/FriendsManagementPanel.tsx` (+ `FriendsManagementPanel.test.tsx`):
    - Secciones accesibles para solicitudes pendientes recibidas (*Aceptar* / *Rechazar*), solicitudes enviadas (*Cancelar*) y lista de amigos aceptados (acceso a `/u/:username` y *Eliminar amigo* con `<ConfirmDialog />`).
  - Crear `src/features/social/components/SocialFeedCard.tsx` (+ `SocialFeedCard.test.tsx`):
    - Tarjeta accesible estilo Letterboxd para eventos `'item_added'`, `'item_completed'` (portada `<CoverImage />`, colección con acento, `<StarRating readonly />`, nota/reseña) y `'achievement_unlocked'`, con autor enlazado a `/u/:username` y fecha legible.
  - Hecho cuando: `npm run test src/features/social/components/` pase al 100%.

- [ ] **T5. Página `/social` (`SocialPage.tsx`), enlace con badge en `Header.tsx` y ruta en `App.tsx`.** RF-03.4, RF-04.1, RF-04.2, RF-04.3, RF-04.4, RNF-01, RNF-04
  - Actualizar `src/components/custom/Header.tsx` (+ `Header.test.tsx`):
    - Añadir enlace accesible *"Social"* (`to="/social"`, icono `Users`) con badge numérico cuando el usuario autenticado tenga solicitudes recibidas pendientes (`> 0`).
  - Crear `src/pages/SocialPage.tsx` (+ `SocialPage.test.tsx`):
    - En modo invitado o sin Supabase configurado, mostrar `<EmptyState />` invitando a iniciar sesión (abriendo `AuthDialog` si Supabase está configurado).
    - En modo autenticado, mostrar pestañas accesibles: **Actividad** (feed cronológico de amigos con botón de refresco), **Amigos** (`FriendsManagementPanel`) y **Buscar** (`UserSearchPanel`).
  - Actualizar `src/App.tsx` (+ `App.test.tsx` si aplica):
    - Montar `useFriendships()` en `App` y registrar `<Route path="/social" element={<SocialPage />} />`.
  - Hecho cuando: `npm run test src/pages/SocialPage.test.tsx src/components/custom/Header.test.tsx src/App.test.tsx` pase al 100%.

- [ ] **T6. Puerta de calidad, verificación visual en Chrome DevTools MCP y memoria.** RNF-01, RNF-02, RNF-03, RNF-04, RNF-05
  - Ejecutar verificación estática completa: `npx tsc --noEmit` (0 errores, 0 `any`), `npm run lint` (0 errores, 0 warnings), `npm run test` (suite completa al 100%) y `npm run build`.
  - Levantar `npm run dev` y validar con Chrome DevTools MCP en `http://localhost:5173/`:
    - Enlace *"Social"* visible en `Header.tsx` navegando a `/social`.
    - Vista amigable en modo invitado / sin conexión en `/social` con botón de inicio de sesión y 0 errores en consola.
    - Comprobación responsive (móvil `375x667` y escritorio) y en tema claro y oscuro.
  - Marcar `[x]` todos los criterios en `specs/009-friends-social-feed/spec.md` (cambiando su estado a `implementada`) y en `tasks.md`.
  - Actualizar `MEMORY.md` (< 50 líneas) documentando el cierre de la Spec 009.
  - Hecho cuando: Todas las suites estén en verde, la UI esté verificada en DevTools MCP y `MEMORY.md` esté actualizado.
