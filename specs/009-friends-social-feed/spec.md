# Spec 009 — Buscador de Usuarios, Sistema de Amistades y Feed de Actividad estilo Letterboxd
Estado: implementada

---

## Contexto y objetivo

Tras completar la **Spec 008** (autenticación OAuth multi-proveedor, perfiles públicos `/u/:username`, subida de avatar y visibilidad granular por colección), Hoardex cuenta con la base de identidad y privacidad necesaria para dar el siguiente paso dentro de la **Etapa 2: Red Social estilo Letterboxd**.

El objetivo de la **Spec 009** es permitir que los coleccionistas descubran a otros usuarios públicos, establezcan vínculos de amistad bidireccionales mediante solicitudes (*pendiente* / *aceptada*) y consulten un **feed cronológico de actividad social** en `/social` donde seguir en tiempo real los nuevos ítems, completados, valoraciones, reseñas y logros desbloqueados por sus amigos.

Todo ello manteniendo intactos los principios innegociables de la constitución:
1. **Local-First:** El modo invitado y el catálogo local siguen operando al 100% sin cuenta ni conexión. En `/social`, los usuarios sin sesión o sin conexión ven una invitación clara a iniciar sesión.
2. **Privacidad por diseño:** El feed social y el buscador respetan estrictamente las banderas de visibilidad (`is_public` del perfil y de cada colección). Nunca se exponen colecciones privadas, ítems de colecciones privadas, historial de XP privado ni *Hoardex Wrapped*.
3. **Pureza matemática y tipado estricto:** Cero `any`, lógica de construcción/ordenación del feed y estados de amistad en funciones puras dentro de `core/` con tests en Vitest, y contratos explícitos en `src/interfaces/`.

---

## Usuarios

- **Usuario invitado / sin conexión:** Accede a `/social` desde la cabecera y visualiza una pantalla amigable explicando las funciones sociales e invitándole a iniciar sesión o crear cuenta.
- **Coleccionista conectado:** Busca a otros usuarios por `@username` o nombre visible, envía o responde solicitudes de amistad, gestiona su lista de amigos y explora el feed de actividad reciente de su círculo.
- **Amigo aceptado:** Comparte su actividad pública (altas y completados en colecciones públicas, puntuaciones con estrellas, notas/reseñas y logros) en el feed de sus amigos, manteniendo ocultas sus colecciones privadas y su *Hoardex Wrapped*.

---

## Historias de usuario

- **HU-01.** Como usuario autenticado, quiero buscar otros coleccionistas por su `@username` o nombre visible para encontrar a mis amigos en Hoardex.
- **HU-02.** Como usuario autenticado, quiero enviar solicitudes de amistad a perfiles públicos y ver claramente el estado de cada relación (*Añadir amigo*, *Solicitud enviada*, *Aceptar / Rechazar*, *Amigos*).
- **HU-03.** Como usuario autenticado, quiero recibir un indicador visual (badge numérico) en la navegación cuando tenga solicitudes de amistad pendientes para responderlas sin olvidarlas.
- **HU-04.** Como usuario autenticado, quiero aceptar, rechazar o cancelar solicitudes y eliminar amistades existentes desde `/social`.
- **HU-05.** Como usuario autenticado, quiero consultar en `/social` un feed cronológico estilo Letterboxd con la actividad pública reciente de mis amigos (ítems añadidos/completados con portada, estrellas y reseña, y logros desbloqueados) y navegar con un clic a su perfil `/u/:username`.
- **HU-06.** Como usuario, quiero tener la garantía absoluta de que mis colecciones privadas (`is_public = false`) y mi *Hoardex Wrapped* nunca aparezcan en el feed social de mis amigos ni en el buscador.

---

## Definiciones

| Término | Significado en Hoardex |
|---|---|
| **Amistad (`Friendship`)** | Relación bidireccional única entre dos perfiles (`requester_id` y `addressee_id`), con estado `'pending'` o `'accepted'`. |
| **Estado de relación (`RelationshipStatus`)** | Estado derivado desde la perspectiva del usuario actual respecto a otro perfil: `'none'`, `'pending_sent'`, `'pending_received'`, `'accepted'`. |
| **Evento de actividad (`SocialFeedEvent`)** | Elemento normalizado del feed cronológico en `/social`: puede representar actividad de catálogo (`'item_added'`, `'item_completed'`) o desbloqueo de logro (`'achievement_unlocked'`). |
| **Buscador de usuarios** | Consulta sobre perfiles con `is_public = true` filtrando por coincidencia parcial insensible a mayúsculas en `username` o `display_name`. |

---

## Requisitos funcionales (Sintaxis EARS)

### RF-01 — Esquema SQL de Amistades, Permisos `GRANT` y Políticas RLS (`supabase/schema.sql`)

- **RF-01.1** El sistema debe definir en `supabase/schema.sql` la tabla `public.friendships`:
  - `id` UUID `PRIMARY KEY DEFAULT gen_random_uuid()`.
  - `requester_id` UUID `NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE`.
  - `addressee_id` UUID `NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE`.
  - `status` text `NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted'))`.
  - `created_at` timestamptz `NOT NULL DEFAULT now()`.
  - `updated_at` timestamptz `NOT NULL DEFAULT now()`.
  - Restricción `CHECK (requester_id <> addressee_id)` para impedir auto-amistades.
- **RF-01.2** El sistema debe crear un índice único funcional sobre `(LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id))` para garantizar que solo exista una fila de amistad entre dos usuarios sin importar quién inició la solicitud.
- **RF-01.3** El sistema debe añadir índices auxiliares sobre `requester_id`, `addressee_id` y `status` para consultas eficientes de solicitudes y amigos.
- **RF-01.4** El sistema debe otorgar permisos explícitos `GRANT SELECT, INSERT, UPDATE, DELETE ON public.friendships TO authenticated;` y habilitar RLS en `public.friendships`.
- **RF-01.5** El sistema debe configurar políticas RLS estrictas en `public.friendships`:
  - `SELECT`: Permitido únicamente a los participantes (`auth.uid() = requester_id OR auth.uid() = addressee_id`).
  - `INSERT`: Permitido únicamente al solicitante autenticado (`auth.uid() = requester_id`) y exigiendo `status = 'pending'`.
  - `UPDATE`: Permitido únicamente al destinatario (`auth.uid() = addressee_id`) para aceptar la solicitud (`status = 'accepted'`).
  - `DELETE`: Permitido únicamente a cualquiera de los dos participantes (`auth.uid() = requester_id OR auth.uid() = addressee_id`) para cancelar, rechazar o eliminar la amistad.

### RF-02 — Contratos, Lógica Pura y Mappers (`src/interfaces/` y `core/`)

- **RF-02.1** El sistema debe definir contratos explícitos en `src/interfaces/social.interface.ts` (con cero `any`): `FriendshipStatus`, `FriendshipRow`, `Friendship`, `RelationshipStatus`, `UserSearchResult`, `SocialFeedEventType` y `SocialFeedEvent`.
- **RF-02.2** El sistema debe implementar mappers puros bidireccionales `mapFriendshipRowToFriendship` y `mapFriendshipToRow` en `core/` con tests unitarios en Vitest.
- **RF-02.3** El sistema debe implementar funciones puras para derivar el estado de relación (`getRelationshipStatus(friendships, currentUserId, targetUserId)`), separar solicitudes recibidas pendientes, enviadas pendientes y amigos aceptados.
- **RF-02.4** El sistema debe implementar un constructor puro del feed social (`buildSocialFeed(params)`) que reciba exclusivamente los datos públicos de los amigos aceptados (perfiles públicos, colecciones públicas `isPublic !== false`, sus ítems públicos y logros desbloqueados), genere un único evento por ítem (`'item_completed'` con `updatedAt` si `item.xpAwarded === true`, o `'item_added'` con `createdAt` en caso contrario), ordene descendentemente por marca temporal (`timestamp`) y limite el resultado a los últimos `limit = 30` eventos por defecto, filtrando cualquier colección privada o ítem huérfano.

### RF-03 — Buscador de Usuarios y Gestión de Amistades (`/social`)

- **RF-03.1** Cuando el usuario esté autenticado en `/social`, el sistema debe ofrecer un buscador accesible por `@username` o `displayName` que consulte perfiles públicos (`is_public = true`) excluyendo al propio usuario.
- **RF-03.2** Para cada resultado de búsqueda, el sistema debe mostrar `<UserAvatar />`, `displayName`, `@username`, bio breve (si existe) y un botón de acción contextual según `RelationshipStatus`:
  - `'none'`: botón *"Añadir amigo"*.
  - `'pending_sent'`: indicador/botón *"Solicitud enviada"* (con opción accesible de cancelar).
  - `'pending_received'`: botones *"Aceptar"* y *"Rechazar"*.
  - `'accepted'`: enlace directo a `/u/:username` y badge *"Amigos"*.
- **RF-03.3** El sistema debe mostrar en `/social` las secciones de **Solicitudes pendientes** (recibidas, con acciones *Aceptar* / *Rechazar*) y **Mis amigos** (con acceso rápido a `/u/:username` y opción accesible para *Eliminar amigo* con confirmación).
- **RF-03.4** El sistema debe mostrar un badge numérico accesible con el recuento de solicitudes de amistad recibidas pendientes en la navegación hacia `/social` dentro de `Header.tsx` cuando haya al menos una solicitud pendiente.

### RF-04 — Feed Social estilo Letterboxd (`/social`)

- **RF-04.1** El sistema debe registrar la ruta `/social` y añadir un enlace accesible (*"Social"* con icono representativo y badge de pendientes si aplica) en la barra superior (`Header.tsx`).
- **RF-04.2** Cuando el usuario acceda a `/social` en modo invitado (`!user`) o sin Supabase configurado (`!isSupabaseConfigured`), el sistema debe mostrar un estado amigable (`EmptyState`) invitando a iniciar sesión o configurar conexión para conectar con amigos.
- **RF-04.3** Cuando el usuario esté autenticado, el sistema debe mostrar el feed cronológico ordenado por fecha más reciente con la actividad pública de sus amigos aceptados:
  - **Actividad de ítems:** Ítems recién añadidos (`createdAt`) o completados (`xpAwarded === true` con `updatedAt`) dentro de colecciones públicas (`isPublic !== false`), mostrando avatar y `@username` del amigo (enlazados a `/u/:username`), acción realizada, título del ítem, portada (`CoverImage`), nombre y color de la colección, valoración en estrellas (`StarRating` solo lectura si existe), reseña/nota (si existe) y fecha relativa/legible.
  - **Actividad de logros:** Logros desbloqueados recientemente por amigos (`unlockedAchievements`), mostrando avatar y `@username` del amigo, título/icono del logro y fecha.
- **RF-04.4** Si el usuario autenticado aún no tiene amigos o sus amigos no tienen actividad pública reciente, el sistema debe mostrar un estado vacío amigable invitándole a usar el buscador de usuarios.
- **RF-04.5** El sistema debe garantizar que en ningún caso se muestren en el feed social ítems de colecciones con `isPublic === false`, retos personales, historial privado de XP ni datos de *Hoardex Wrapped*.

---

## Requisitos no funcionales

- **RNF-01 (Arquitectura Local-First & Resiliencia):** En modo invitado o sin conexión (`isSupabaseConfigured === false`), el resto de Hoardex funciona con normalidad y `/social` muestra un estado informativo no bloqueante.
- **RNF-02 (Cero `any` y Tipado Estricto):** Todos los contratos sociales, hooks, stores y componentes deben compilar bajo TypeScript estricto sin `any` ni `as any`.
- **RNF-03 (Pureza y Cobertura de Tests en Vitest):** Toda lógica pura (`mappers`, derivación de relaciones, `buildSocialFeed`) y los componentes/páginas críticas (`SocialPage`, buscador, tarjetas de feed) deben contar con tests unitarios al 100% en Vitest.
- **RNF-04 (Accesibilidad WCAG 2.1 AA y Responsive):** Navegación por teclado, etiquetas ARIA claras, contraste adecuado en modo claro y oscuro, y diseño *mobile-first*.
- **RNF-05 (Puerta de Calidad):** `npx tsc --noEmit`, `npm run lint`, `npm run test` y `npm run build` en verde sin errores ni advertencias.

---

## Casos límite

- **CL-01 (Solicitud simultánea cruzada):** Si el usuario A envía solicitud a B y B intenta enviar solicitud a A al mismo tiempo, el índice único funcional sobre `(LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id))` impide duplicados en base de datos y la UI maneja el conflicto informando o refrescando la relación.
- **CL-02 (Auto-solicitud):** La restricción `CHECK (requester_id <> addressee_id)` y el filtro del buscador impiden que un usuario se envíe una solicitud a sí mismo.
- **CL-03 (Amigo con perfil privado o colección privada):** Si un amigo aceptado cambia su perfil a privado (`is_public = false`) o marca una colección como privada (`is_public = false`), la RLS de Supabase y el filtro puro `buildSocialFeed` excluyen automáticamente esa actividad del feed.
- **CL-04 (Rechazo o eliminación de amistad):** Al rechazar una solicitud recibida o eliminar una amistad existente, la fila se elimina de `friendships`, permitiendo que cualquiera de los dos pueda volver a enviar una solicitud en el futuro.
- **CL-05 (Ítem sin portada o sin reseña):** Las tarjetas del feed renderizan `<CoverImage />` con placeholder defensivo si `coverUrl` es nulo y omiten estrellas/reseña limpiamente si no existen.

---

## Fuera de alcance

- Comentarios, "Me gusta" o reacciones sobre ítems o reseñas de amigos (posible Spec futura).
- Notificaciones push en tiempo real o sistema de mensajería privada / chat.
- Bloqueo permanente de usuarios (*Blocklist*).
- Paginación infinita compleja en servidor (se cargará una ventana acotada de actividad reciente).

---

## Criterios de finalización

- [x] `supabase/schema.sql` actualizado con tabla `friendships`, índice único funcional, `GRANT` explícitos y políticas RLS.
- [x] Contratos en `src/interfaces/social.interface.ts` definidos sin `any`.
- [x] Funciones puras de relaciones, mappers y constructor del feed (`buildSocialFeed`) implementadas en `src/features/social/core/` con tests al 100% en Vitest.
- [x] Hooks/store de amistades, búsqueda de usuarios y feed social implementados con manejo defensivo de errores y estados de carga.
- [x] Página `/social` implementada y accesible desde `Header.tsx` (incluyendo badge de solicitudes pendientes).
- [x] Suite completa (`npx tsc --noEmit`, `npm run lint`, `npm run test`, `npm run build`) en verde sin errores ni advertencias.

---

## Decisiones de diseño acordadas

1. **Ventana del feed (Duda 1):** `buildSocialFeed` limita el resultado a los últimos **30 eventos** ordenados descendentemente por `timestamp` (`limit = 30` por defecto).
2. **Solo actividad de amigos (Duda 2):** El feed en `/social` muestra exclusivamente la actividad pública de los **amigos aceptados**, sin intercalar la actividad propia del usuario.
3. **Un único evento por ítem (Duda 3):** Cada ítem público genera un único evento en el feed para evitar duplicados: `'item_completed'` (con fecha `updatedAt`) si `item.xpAwarded === true`, o `'item_added'` (con fecha `createdAt`) en caso contrario.
