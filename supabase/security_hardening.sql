-- ==============================================================================
-- HOARDEX — Script Idempotente de Endurecimiento de Seguridad (Supabase / PG 15+)
-- Aplica RLS estricto, aislamiento multi-tenant con (select auth.uid()),
-- validación de Storage para avatares e índices compuestos de rendimiento.
-- Seguro para ejecutar múltiples veces sobre proyectos nuevos o existentes.
-- ==============================================================================

begin;

-- ==============================================================================
-- 0. SINCRONIZACIÓN IDEMPOTENTE DE COLUMNAS DE public.saved_items
-- Garantiza que todas las columnas enviadas por mapSavedItemToRow existan.
-- ==============================================================================

create table if not exists public.saved_items (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  external_id text,
  title text not null,
  subtitle text,
  release_year integer,
  cover_url text,
  fallback_cover_url text,
  provider text not null default 'manual',
  subcollection text not null default 'Otros',
  source_collection_name text,
  source_owner_username text,
  source_owner_name text,
  meta jsonb not null default '{}'::jsonb,
  saved_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.saved_items
  add column if not exists external_id text,
  add column if not exists subtitle text,
  add column if not exists release_year integer,
  add column if not exists cover_url text,
  add column if not exists fallback_cover_url text,
  add column if not exists provider text not null default 'manual',
  add column if not exists subcollection text not null default 'Otros',
  add column if not exists source_collection_name text,
  add column if not exists source_owner_username text,
  add column if not exists source_owner_name text,
  add column if not exists meta jsonb not null default '{}'::jsonb,
  add column if not exists saved_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- ==============================================================================
-- 1. ACTIVACIÓN OBLIGATORIA DE ROW LEVEL SECURITY (RLS) EN TODAS LAS TABLAS
-- ==============================================================================

alter table if exists public.profiles enable row level security;
alter table if exists public.collections enable row level security;
alter table if exists public.items enable row level security;
alter table if exists public.gamification_state enable row level security;
alter table if exists public.friendships enable row level security;
alter table if exists public.feed_likes enable row level security;
alter table if exists public.feed_comments enable row level security;
alter table if exists public.saved_items enable row level security;

-- Endurecimiento preventivo si existieran tablas heredadas social_* en algún entorno
do $$
begin
  if to_regclass('public.social_events') is not null then
    execute 'alter table public.social_events enable row level security';
  end if;
  if to_regclass('public.social_likes') is not null then
    execute 'alter table public.social_likes enable row level security';
  end if;
  if to_regclass('public.social_comments') is not null then
    execute 'alter table public.social_comments enable row level security';
  end if;
end $$;

-- ==============================================================================
-- 2. POLÍTICAS RLS ENDURECIDAS (PATRÓN (select auth.uid()) + ROLES EXPLÍCITOS)
-- ==============================================================================

-- 2.1 public.profiles
-- anon solo lee perfiles explícitamente públicos; authenticated puede buscar
-- usuarios para solicitudes de amistad o leer su propio perfil.
drop policy if exists "profiles_select_policy" on public.profiles;
drop policy if exists "profiles_select_anon_policy" on public.profiles;
drop policy if exists "profiles_select_authenticated_policy" on public.profiles;

create policy "profiles_select_anon_policy" on public.profiles
  for select to anon
  using (is_public = true);

create policy "profiles_select_authenticated_policy" on public.profiles
  for select to authenticated
  using (is_public = true or (select auth.uid()) = id or (select auth.uid()) is not null);

drop policy if exists "profiles_insert_policy" on public.profiles;
create policy "profiles_insert_policy" on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_policy" on public.profiles;
create policy "profiles_update_policy" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_delete_policy" on public.profiles;
create policy "profiles_delete_policy" on public.profiles
  for delete to authenticated
  using ((select auth.uid()) = id);

-- 2.2 public.collections
-- Colecciones privadas (is_public = false) nunca son accesibles a anon ni a terceros.
drop policy if exists "collections_select_policy" on public.collections;
drop policy if exists "collections_select_anon_policy" on public.collections;
drop policy if exists "collections_select_authenticated_policy" on public.collections;

create policy "collections_select_anon_policy" on public.collections
  for select to anon
  using (
    is_public = true
    and exists (
      select 1 from public.profiles p
      where p.id = collections.user_id and p.is_public = true
    )
  );

create policy "collections_select_authenticated_policy" on public.collections
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or (
      is_public = true
      and (
        exists (
          select 1 from public.profiles p
          where p.id = collections.user_id and p.is_public = true
        )
        or exists (
          select 1 from public.friendships f
          where f.status = 'accepted'
            and (
              (f.requester_id = (select auth.uid()) and f.addressee_id = collections.user_id)
              or (f.addressee_id = (select auth.uid()) and f.requester_id = collections.user_id)
            )
        )
      )
    )
  );

drop policy if exists "collections_insert_policy" on public.collections;
create policy "collections_insert_policy" on public.collections
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "collections_update_policy" on public.collections;
create policy "collections_update_policy" on public.collections
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "collections_delete_policy" on public.collections;
create policy "collections_delete_policy" on public.collections
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 2.3 public.items
-- Ítems de colecciones privadas nunca son visibles para anon ni terceros;
-- escritura validada también contra la propiedad de collection_id (anti-IDOR).
drop policy if exists "items_select_policy" on public.items;
drop policy if exists "items_select_anon_policy" on public.items;
drop policy if exists "items_select_authenticated_policy" on public.items;

create policy "items_select_anon_policy" on public.items
  for select to anon
  using (
    exists (
      select 1 from public.collections c
      join public.profiles p on p.id = c.user_id
      where c.id = items.collection_id
        and c.is_public = true
        and p.is_public = true
    )
  );

create policy "items_select_authenticated_policy" on public.items
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.collections c
      where c.id = items.collection_id
        and c.is_public = true
        and (
          exists (
            select 1 from public.profiles p
            where p.id = c.user_id and p.is_public = true
          )
          or exists (
            select 1 from public.friendships f
            where f.status = 'accepted'
              and (
                (f.requester_id = (select auth.uid()) and f.addressee_id = c.user_id)
                or (f.addressee_id = (select auth.uid()) and f.requester_id = c.user_id)
              )
          )
        )
    )
  );

drop policy if exists "items_insert_policy" on public.items;
create policy "items_insert_policy" on public.items
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.collections c
      where c.id = items.collection_id and c.user_id = (select auth.uid())
    )
  );

drop policy if exists "items_update_policy" on public.items;
create policy "items_update_policy" on public.items
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.collections c
      where c.id = items.collection_id and c.user_id = (select auth.uid())
    )
  );

drop policy if exists "items_delete_policy" on public.items;
create policy "items_delete_policy" on public.items
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 2.4 public.gamification_state
-- El estado de usuarios con perfil privado solo lo ve su propietario o amigos aceptados.
drop policy if exists "gamification_state_select_policy" on public.gamification_state;
drop policy if exists "gamification_state_select_anon_policy" on public.gamification_state;
drop policy if exists "gamification_state_select_authenticated_policy" on public.gamification_state;

create policy "gamification_state_select_anon_policy" on public.gamification_state
  for select to anon
  using (
    exists (
      select 1 from public.profiles p
      where p.id = gamification_state.user_id and p.is_public = true
    )
  );

create policy "gamification_state_select_authenticated_policy" on public.gamification_state
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.profiles p
      where p.id = gamification_state.user_id and p.is_public = true
    )
    or exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and (
          (f.requester_id = (select auth.uid()) and f.addressee_id = gamification_state.user_id)
          or (f.addressee_id = (select auth.uid()) and f.requester_id = gamification_state.user_id)
        )
    )
  );

drop policy if exists "gamification_state_insert_policy" on public.gamification_state;
create policy "gamification_state_insert_policy" on public.gamification_state
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "gamification_state_update_policy" on public.gamification_state;
create policy "gamification_state_update_policy" on public.gamification_state
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "gamification_state_delete_policy" on public.gamification_state;
create policy "gamification_state_delete_policy" on public.gamification_state
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 2.5 public.saved_items (100% privada del propietario, nunca expuesta a anon ni terceros)
drop policy if exists "saved_items_owner_policy" on public.saved_items;
drop policy if exists "saved_items_select_policy" on public.saved_items;
drop policy if exists "saved_items_insert_policy" on public.saved_items;
drop policy if exists "saved_items_update_policy" on public.saved_items;
drop policy if exists "saved_items_delete_policy" on public.saved_items;

create policy "saved_items_select_policy" on public.saved_items
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "saved_items_insert_policy" on public.saved_items
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "saved_items_update_policy" on public.saved_items
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "saved_items_delete_policy" on public.saved_items
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 2.6 public.friendships (solo authenticated involucrados)
drop policy if exists "friendships_select_policy" on public.friendships;
create policy "friendships_select_policy" on public.friendships
  for select to authenticated
  using ((select auth.uid()) = requester_id or (select auth.uid()) = addressee_id);

drop policy if exists "friendships_insert_policy" on public.friendships;
create policy "friendships_insert_policy" on public.friendships
  for insert to authenticated
  with check ((select auth.uid()) = requester_id and status = 'pending');

drop policy if exists "friendships_update_policy" on public.friendships;
create policy "friendships_update_policy" on public.friendships
  for update to authenticated
  using ((select auth.uid()) = addressee_id)
  with check ((select auth.uid()) = addressee_id and status = 'accepted');

drop policy if exists "friendships_delete_policy" on public.friendships;
create policy "friendships_delete_policy" on public.friendships
  for delete to authenticated
  using ((select auth.uid()) = requester_id or (select auth.uid()) = addressee_id);

-- 2.7 public.feed_likes (propietarios, amigos aceptados o perfiles públicos de la comunidad)
drop policy if exists "feed_likes_select_policy" on public.feed_likes;
create policy "feed_likes_select_policy" on public.feed_likes
  for select to authenticated
  using (
    (select auth.uid()) = target_owner_id
    or exists (
      select 1 from public.profiles p
      where p.id = feed_likes.target_owner_id and p.is_public = true
    )
    or exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and (
          (f.requester_id = (select auth.uid()) and f.addressee_id = feed_likes.target_owner_id)
          or (f.addressee_id = (select auth.uid()) and f.requester_id = feed_likes.target_owner_id)
        )
    )
  );

drop policy if exists "feed_likes_insert_policy" on public.feed_likes;
create policy "feed_likes_insert_policy" on public.feed_likes
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      (select auth.uid()) = target_owner_id
      or exists (
        select 1 from public.profiles p
        where p.id = feed_likes.target_owner_id and p.is_public = true
      )
      or exists (
        select 1 from public.friendships f
        where f.status = 'accepted'
          and (
            (f.requester_id = (select auth.uid()) and f.addressee_id = feed_likes.target_owner_id)
            or (f.addressee_id = (select auth.uid()) and f.requester_id = feed_likes.target_owner_id)
          )
      )
    )
  );

drop policy if exists "feed_likes_delete_policy" on public.feed_likes;
create policy "feed_likes_delete_policy" on public.feed_likes
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 2.8 public.feed_comments (propietarios, amigos aceptados o perfiles públicos de la comunidad)
drop policy if exists "feed_comments_select_policy" on public.feed_comments;
create policy "feed_comments_select_policy" on public.feed_comments
  for select to authenticated
  using (
    (select auth.uid()) = target_owner_id
    or exists (
      select 1 from public.profiles p
      where p.id = feed_comments.target_owner_id and p.is_public = true
    )
    or exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and (
          (f.requester_id = (select auth.uid()) and f.addressee_id = feed_comments.target_owner_id)
          or (f.addressee_id = (select auth.uid()) and f.requester_id = feed_comments.target_owner_id)
        )
    )
  );

drop policy if exists "feed_comments_insert_policy" on public.feed_comments;
create policy "feed_comments_insert_policy" on public.feed_comments
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      (select auth.uid()) = target_owner_id
      or exists (
        select 1 from public.profiles p
        where p.id = feed_comments.target_owner_id and p.is_public = true
      )
      or exists (
        select 1 from public.friendships f
        where f.status = 'accepted'
          and (
            (f.requester_id = (select auth.uid()) and f.addressee_id = feed_comments.target_owner_id)
            or (f.addressee_id = (select auth.uid()) and f.requester_id = feed_comments.target_owner_id)
          )
      )
    )
  );

drop policy if exists "feed_comments_delete_policy" on public.feed_comments;
create policy "feed_comments_delete_policy" on public.feed_comments
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ==============================================================================
-- 3. PRINCIPIO DE MENOR PRIVILEGIO (GRANTS & REVOKES)
-- ==============================================================================

grant usage on schema public to anon, authenticated;

revoke all on public.saved_items from anon;
revoke all on public.friendships from anon;
revoke all on public.feed_likes from anon;
revoke all on public.feed_comments from anon;

revoke insert, update, delete on public.profiles, public.collections, public.items, public.gamification_state from anon;

grant select on public.profiles, public.collections, public.items, public.gamification_state to anon, authenticated;
grant insert, update, delete on public.profiles, public.collections, public.items, public.gamification_state to authenticated;
grant select, insert, update, delete on public.saved_items, public.friendships to authenticated;
grant select, insert, delete on public.feed_likes, public.feed_comments to authenticated;

-- ==============================================================================
-- 4. STORAGE BUCKET `avatars` ENDURECIDO (CARPETA POR USUARIO + MIME + TAMAÑO)
-- ==============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars_public_select_policy" on storage.objects;
create policy "avatars_public_select_policy" on storage.objects
  for select to public
  using (bucket_id = 'avatars');

drop policy if exists "avatars_authenticated_insert_policy" on storage.objects;
create policy "avatars_authenticated_insert_policy" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and lower(storage.extension(name)) in ('jpg', 'jpeg', 'png', 'webp')
    and (
      metadata->>'mimetype' is null
      or lower(metadata->>'mimetype') in ('image/jpeg', 'image/png', 'image/webp')
    )
  );

drop policy if exists "avatars_authenticated_update_policy" on storage.objects;
create policy "avatars_authenticated_update_policy" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and lower(storage.extension(name)) in ('jpg', 'jpeg', 'png', 'webp')
    and (
      metadata->>'mimetype' is null
      or lower(metadata->>'mimetype') in ('image/jpeg', 'image/png', 'image/webp')
    )
  );

drop policy if exists "avatars_authenticated_delete_policy" on storage.objects;
create policy "avatars_authenticated_delete_policy" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ==============================================================================
-- 5. TRIGGER DE ALTA DE USUARIO CON SANITIZACIÓN DE AVATAR Y SEARCH_PATH FIJO
-- ==============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_username text;
  final_username text;
  full_name text;
  avatar text;
  suffix int;
begin
  full_name := coalesce(
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    split_part(new.email, '@', 1)
  );

  avatar := coalesce(
    new.raw_user_meta_data->>'avatar_url',
    new.raw_user_meta_data->>'picture',
    null
  );

  if avatar is not null and avatar !~* '^https?://' then
    avatar := null;
  end if;

  base_username := lower(regexp_replace(split_part(new.email, '@', 1), '[^a-z0-9_]', '_', 'g'));
  if char_length(base_username) < 3 then
    base_username := rpad(base_username, 3, '_');
  end if;
  base_username := substring(base_username from 1 for 14);

  final_username := base_username;

  while exists (select 1 from public.profiles where username = final_username) loop
    suffix := floor(random() * 9000 + 1000)::int;
    final_username := substring(base_username from 1 for 14) || '_' || suffix;
  end loop;

  insert into public.profiles (id, username, display_name, avatar_url, is_public, created_at, updated_at)
  values (new.id, final_username, left(full_name, 50), avatar, true, now(), now())
  on conflict (id) do nothing;

  return new;
end;
$$;

-- ==============================================================================
-- 6. ÍNDICES COMPUESTOS PARA CONSULTAS RLS Y FEEDS DE PRODUCCIÓN
-- ==============================================================================

create index if not exists idx_collections_user_updated_at
  on public.collections (user_id, updated_at desc);

create index if not exists idx_collections_user_public
  on public.collections (user_id, is_public);

create index if not exists idx_items_user_updated_at
  on public.items (user_id, updated_at desc);

create index if not exists idx_items_collection_updated_at
  on public.items (collection_id, updated_at desc);

create index if not exists idx_items_collection_user
  on public.items (collection_id, user_id);

create index if not exists idx_saved_items_user_subcollection
  on public.saved_items (user_id, subcollection);

create index if not exists idx_saved_items_user_saved_at
  on public.saved_items (user_id, saved_at desc);

create index if not exists idx_friendships_requester_status
  on public.friendships (requester_id, status);

create index if not exists idx_friendships_addressee_status
  on public.friendships (addressee_id, status);

create index if not exists idx_feed_likes_owner_created
  on public.feed_likes (target_owner_id, created_at desc);

create index if not exists idx_feed_comments_owner_created
  on public.feed_comments (target_owner_id, created_at desc);

create index if not exists idx_feed_comments_event_created
  on public.feed_comments (target_event_id, created_at asc);

create index if not exists idx_gamification_state_updated_at
  on public.gamification_state (updated_at desc);

-- ==============================================================================
-- 7. STORAGE BUCKET `covers` ENDURECIDO (CARPETA POR USUARIO + 3 MB + MIME)
-- ==============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'covers',
  'covers',
  true,
  3145728,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "covers_public_select_policy" on storage.objects;
create policy "covers_public_select_policy" on storage.objects
  for select to public
  using (bucket_id = 'covers');

drop policy if exists "covers_authenticated_insert_policy" on storage.objects;
create policy "covers_authenticated_insert_policy" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and lower(storage.extension(name)) in ('jpg', 'jpeg', 'png', 'webp')
    and (
      metadata->>'mimetype' is null
      or lower(metadata->>'mimetype') in ('image/jpeg', 'image/png', 'image/webp')
    )
  );

drop policy if exists "covers_authenticated_update_policy" on storage.objects;
create policy "covers_authenticated_update_policy" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and lower(storage.extension(name)) in ('jpg', 'jpeg', 'png', 'webp')
    and (
      metadata->>'mimetype' is null
      or lower(metadata->>'mimetype') in ('image/jpeg', 'image/png', 'image/webp')
    )
  );

drop policy if exists "covers_authenticated_delete_policy" on storage.objects;
create policy "covers_authenticated_delete_policy" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ==============================================================================
-- 8. GRANTS Y POLÍTICAS RLS DE PROPIETARIO PARA gamification_state Y user_achievements
-- Garantiza permisos explícitos para usuarios autenticados en el primer arranque.
-- ==============================================================================

grant select, insert, update, delete on table public.gamification_state to authenticated;

alter table if exists public.gamification_state enable row level security;

drop policy if exists "gamification_state_owner_select_policy" on public.gamification_state;
create policy "gamification_state_owner_select_policy" on public.gamification_state
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "gamification_state_owner_insert_policy" on public.gamification_state;
create policy "gamification_state_owner_insert_policy" on public.gamification_state
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "gamification_state_owner_update_policy" on public.gamification_state;
create policy "gamification_state_owner_update_policy" on public.gamification_state
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "gamification_state_owner_delete_policy" on public.gamification_state;
create policy "gamification_state_owner_delete_policy" on public.gamification_state
  for delete to authenticated
  using ((select auth.uid()) = user_id);

do $$
begin
  if to_regclass('public.user_achievements') is not null then
    execute 'grant select, insert, update, delete on table public.user_achievements to authenticated';
    execute 'alter table public.user_achievements enable row level security';
    execute 'drop policy if exists "user_achievements_owner_select_policy" on public.user_achievements';
    execute 'create policy "user_achievements_owner_select_policy" on public.user_achievements for select to authenticated using ((select auth.uid()) = user_id)';
    execute 'drop policy if exists "user_achievements_owner_insert_policy" on public.user_achievements';
    execute 'create policy "user_achievements_owner_insert_policy" on public.user_achievements for insert to authenticated with check ((select auth.uid()) = user_id)';
    execute 'drop policy if exists "user_achievements_owner_update_policy" on public.user_achievements';
    execute 'create policy "user_achievements_owner_update_policy" on public.user_achievements for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)';
    execute 'drop policy if exists "user_achievements_owner_delete_policy" on public.user_achievements';
    execute 'create policy "user_achievements_owner_delete_policy" on public.user_achievements for delete to authenticated using ((select auth.uid()) = user_id)';
  end if;
end $$;

commit;
