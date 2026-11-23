-- DexCalc Agent Phase 3: extraction jobs, searchable chunks and manifests.
-- The existing agent_attachments storage and upload contract remain in place.

alter table public.agent_attachments
  add column if not exists extraction_status text not null default 'pending'
    check (extraction_status in ('pending','queued','processing','ready','skipped','failed')),
  add column if not exists extraction_error_code text,
  add column if not exists page_count integer check (page_count is null or page_count >= 0),
  add column if not exists summary text,
  add column if not exists token_estimate integer check (token_estimate is null or token_estimate >= 0),
  add column if not exists chunk_count integer not null default 0 check (chunk_count >= 0),
  add column if not exists contains_prompt_injection boolean not null default false,
  add column if not exists extracted_at timestamptz,
  add column if not exists table_profile jsonb;

create index if not exists agent_attachments_thread_manifest_idx
  on public.agent_attachments(user_id, thread_id, created_at)
  where status = 'ready';

create table if not exists public.agent_attachment_jobs (
  id uuid primary key default gen_random_uuid(),
  attachment_id uuid not null unique references public.agent_attachments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'queued'
    check (status in ('queued','processing','ready','skipped','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  error_code text,
  model text,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists agent_attachment_jobs_status_created_idx
  on public.agent_attachment_jobs(status, created_at);

create table if not exists public.agent_attachment_chunks (
  id uuid primary key default gen_random_uuid(),
  attachment_id uuid not null references public.agent_attachments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  thread_id uuid not null references public.agent_threads(id) on delete cascade,
  chunk_index integer not null check (chunk_index >= 0),
  page_number integer check (page_number is null or page_number > 0),
  slide_number integer check (slide_number is null or slide_number > 0),
  sheet_name text,
  section_title text,
  source_type text not null,
  content text not null check (char_length(content) between 1 and 20000),
  token_estimate integer not null default 0 check (token_estimate >= 0),
  search_vector tsvector generated always as (to_tsvector('simple', content)) stored,
  created_at timestamptz not null default now(),
  unique (attachment_id, chunk_index)
);
create index if not exists agent_attachment_chunks_owner_thread_idx
  on public.agent_attachment_chunks(user_id, thread_id, attachment_id);
create index if not exists agent_attachment_chunks_search_idx
  on public.agent_attachment_chunks using gin(search_vector);
create index if not exists agent_attachment_chunks_page_idx
  on public.agent_attachment_chunks(attachment_id, page_number, chunk_index);

alter table public.agent_attachment_jobs enable row level security;
alter table public.agent_attachment_chunks enable row level security;
revoke all on public.agent_attachment_jobs from public, anon, authenticated;
revoke all on public.agent_attachment_chunks from public, anon, authenticated;
grant all on public.agent_attachment_jobs to service_role;
grant all on public.agent_attachment_chunks to service_role;

create or replace function public.search_agent_attachment_chunks(
  p_user_id uuid,
  p_thread_id uuid,
  p_query text,
  p_limit integer default 4
)
returns table (
  attachment_id uuid,
  chunk_index integer,
  page_number integer,
  slide_number integer,
  sheet_name text,
  section_title text,
  content text,
  rank real
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.attachment_id, c.chunk_index, c.page_number, c.slide_number,
         c.sheet_name, c.section_title, c.content,
         ts_rank(c.search_vector, plainto_tsquery('simple', left(coalesce(p_query, ''), 1000))) as rank
  from public.agent_attachment_chunks c
  join public.agent_attachments a on a.id = c.attachment_id
  where c.user_id = p_user_id
    and c.thread_id = p_thread_id
    and a.user_id = p_user_id
    and a.status = 'ready'
    and a.extraction_status = 'ready'
    and plainto_tsquery('simple', left(coalesce(p_query, ''), 1000)) @@ c.search_vector
  order by rank desc, c.attachment_id, c.chunk_index
  limit greatest(1, least(coalesce(p_limit, 4), 8));
$$;
revoke all on function public.search_agent_attachment_chunks(uuid,uuid,text,integer) from public, anon, authenticated;
grant execute on function public.search_agent_attachment_chunks(uuid,uuid,text,integer) to service_role;

comment on table public.agent_attachment_jobs is
  'Durable per-attachment extraction state. Jobs are triggered by the existing Vercel upload-complete route; processing is idempotent.';
comment on table public.agent_attachment_chunks is
  'Private searchable text chunks extracted once from user-owned attachments. Deleting the attachment cascades to all chunks.';

-- Remove the private Storage object when its metadata row is deleted (including
-- cascading thread deletion). Extracted chunks and job rows cascade by foreign key.
create or replace function public.delete_agent_attachment_storage_object()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from storage.objects
  where bucket_id = 'agent-attachments'
    and name = old.storage_path;
  return old;
end;
$$;
revoke all on function public.delete_agent_attachment_storage_object() from public, anon, authenticated;
drop trigger if exists agent_attachments_delete_storage_object on public.agent_attachments;
create trigger agent_attachments_delete_storage_object
  after delete on public.agent_attachments
  for each row execute function public.delete_agent_attachment_storage_object();
