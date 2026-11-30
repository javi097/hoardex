# Spec 010 — Reacciones ("Me gusta") y Comentarios Cortos en el Feed Social
Estado: implementada

---

## Contexto y objetivo

Con la finalización de la **Etapa 2** (`Spec 008` y `Spec 009`), Hoardex dispone de perfiles públicos y cuentas privadas estilo Instagram, búsqueda de coleccionistas, sistema de amistades bidireccionales y un feed cronológico de actividad en `/social`.

La **Spec 010** inicia la **Etapa 3 (Interacciones Sociales en el Feed)** permitiendo que los amigos reaccionen con **"Me gusta"** y escriban **comentarios cortos** (hasta 280 caracteres) sobre los eventos del feed social (ítems añadidos/completados y logros desbloqueados), sin modificar ni acoplar las tablas de catálogo (`collections`, `items`) ni de gamificación (`gamification_state`).

Todo ello respetando los principios innegociables de la constitución:
1. **Local-First:** La operativa local y el modo invitado permanecen intactos sin depender de conexión ni backend.
2. **Privacidad por diseño:** Solo el propietario del evento y sus amigos aceptados pueden leer, dar "Me gusta" o comentar sobre un evento del feed; las colecciones privadas y *Hoardex Wrapped* nunca participan en interacciones sociales.
3. **Pureza matemática y tipado estricto:** Cero `any`, funciones puras de agrupación, ordenación cronológica y validación en `core/` con tests en Vitest, y contratos explícitos en `src/interfaces/`.

---

## Usuarios

- **Amigo conectado:** Visualiza el feed en `/social`, pulsa *"Me gusta"* en las tarjetas de actividad de sus amigos y despliega los comentarios para leer o publicar respuestas cortas de hasta 280 caracteres.
- **Autor del comentario:** Puede eliminar sus propios comentarios en cualquier momento.
- **Usuario ajeno / no amigo:** Bloqueado por políticas RLS para leer o insertar reacciones y comentarios sobre eventos de usuarios con los que no tiene una amistad aceptada.

---

## Historias de usuario

- **HU-01.** Como usuario autenticado en `/social`, quiero dar y quitar *"Me gusta"* en cualquier tarjeta de actividad de mis amigos para celebrar sus nuevos ítems, reseñas o logros.
- **HU-02.** Como usuario autenticado, quiero ver cuántas personas han dado *"Me gusta"* a una tarjeta del feed y si yo ya he reaccionado.
- **HU-03.** Como usuario autenticado, quiero desplegar la sección de comentarios de una tarjeta del feed para leer los comentarios de mis amigos ordenados cronológicamente (del más antiguo al más reciente).
- **HU-04.** Como usuario autenticado, quiero escribir y publicar un comentario corto (1-280 caracteres) con contador visible y envío rápido mediante `Enter` o botón *"Publicar"*.
- **HU-05.** Como autor de un comentario, quiero poder eliminarlo desde un botón accesible visible únicamente en mis propios comentarios.

---

## Definiciones

| Término | Significado en Hoardex |
|---|---|
| **`target_event_id`** | Identificador determinista único de la tarjeta del feed (`SocialFeedEvent.id`, p. ej. `item_added:<itemId>`, `item_completed:<itemId>` o `achievement:<userId>:<achievementId>`). |
| **`target_owner_id`** | UUID del perfil propietario del evento sobre el que se realiza la interacción, utilizado por RLS para validar amistad aceptada o autoría. |
| **Reacción (`FeedLike`)** | Registro único por `(target_event_id, user_id)` que representa un *"Me gusta"* de un usuario sobre un evento del feed. |
| **Comentario (`FeedComment`)** | Mensaje corto de texto plano (1-280 caracteres tras recortar espacios) vinculado a un `target_event_id`. |
| **Interacciones de evento (`FeedEventInteractions`)** | Estructura agregada por evento que contiene `likeCount`, `likedByMe` y la lista ordenada `comments`. |

---

## Requisitos funcionales (Sintaxis EARS)

### RF-01 — Esquema SQL de Reacciones y Comentarios (`supabase/schema.sql`)

- **RF-01.1** El sistema debe definir en `supabase/schema.sql` la tabla `public.feed_likes`:
  - `id` UUID `PRIMARY KEY DEFAULT gen_random_uuid()`.
  - `target_event_id` text `NOT NULL`.
  - `target_owner_id` UUID `NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE`.
  - `user_id` UUID `NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE`.
  - `created_at` timestamptz `NOT NULL DEFAULT now()`.
  - Restricción `UNIQUE (target_event_id, user_id)` para impedir múltiples *"Me gusta"* del mismo usuario sobre un mismo evento.
- **RF-01.2** El sistema debe definir en `supabase/schema.sql` la tabla `public.feed_comments`:
  - `id` UUID `PRIMARY KEY DEFAULT gen_random_uuid()`.
  - `target_event_id` text `NOT NULL`.
  - `target_owner_id` UUID `NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE`.
  - `user_id` UUID `NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE`.
  - `content` text `NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 280)`.
  - `created_at` timestamptz `NOT NULL DEFAULT now()`.
- **RF-01.3** El sistema debe crear índices sobre `target_event_id` y `target_owner_id` en ambas tablas para acelerar la carga agrupada de interacciones del feed.
- **RF-01.4** El sistema debe otorgar `GRANT SELECT, INSERT, DELETE ON public.feed_likes, public.feed_comments TO authenticated;` y habilitar RLS en ambas tablas.
- **RF-01.5** El sistema debe configurar políticas RLS estrictas en `public.feed_likes` y `public.feed_comments`:
  - `SELECT`: Permitido únicamente si `auth.uid() = target_owner_id` O existe una amistad `'accepted'` en `public.friendships` entre `auth.uid()` y `target_owner_id`.
  - `INSERT`: Permitido únicamente si `auth.uid() = user_id` Y (`auth.uid() = target_owner_id` O existe una amistad `'accepted'` en `public.friendships` entre `auth.uid()` y `target_owner_id`).
  - `DELETE`: Permitido únicamente al autor de la interacción (`auth.uid() = user_id`).

### RF-02 — Contratos, Mappers y Lógica Pura (`src/interfaces/` y `core/`)

- **RF-02.1** El sistema debe definir en `src/interfaces/social.interface.ts` (con cero `any`): `FeedLikeRow`, `FeedLike`, `FeedCommentRow`, `FeedComment` (con datos opcionales/enriquecidos de autor `UserSearchResult`) y `FeedEventInteractions` (`likeCount`, `likedByMe`, `comments`).
- **RF-02.2** El sistema debe añadir las tablas tipadas `feed_likes` y `feed_comments` en `Database['public']['Tables']` dentro de `src/interfaces/sync.interface.ts`.
- **RF-02.3** El sistema debe implementar mappers puros (`mapFeedLikeRowToFeedLike`, `mapFeedCommentRowToFeedComment`) y validación pura de comentario (`validateCommentContent(content: string)` exigiendo entre 1 y 280 caracteres tras `trim()`).
- **RF-02.4** El sistema debe implementar una función pura de agrupación (`groupFeedInteractions`) que reciba `likes`, `comments`, `profilesById` y `currentUserId`, devuelva un mapa `Record<string, FeedEventInteractions>` con `likeCount`, `likedByMe` y `comments` ordenados cronológicamente de forma ascendente (del más antiguo al más reciente para lectura tipo hilo).

### RF-03 — Carga y Mutación de Interacciones (`useFeedInteractions`)

- **RF-03.1** Cuando se carguen eventos en el feed social, el sistema debe consultar en lote los `feed_likes` y `feed_comments` correspondientes a los `target_event_id` visibles, junto con los perfiles de los comentaristas si no están ya en memoria.
- **RF-03.2** Al pulsar *"Me gusta"*, el sistema debe alternar la reacción del usuario actual (`toggleLike(eventId, targetOwnerId)`), aplicando actualización optimista inmediata en la UI y revirtiendo defensivamente si la operación remota falla.
- **RF-03.3** Al publicar un comentario (`addComment(eventId, targetOwnerId, content)`), el sistema debe validar el contenido en cliente antes de enviarlo a Supabase, incorporarlo al estado local al confirmarse e informar en caso de error.
- **RF-03.4** Al eliminar un comentario propio (`deleteComment(commentId)`), el sistema debe borrarlo en Supabase y retirarlo inmediatamente del hilo local.

### RF-04 — Interfaz Accesible de Reacciones y Comentarios en `SocialFeedCard`

- **RF-04.1** Cada tarjeta `SocialFeedCard` en `/social` debe incorporar una barra de acciones inferior accesible con:
  - Botón **"Me gusta"** con icono `Heart` (relleno visual cuando `likedByMe === true`), atributo `aria-pressed={likedByMe}`, etiqueta accesible descriptiva y contador numérico visible cuando `likeCount > 0`.
  - Botón **"Comentar"** con icono `MessageCircle`, atributo `aria-expanded` y contador numérico de comentarios cuando `comments.length > 0`.
- **RF-04.2** La sección de comentarios en `SocialFeedCard` comienza **colapsada por defecto** y al pulsar el botón **"Comentar"** se despliega/colapsa debajo de la tarjeta:
  - Listado cronológico de comentarios mostrando `<UserAvatar size="sm" />`, `displayName` y `@username` enlazados a `/u/:username`, fecha legible, contenido del comentario y botón accesible de eliminar visible exclusivamente cuando `comment.userId === currentUserId` (borrado directo inmediato con feedback `toast.success('Comentario eliminado')`, sin modal de confirmación).
  - Formulario compacto con entrada de texto, contador dinámico (`0/280`), envío mediante tecla `Enter` (sin `Shift`) o botón *"Publicar"*, y deshabilitación temporal mientras se envía.

---

## Requisitos no funcionales

- **RNF-01 (Arquitectura Local-First & Resiliencia):** Sin sesión o sin Supabase configurado, los flujos locales no se ven afectados y ante errores de red en reacciones se revierte el estado optimista con notificación clara (`toast.error`).
- **RNF-02 (Cero `any` y Tipado Estricto):** Cero `any` o `as any` en contratos, hooks, mappers y componentes.
- **RNF-03 (Pureza y Cobertura en Vitest):** Validadores, mappers, agrupador `groupFeedInteractions`, hook de interacciones y UI de `SocialFeedCard` cubiertos al 100% en Vitest.
- **RNF-04 (Accesibilidad WCAG 2.1 AA y Responsive):** Botones con `aria-pressed`, `aria-expanded`, `aria-label` claros y diseño *mobile-first* compatible con tema claro y oscuro.
- **RNF-05 (Puerta de Calidad):** `npx tsc --noEmit`, `npm run lint`, `npm run test` y `npm run build` en verde sin errores ni advertencias.

---

## Casos límite

- **CL-01 (Comentario vacío o solo espacios):** Si el usuario intenta enviar `""` o `"   "`, la validación pura rechaza el envío y deshabilita el botón *"Publicar"*.
- **CL-02 (Comentario superior a 280 caracteres):** El contador visual marca el límite y tanto la validación cliente como el `CHECK` de PostgreSQL impiden guardar más de 280 caracteres.
- **CL-03 (Doble clic rápido en "Me gusta"):** Mientras una mutación de like sobre un `eventId` está en curso, se bloquea la repetición concurrente sobre ese mismo evento para evitar estados inconsistentes o errores `23505`.
- **CL-04 (Autor de comentario no cargado aún en `friendProfiles`):** Si un amigo de un amigo comenta en una publicación del amigo común, el sistema resuelve el perfil del comentarista (o muestra fallback `"Coleccionista"` si no estuviera disponible) sin romper la tarjeta.

---

## Fuera de alcance

- Edición de comentarios ya publicados (solo creación y eliminación, acorde con `GRANT SELECT, INSERT, DELETE`).
- Respuestas anidadas (sub-hilos) o menciones `@usuario` con autocompletado dentro de comentarios.
- Reacciones con múltiples emojis distintos al corazón *"Me gusta"*.
- Notificaciones push en tiempo real al recibir un comentario o reacción.

---

## Criterios de finalización

- [x] `supabase/schema.sql` actualizado con `feed_likes`, `feed_comments`, índices, `GRANT` y políticas RLS estrictas.
- [x] Contratos en `src/interfaces/social.interface.ts` y `sync.interface.ts` definidos sin `any`.
- [x] Funciones puras de mapeo, validación y agrupación (`groupFeedInteractions`) implementadas con tests al 100% en Vitest.
- [x] Hook `useFeedInteractions` implementado con carga agrupada, toggle optimista con reversión ante error, alta y borrado de comentarios + tests.
- [x] `SocialFeedCard` actualizado con barra de reacciones/comentarios accesible e integrado en `SocialPage` + tests.
- [x] Suite completa (`npx tsc --noEmit`, `npm run lint`, `npm run test`, `npm run build`) en verde sin errores ni advertencias.

---

## Decisiones aprobadas

- **Hilo colapsado por defecto (Duda 1):** La sección de comentarios en `SocialFeedCard` comienza colapsada por defecto y se despliega/colapsa al pulsar el botón accesible *"Comentar"* (mostrando el contador numérico cuando `comments.length > 0`).
- **Borrado ágil de comentario propio (Duda 2):** Al pulsar el botón de eliminar en un comentario propio, se elimina directamente con feedback inmediato (`toast.success('Comentario eliminado')`) sin abrir un diálogo `ConfirmDialog` intermedio.
