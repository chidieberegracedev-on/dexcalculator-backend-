-- Private Storage bucket and server-managed metadata for DexCalc AI attachments.
-- Android may upload only through short-lived signed upload URLs issued by Vercel.
-- The private bucket is never exposed publicly.

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
values (
  'agent-attachments',
  'agent-attachments',
  false,
  52428800,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/rtf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]::text[]
)
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.agent_attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  thread_id uuid not null references public.agent_threads(id) on delete cascade,
  message_id uuid null references public.agent_messages(id) on delete set null,
  storage_path text not null unique,
  original_filename text not null,
  content_type text not null,
  byte_size bigint not null check (byte_size > 0 and byte_size <= 52428800),
  sha256 text null check (sha256 is null or sha256 ~ '^[a-fA-F0-9]{64}$'),
  status text not null default 'pending_upload'
    check (status in ('pending_upload','uploaded','processing','ready','failed','deleted')),
  error_code text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz null,
  constraint agent_attachments_filename_length
    check (char_length(original_filename) between 1 and 255),
  constraint agent_attachments_storage_path_owner_prefix
    check (storage_path like user_id::text || '/' || thread_id::text || '/%')
);

create index if not exists agent_attachments_user_thread_created_idx
  on public.agent_attachments(user_id, thread_id, created_at desc);

create index if not exists agent_attachments_expiry_idx
  on public.agent_attachments(expires_at)
  where expires_at is not null;

alter table public.agent_attachments enable row level security;
revoke all on table public.agent_attachments from public, anon, authenticated;
grant all on table public.agent_attachments to service_role;

comment on table public.agent_attachments is
  'Private attachment metadata; all writes and reads are mediated by the authenticated Vercel backend.';
