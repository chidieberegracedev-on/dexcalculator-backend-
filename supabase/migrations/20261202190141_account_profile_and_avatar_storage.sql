-- DexCalc account identity and private profile-avatar storage.
-- Extend the existing onboarding profile record; do not create a duplicate user identity table.
-- Profile writes and avatar lifecycle are mediated by the authenticated Vercel backend.

alter table public.profiles
  add column if not exists preferred_name text null,
  add column if not exists avatar_storage_path text null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_preferred_name_length'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_preferred_name_length
      check (preferred_name is null or char_length(preferred_name) between 1 and 40);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_avatar_owner_path'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_avatar_owner_path
      check (
        avatar_storage_path is null
        or avatar_storage_path like id::text || '/%'
      );
  end if;
end
$$;

comment on column public.profiles.preferred_name is
  'Optional user-selected name that DexCalc AI should use when addressing the account owner.';
comment on column public.profiles.avatar_storage_path is
  'Path to the custom avatar in the private profile-avatars bucket. Never store a signed URL here.';

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
values (
  'profile-avatars',
  'profile-avatars',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']::text[]
)
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Signed upload/read URLs are issued by the Vercel service-role backend.
-- No direct anon/authenticated bucket policies are added.
