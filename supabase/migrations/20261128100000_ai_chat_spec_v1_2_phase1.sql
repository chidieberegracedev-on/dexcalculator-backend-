-- DexCalc AI Chat Spec v1.2 — Phase 1
begin;
alter table public.agent_threads add column if not exists next_message_seq integer not null default 0, add column if not exists deleted_at timestamptz null;
alter table public.agent_messages add column if not exists seq integer, add column if not exists status text not null default 'completed' check(status in ('sending','running','completed','failed'));
with ranked as (select id,row_number() over(partition by thread_id order by created_at asc,id asc)::integer as n from public.agent_messages)
update public.agent_messages m set seq=ranked.n from ranked where m.id=ranked.id and m.seq is null;
update public.agent_threads t set next_message_seq=greatest(t.next_message_seq,coalesce((select max(m.seq) from public.agent_messages m where m.thread_id=t.id),0));
alter table public.agent_messages alter column seq set not null;
create unique index if not exists agent_messages_thread_seq_uidx on public.agent_messages(thread_id,seq);
create index if not exists agent_messages_thread_seq_visible_idx on public.agent_messages(thread_id,seq asc) where is_hidden=false;

create or replace function public.assign_agent_message_seq() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.seq is null then
  update public.agent_threads set next_message_seq=next_message_seq+1 where id=new.thread_id and user_id=new.user_id returning next_message_seq into new.seq;
  if new.seq is null then raise exception 'THREAD_NOT_FOUND'; end if;
 end if;
 return new;
end; $$;
drop trigger if exists agent_messages_assign_seq on public.agent_messages;
create trigger agent_messages_assign_seq before insert on public.agent_messages for each row execute function public.assign_agent_message_seq();

with ranked as (
 select id,row_number() over(partition by run_id order by created_at desc,id desc) as n
 from public.agent_messages where role='assistant' and run_id is not null and is_hidden=false
)
update public.agent_messages m set is_hidden=true from ranked where m.id=ranked.id and ranked.n>1;
create unique index if not exists agent_messages_one_visible_assistant_per_run_uidx
 on public.agent_messages(run_id) where role='assistant' and run_id is not null and is_hidden=false;

drop function if exists public.begin_agent_run(uuid,uuid,text,text,jsonb,boolean,uuid);
create function public.begin_agent_run(
 p_user_id uuid,p_thread_id uuid,p_message text,p_client_message_id text default null,
 p_attachments jsonb default '[]'::jsonb,p_hidden_user_message boolean default false,p_parent_message_id uuid default null
) returns table(run_id uuid,created boolean,user_message_id uuid,user_seq integer,assistant_message_id uuid,assistant_seq integer)
language plpgsql security definer set search_path=public,pg_temp as $$
declare
 new_run_id uuid; inserted_user_id uuid; inserted_user_seq integer; inserted_assistant_id uuid; inserted_assistant_seq integer;
 existing_run_id uuid; existing_thread_id uuid; existing_content jsonb; existing_hidden boolean; existing_parent uuid;
 existing_user_id uuid; existing_user_seq integer; existing_assistant_id uuid; existing_assistant_seq integer; active_run_id uuid;
begin
 perform 1 from public.agent_threads t where t.id=p_thread_id and t.user_id=p_user_id and t.deleted_at is null for update;
 if not found then raise exception 'THREAD_NOT_FOUND'; end if;
 if p_hidden_user_message then
  if p_parent_message_id is null or not exists(select 1 from public.agent_messages m where m.id=p_parent_message_id and m.user_id=p_user_id and m.thread_id=p_thread_id and m.role='assistant' and m.is_hidden=false)
  then raise exception 'REGENERATION_PARENT_NOT_FOUND'; end if;
 elsif p_parent_message_id is not null then raise exception 'INVALID_REGENERATION_PARENT'; end if;

 if p_client_message_id is not null then
  select m.run_id,m.thread_id,m.content,m.is_hidden,m.parent_id,m.id,m.seq into
   existing_run_id,existing_thread_id,existing_content,existing_hidden,existing_parent,existing_user_id,existing_user_seq
  from public.agent_messages m where m.user_id=p_user_id and m.role='user' and m.client_message_id=p_client_message_id limit 1;
  if existing_run_id is not null then
   if existing_thread_id<>p_thread_id or coalesce(existing_content->>'text','')<>coalesce(p_message,'')
    or coalesce(existing_content->'attachments','[]'::jsonb)<>coalesce(p_attachments,'[]'::jsonb)
    or existing_hidden is distinct from p_hidden_user_message or existing_parent is distinct from p_parent_message_id
   then raise exception 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST'; end if;
   select m.id,m.seq into existing_assistant_id,existing_assistant_seq from public.agent_messages m
    where m.run_id=existing_run_id and m.user_id=p_user_id and m.role='assistant' and m.is_hidden=false order by m.seq asc limit 1;
   if existing_assistant_id is null then
    insert into public.agent_messages(thread_id,user_id,run_id,role,content,status,parent_id)
    values(p_thread_id,p_user_id,existing_run_id,'assistant',jsonb_build_object('text',''),'running',case when p_hidden_user_message then p_parent_message_id else null end)
    returning id,seq into existing_assistant_id,existing_assistant_seq;
   end if;
   return query select existing_run_id,false,existing_user_id,existing_user_seq,existing_assistant_id,existing_assistant_seq; return;
  end if;
 end if;

 select r.id into active_run_id from public.agent_runs r where r.thread_id=p_thread_id and r.user_id=p_user_id
  and r.status in ('queued','planning','running','awaiting_tool','awaiting_approval')
  order by r.updated_at desc,r.started_at desc limit 1;
 if active_run_id is not null then raise exception 'RUN_IN_PROGRESS'; end if;

 insert into public.agent_runs(thread_id,user_id,status) values(p_thread_id,p_user_id,'planning') returning id into new_run_id;
 insert into public.agent_run_state(run_id,provider,pending_tool_calls) values(new_run_id,'openai','[]'::jsonb);
 insert into public.agent_messages(thread_id,user_id,run_id,role,content,client_message_id,status,is_hidden,parent_id)
 values(p_thread_id,p_user_id,new_run_id,'user',jsonb_build_object('text',coalesce(p_message,''),'attachments',coalesce(p_attachments,'[]'::jsonb)),
  p_client_message_id,'completed',p_hidden_user_message,case when p_hidden_user_message then p_parent_message_id else null end)
 returning id,seq into inserted_user_id,inserted_user_seq;
 insert into public.agent_messages(thread_id,user_id,run_id,role,content,status,parent_id)
 values(p_thread_id,p_user_id,new_run_id,'assistant',jsonb_build_object('text',''),'running',case when p_hidden_user_message then p_parent_message_id else null end)
 returning id,seq into inserted_assistant_id,inserted_assistant_seq;
 return query select new_run_id,true,inserted_user_id,inserted_user_seq,inserted_assistant_id,inserted_assistant_seq;
end; $$;
revoke all on function public.begin_agent_run(uuid,uuid,text,text,jsonb,boolean,uuid) from public,anon,authenticated;
grant execute on function public.begin_agent_run(uuid,uuid,text,text,jsonb,boolean,uuid) to service_role;
revoke all on function public.assign_agent_message_seq() from public,anon,authenticated;

with ranked as (
 select id,row_number() over(partition by thread_id order by updated_at desc,started_at desc,id desc) as n
 from public.agent_runs where status in ('queued','planning','running','awaiting_tool','awaiting_approval')
)
update public.agent_runs r set status='cancelled',
 error=jsonb_build_object('code','DUPLICATE_ACTIVE_RUN_SUPERSEDED','message','A newer active run exists for this conversation.'),
 completed_at=now(),updated_at=now()
from ranked where r.id=ranked.id and ranked.n>1;
create unique index if not exists agent_runs_one_active_per_thread_uidx on public.agent_runs(thread_id)
 where status in ('queued','planning','running','awaiting_tool','awaiting_approval');

alter table public.agent_attachments add column if not exists width integer null, add column if not exists height integer null;
alter table public.uploads add column if not exists width integer null, add column if not exists height integer null;
alter table public.agent_threads drop constraint if exists agent_threads_title_length_check;
alter table public.agent_threads add constraint agent_threads_title_length_check check(char_length(title) between 1 and 72);
create index if not exists agent_threads_user_active_activity_idx on public.agent_threads(user_id,updated_at desc,id desc)
 where deleted_at is null and incognito=false;

create or replace function public.search_agent_threads(p_user_id uuid,p_query text,p_limit integer default 20)
returns table(id uuid,title text,created_at timestamptz,updated_at timestamptz)
language sql stable security definer set search_path=public,pg_temp as $$
 select t.id,t.title,t.created_at,t.updated_at from public.agent_threads t
 where t.user_id=p_user_id and t.deleted_at is null and t.incognito=false
  and length(trim(coalesce(p_query,'')))>=2
  and (t.title ilike '%'||trim(p_query)||'%' or exists(
   select 1 from public.agent_messages m where m.thread_id=t.id and m.user_id=t.user_id
    and m.is_hidden=false and m.role in ('user','assistant') and m.content::text ilike '%'||trim(p_query)||'%'
  ))
 order by t.updated_at desc,t.id desc limit greatest(1,least(coalesce(p_limit,20),50));
$$;
revoke all on function public.search_agent_threads(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.search_agent_threads(uuid,text,integer) to service_role;
commit;
