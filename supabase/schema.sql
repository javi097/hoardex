-- ==============================================================================
-- HOARDEX — Database Schema & Row Level Security (RLS)
-- Supabase PostgreSQL 15+
-- ==============================================================================

-- 1. TABLA: profiles
-- Almacena la identidad pública, @username, biografía y cosméticos equipados de cada usuario registrado.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) >= 1 and char_length(display_name) <= 50),
  avatar_url text,
  bio text check (char_length(bio) <= 280),
  is_public boolean not null default true,
  equipped_frame_id text,
  equipped_title_id text,
  equipped_preset_avatar_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists equipped_frame_id text;
alter table public.profiles add column if not exists equipped_title_id text;
alter table public.profiles add column if not exists equipped_preset_avatar_id text;

-- 2. TABLA: collections
-- Almacena las colecciones creadas por cada usuario con bandera de visibilidad.
create table if not exists public.collections (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  icon text not null,
  accent_color text not null,
  provider text not null default 'manual',
  statuses jsonb not null default '[]'::jsonb,
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. TABLA: items
-- Almacena los ítems individuales catalogados en cada colección.
create table if not exists public.items (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  collection_id text not null references public.collections(id) on delete cascade,
  title text not null,
  subtitle text,
  release_year integer,
  cover_url text,
  status_id text not null,
  rating numeric(2,1),
  notes text,
  meta jsonb not null default '{}'::jsonb,
  xp_awarded boolean not null default false,
  review_xp_awarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. TABLA: gamification_state
-- Almacena el progreso consolidado de experiencia, rachas, logros y retos por usuario.
create table if not exists public.gamification_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  total_xp integer not null default 0,
  streak jsonb not null default '{"currentStreak": 0, "longestStreak": 0, "lastActivityDate": null, "isActiveToday": false}'::jsonb,
  unlocked_achievements jsonb not null default '[]'::jsonb,
  claimed_challenge_ids jsonb not null default '[]'::jsonb,
  rewarded_collection_ids jsonb not null default '[]'::jsonb,
  xp_history jsonb not null default '[]'::jsonb,
  equipped_frame_id text,
  equipped_title_id text,
  equipped_preset_avatar_id text,
  updated_at timestamptz not null default now()
);

alter table public.gamification_state add column if not exists equipped_frame_id text;
alter table public.gamification_state add column if not exists equipped_title_id text;
alter table public.gamification_state add column if not exists equipped_preset_avatar_id text;

-- 5. TABLA: friendships
-- Almacena solicitudes y relaciones de amistad entre usuarios.
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> addressee_id)
);

-- ==============================================================================
-- TRIGGER & FUNCIÓN: handle_new_user()
-- Crea automáticamente el perfil inicial al registrarse un usuario vía email u OAuth.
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
  -- Extraer nombre y avatar desde raw_user_meta_data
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

  -- Sanitizar base para @username: solo minúsculas [a-z0-9_], truncar a 14 chars
  base_username := lower(regexp_replace(split_part(new.email, '@', 1), '[^a-z0-9_]', '_', 'g'));
  if char_length(base_username) < 3 then
    base_username := rpad(base_username, 3, '_');
  end if;
  base_username := substring(base_username from 1 for 14);

  final_username := base_username;

  -- Resolver colisiones deterministas si el username ya existe
  while exists (select 1 from public.profiles where username = final_username) loop
    suffix := floor(random() * 9000 + 1000)::int;
    final_username := substring(base_username from 1 for 14) || '_' || suffix;
  end loop;

  insert into public.profiles (id, username, display_name, avatar_url, is_public, created_at, updated_at)
  values (new.id, final_username, full_name, avatar, true, now(), now())
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Disparador tras inserción de usuario en auth.users
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ==============================================================================

alter table public.profiles enable row level security;
alter table public.collections enable row level security;
alter table public.items enable row level security;
alter table public.gamification_state enable row level security;

-- 1. Políticas para profiles
-- Los usuarios autenticados pueden leer perfiles básicos para buscar por @username o ver amigos;
-- los visitantes anónimos solo leen perfiles públicos (is_public = true).
drop policy if exists "profiles_select_policy" on public.profiles;
create policy "profiles_select_policy" on public.profiles
  for select using (
    is_public = true
    or auth.uid() = id
    or auth.uid() is not null
  );

drop policy if exists "profiles_insert_policy" on public.profiles;
create policy "profiles_insert_policy" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_policy" on public.profiles;
create policy "profiles_update_policy" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "profiles_delete_policy" on public.profiles;
create policy "profiles_delete_policy" on public.profiles
  for delete using (auth.uid() = id);

-- 2. Políticas para collections
drop policy if exists "collections_select_policy" on public.collections;
create policy "collections_select_policy" on public.collections
  for select using (
    auth.uid() = user_id or (
      is_public = true and (
        exists (
          select 1 from public.profiles
          where profiles.id = collections.user_id and profiles.is_public = true
        )
        or exists (
          select 1 from public.friendships
          where status = 'accepted'
            and (
              (requester_id = auth.uid() and addressee_id = collections.user_id)
              or (addressee_id = auth.uid() and requester_id = collections.user_id)
            )
        )
      )
    )
  );

drop policy if exists "collections_insert_policy" on public.collections;
create policy "collections_insert_policy" on public.collections
  for insert with check (auth.uid() = user_id);

drop policy if exists "collections_update_policy" on public.collections;
create policy "collections_update_policy" on public.collections
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "collections_delete_policy" on public.collections;
create policy "collections_delete_policy" on public.collections
  for delete using (auth.uid() = user_id);

-- 3. Políticas para items
drop policy if exists "items_select_policy" on public.items;
create policy "items_select_policy" on public.items
  for select using (
    auth.uid() = user_id or exists (
      select 1 from public.collections
      where collections.id = items.collection_id
        and collections.is_public = true
        and (
          exists (
            select 1 from public.profiles
            where profiles.id = collections.user_id and profiles.is_public = true
          )
          or exists (
            select 1 from public.friendships
            where status = 'accepted'
              and (
                (requester_id = auth.uid() and addressee_id = collections.user_id)
                or (addressee_id = auth.uid() and requester_id = collections.user_id)
              )
          )
        )
    )
  );

drop policy if exists "items_insert_policy" on public.items;
create policy "items_insert_policy" on public.items
  for insert with check (auth.uid() = user_id);

drop policy if exists "items_update_policy" on public.items;
create policy "items_update_policy" on public.items
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "items_delete_policy" on public.items;
create policy "items_delete_policy" on public.items
  for delete using (auth.uid() = user_id);

-- 4. Políticas para gamification_state
drop policy if exists "gamification_state_select_policy" on public.gamification_state;
create policy "gamification_state_select_policy" on public.gamification_state
  for select using (
    auth.uid() = user_id or exists (
      select 1 from public.profiles
      where profiles.id = gamification_state.user_id and profiles.is_public = true
    )
    or exists (
      select 1 from public.friendships
      where status = 'accepted'
        and (
          (requester_id = auth.uid() and addressee_id = gamification_state.user_id)
          or (addressee_id = auth.uid() and requester_id = gamification_state.user_id)
        )
    )
  );

drop policy if exists "gamification_state_insert_policy" on public.gamification_state;
create policy "gamification_state_insert_policy" on public.gamification_state
  for insert with check (auth.uid() = user_id);

drop policy if exists "gamification_state_update_policy" on public.gamification_state;
create policy "gamification_state_update_policy" on public.gamification_state
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "gamification_state_delete_policy" on public.gamification_state;
create policy "gamification_state_delete_policy" on public.gamification_state
  for delete using (auth.uid() = user_id);

-- ==============================================================================
-- ÍNDICES DE RENDIMIENTO
-- ==============================================================================

create index if not exists idx_profiles_username on public.profiles(username);
create index if not exists idx_collections_user_id on public.collections(user_id);
create index if not exists idx_collections_is_public on public.collections(is_public);
create index if not exists idx_items_user_id on public.items(user_id);
create index if not exists idx_items_collection_id on public.items(collection_id);
create index if not exists idx_items_updated_at on public.items(updated_at desc);

-- ==============================================================================
-- PERMISOS EXPLÍCITOS DE ESQUEMA Y TABLAS (GRANTS)
-- ==============================================================================

grant usage on schema public to anon, authenticated;

grant select on public.profiles, public.collections, public.items, public.gamification_state to anon, authenticated;
grant insert, update, delete on public.profiles, public.collections, public.items, public.gamification_state to authenticated;

-- ==============================================================================
-- SUPABASE STORAGE: BUCKET PÚBLICO DE AVATARES Y POLÍTICAS RLS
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
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_authenticated_update_policy" on storage.objects;
create policy "avatars_authenticated_update_policy" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_authenticated_delete_policy" on storage.objects;
create policy "avatars_authenticated_delete_policy" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ==============================================================================
-- SPEC 009: ÍNDICES Y RLS DE AMISTADES (public.friendships)
-- ==============================================================================

-- Índice único funcional para evitar solicitudes duplicadas en ambas direcciones
create unique index if not exists idx_friendships_unique_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

-- Índices auxiliares de consulta
create index if not exists idx_friendships_requester_id on public.friendships(requester_id);
create index if not exists idx_friendships_addressee_id on public.friendships(addressee_id);
create index if not exists idx_friendships_status on public.friendships(status);

-- Permisos explícitos y RLS
grant select, insert, update, delete on public.friendships to authenticated;

alter table public.friendships enable row level security;

drop policy if exists "friendships_select_policy" on public.friendships;
create policy "friendships_select_policy" on public.friendships
  for select to authenticated
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists "friendships_insert_policy" on public.friendships;
create policy "friendships_insert_policy" on public.friendships
  for insert to authenticated
  with check (auth.uid() = requester_id and status = 'pending');

drop policy if exists "friendships_update_policy" on public.friendships;
create policy "friendships_update_policy" on public.friendships
  for update to authenticated
  using (auth.uid() = addressee_id)
  with check (auth.uid() = addressee_id and status = 'accepted');

drop policy if exists "friendships_delete_policy" on public.friendships;
create policy "friendships_delete_policy" on public.friendships
  for delete to authenticated
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

-- ==============================================================================
-- SPEC 010: INTERACCIONES EN EL FEED SOCIAL (public.feed_likes y public.feed_comments)
-- ==============================================================================

create table if not exists public.feed_likes (
  id uuid primary key default gen_random_uuid(),
  target_event_id text not null,
  target_owner_id uuid not null references public.profiles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (target_event_id, user_id)
);

create table if not exists public.feed_comments (
  id uuid primary key default gen_random_uuid(),
  target_event_id text not null,
  target_owner_id uuid not null references public.profiles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 280),
  created_at timestamptz not null default now()
);

-- Índices auxiliares de consulta
create index if not exists idx_feed_likes_target_event_id on public.feed_likes(target_event_id);
create index if not exists idx_feed_likes_target_owner_id on public.feed_likes(target_owner_id);
create index if not exists idx_feed_comments_target_event_id on public.feed_comments(target_event_id);
create index if not exists idx_feed_comments_target_owner_id on public.feed_comments(target_owner_id);

-- Permisos explícitos
grant select, insert, delete on public.feed_likes, public.feed_comments to authenticated;

-- Políticas RLS estrictas para public.feed_likes
alter table public.feed_likes enable row level security;

drop policy if exists "feed_likes_select_policy" on public.feed_likes;
create policy "feed_likes_select_policy" on public.feed_likes
  for select to authenticated
  using (
    auth.uid() = target_owner_id
    or exists (
      select 1 from public.friendships
      where status = 'accepted'
        and (
          (requester_id = auth.uid() and addressee_id = feed_likes.target_owner_id)
          or (addressee_id = auth.uid() and requester_id = feed_likes.target_owner_id)
        )
    )
  );

drop policy if exists "feed_likes_insert_policy" on public.feed_likes;
create policy "feed_likes_insert_policy" on public.feed_likes
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and (
      auth.uid() = target_owner_id
      or exists (
        select 1 from public.friendships
        where status = 'accepted'
          and (
            (requester_id = auth.uid() and addressee_id = feed_likes.target_owner_id)
            or (addressee_id = auth.uid() and requester_id = feed_likes.target_owner_id)
          )
      )
    )
  );

drop policy if exists "feed_likes_delete_policy" on public.feed_likes;
create policy "feed_likes_delete_policy" on public.feed_likes
  for delete to authenticated
  using (auth.uid() = user_id);

-- Políticas RLS estrictas para public.feed_comments
alter table public.feed_comments enable row level security;

drop policy if exists "feed_comments_select_policy" on public.feed_comments;
create policy "feed_comments_select_policy" on public.feed_comments
  for select to authenticated
  using (
    auth.uid() = target_owner_id
    or exists (
      select 1 from public.friendships
      where status = 'accepted'
        and (
          (requester_id = auth.uid() and addressee_id = feed_comments.target_owner_id)
          or (addressee_id = auth.uid() and requester_id = feed_comments.target_owner_id)
        )
    )
  );

drop policy if exists "feed_comments_insert_policy" on public.feed_comments;
create policy "feed_comments_insert_policy" on public.feed_comments
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and (
      auth.uid() = target_owner_id
      or exists (
        select 1 from public.friendships
        where status = 'accepted'
          and (
            (requester_id = auth.uid() and addressee_id = feed_comments.target_owner_id)
            or (addressee_id = auth.uid() and requester_id = feed_comments.target_owner_id)
          )
      )
    )
  );

drop policy if exists "feed_comments_delete_policy" on public.feed_comments;
create policy "feed_comments_delete_policy" on public.feed_comments
  for delete to authenticated
  using (auth.uid() = user_id);

-- ==============================================================================
-- 8. TABLA: saved_items
-- Almacena los ítems guardados en la colección privada inteligente "Guardados".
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
  subcollection text not null,
  source_collection_name text,
  source_owner_username text,
  source_owner_name text,
  meta jsonb not null default '{}'::jsonb,
  saved_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_saved_items_user_subcollection
  on public.saved_items (user_id, subcollection);

alter table public.saved_items enable row level security;

drop policy if exists "saved_items_owner_policy" on public.saved_items;
create policy "saved_items_owner_policy" on public.saved_items
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
