-- Account-wide private upload library and assistant-message response actions.
begin;
create table if not exists public.uploads (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check (kind in ('photo','file')),
 name text not null check (char_length(name) between 1 and 255),
 mime text not null check (char_length(mime) between 1 and 160),
 size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
 sha256 text null check (sha256 is null or sha256 ~ '^[a-fA-F0-9]{64}$'),
 storage_path text not null unique,
 thumb_path text null unique,
 status text not null default 'pending_upload' check (status in ('pending_upload','ready','failed','deleted')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 deleted_at timestamptz null,
 expires_at timestamptz null,
 constraint uploads_storage_path_owner_prefix check (storage_path like user_id::text || '/library/%'),
 constraint uploads_thumb_path_owner_prefix check (thumb_path is null or thumb_path like user_id::text || '/library/%')
);
create index if not exists uploads_user_library_created_idx on public.uploads(user_id, created_at desc, id desc) where status='ready' and deleted_at is null;
create unique index if not exists uploads_user_sha256_active_uidx on public.uploads(user_id, lower(sha256)) where sha256 is not null and status='ready' and deleted_at is null;
alter table public.uploads enable row level security;
revoke all on public.uploads from public, anon, authenticated;
grant all on public.uploads to service_role;
comment on table public.uploads is 'Account-wide private upload library. All access is mediated by authenticated Vercel endpoints; storage objects remain in the private agent-attachments bucket.';
alter table public.agent_attachments add column if not exists upload_id uuid null references public.uploads(id) on delete set null;
alter table public.agent_attachments drop constraint if exists agent_attachments_storage_path_key;
alter table public.agent_attachments drop constraint if exists agent_attachments_storage_path_owner_prefix;
alter table public.agent_attachments add constraint agent_attachments_storage_path_owner_prefix check (
 (upload_id is not null and storage_path like user_id::text || '/library/%')
 or (upload_id is null and storage_path like user_id::text || '/' || thread_id::text || '/%')
);
create unique index if not exists agent_attachments_legacy_storage_path_uidx on public.agent_attachments(storage_path) where upload_id is null;
create unique index if not exists agent_attachments_upload_thread_uidx on public.agent_attachments(user_id, thread_id, upload_id) where upload_id is not null;
create index if not exists agent_attachments_upload_id_idx on public.agent_attachments(upload_id) where upload_id is not null;
alter table public.agent_messages add column if not exists is_hidden boolean not null default false;
create index if not exists agent_messages_thread_visible_created_idx on public.agent_messages(thread_id, created_at, id) where is_hidden=false;
create table if not exists public.agent_message_feedback (
 message_id uuid not null references public.agent_messages(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 rating text not null check (rating in ('up','down')),
 reason text null check (reason is null or char_length(reason)<=500),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(message_id,user_id)
);
alter table public.agent_message_feedback enable row level security;
revoke all on public.agent_message_feedback from public, anon, authenticated;
grant all on public.agent_message_feedback to service_role;
comment on table public.agent_message_feedback is 'Per-user feedback on assistant message versions. Writes are handled by the authenticated backend.';
drop function if exists public.begin_agent_run(uuid,uuid,text,text,jsonb);
create function public.begin_agent_run(
 p_user_id uuid,p_thread_id uuid,p_message text,
 p_client_message_id text default null,p_attachments jsonb default '[]'::jsonb,
 p_hidden_user_message boolean default false,p_parent_message_id uuid default null
)
returns table(run_id uuid,created boolean)
language plpgsql security definer set search_path=public,pg_temp
as $$
declare
 new_run_id uuid;
 inserted_message_id uuid;
 existing_run_id uuid;
 existing_thread_id uuid;
 existing_content jsonb;
 existing_hidden boolean;
 existing_parent_message_id uuid;
begin
 if not exists(select 1 from public.agent_threads t where t.id=p_thread_id and t.user_id=p_user_id) then
  raise exception 'THREAD_NOT_FOUND';
 end if;
 if p_hidden_user_message then
  if p_parent_message_id is null or not exists(
   select 1 from public.agent_messages m where m.id=p_parent_message_id and m.user_id=p_user_id and m.thread_id=p_thread_id and m.role='assistant' and m.is_hidden=false
  ) then raise exception 'REGENERATION_PARENT_NOT_FOUND'; end if;
 elsif p_parent_message_id is not null then raise exception 'INVALID_REGENERATION_PARENT'; end if;
 insert into public.agent_runs(thread_id,user_id,status) values(p_thread_id,p_user_id,'planning') returning id into new_run_id;
 insert into public.agent_run_state(run_id,provider,pending_tool_calls) values(new_run_id,'openai','[]'::jsonb);
 if p_client_message_id is null then
  insert into public.agent_messages(thread_id,user_id,run_id,role,content,is_hidden,parent_id)
  values(p_thread_id,p_user_id,new_run_id,'user',jsonb_build_object('text',coalesce(p_message,''),'attachments',coalesce(p_attachments,'[]'::jsonb)),p_hidden_user_message,case when p_hidden_user_message then p_parent_message_id else null end)
  returning id into inserted_message_id;
 else
  insert into public.agent_messages(thread_id,user_id,run_id,role,content,client_message_id,is_hidden,parent_id)
  values(p_thread_id,p_user_id,new_run_id,'user',jsonb_build_object('text',coalesce(p_message,''),'attachments',coalesce(p_attachments,'[]'::jsonb)),p_client_message_id,p_hidden_user_message,case when p_hidden_user_message then p_parent_message_id else null end)
  on conflict(user_id,client_message_id) where role='user' and client_message_id is not null do nothing
  returning id into inserted_message_id;
 end if;
 if inserted_message_id is null then
  delete from public.agent_runs where id=new_run_id;
  select m.run_id,m.thread_id,m.content,m.is_hidden,m.parent_id into existing_run_id,existing_thread_id,existing_content,existing_hidden,existing_parent_message_id
  from public.agent_messages m where m.user_id=p_user_id and m.role='user' and m.client_message_id=p_client_message_id limit 1;
  if existing_run_id is null or existing_thread_id<>p_thread_id
   or coalesce(existing_content->>'text','')<>coalesce(p_message,'')
   or coalesce(existing_content->'attachments','[]'::jsonb)<>coalesce(p_attachments,'[]'::jsonb)
   or existing_hidden<>p_hidden_user_message
   or existing_parent_message_id is distinct from p_parent_message_id
  then raise exception 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST'; end if;
  return query select existing_run_id,false; return;
 end if;
 return query select new_run_id,true;
end;
$$;
revoke all on function public.begin_agent_run(uuid,uuid,text,text,jsonb,boolean,uuid) from public,anon,authenticated;
grant execute on function public.begin_agent_run(uuid,uuid,text,text,jsonb,boolean,uuid) to service_role;
commit;