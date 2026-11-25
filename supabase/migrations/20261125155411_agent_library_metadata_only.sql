-- Keep Stage 1 discovery metadata-only. File content is read after a resource ID is selected.
create or replace function public.search_agent_library(
 p_user_id uuid,p_thread_id uuid,p_query text,
 p_scope text default 'user_library',p_kind text default 'all',p_limit integer default 8
)
returns table(resource_type text,resource_id uuid,title text,description text,mime_type text,artifact_type text,
 page_count integer,file_count integer,byte_size bigint,entry_file text,summary text,
 source_thread_id uuid,source_thread_title text,created_at timestamptz,matched_files jsonb,search_rank real)
language sql stable security invoker set search_path=public,pg_temp
as $function$
with params as (
 select p_user_id user_id,p_thread_id thread_id,
 websearch_to_tsquery('simple',left(coalesce(p_query,''),1000)) query,
 p_scope scope,p_kind kind,greatest(1,least(coalesce(p_limit,8),10)) row_limit
),
artifact_matches as (
 select 'generated_artifact'::text resource_type,a.id resource_id,a.title,a.description,
 a.download_content_type mime_type,a.artifact_type,null::integer page_count,a.file_count,a.byte_size,
 a.entry_file,null::text summary,a.thread_id source_thread_id,t.title source_thread_title,a.created_at,
 coalesce((select jsonb_agg(jsonb_build_object('path',f.relative_path,'fileName',f.file_name,
 'contentType',f.content_type,'byteSize',f.byte_size) order by f.relative_path)
 from public.agent_artifact_files f where f.artifact_id=a.id and f.user_id=p.user_id),'[]'::jsonb) matched_files,
 (ts_rank(a.search_vector,p.query)+coalesce((select max(ts_rank(f.search_vector,p.query))
 from public.agent_artifact_files f where f.artifact_id=a.id and f.user_id=p.user_id
 and f.search_vector @@ p.query),0))::real search_rank
 from params p join public.agent_artifacts a on a.user_id=p.user_id
 join public.agent_threads t on t.id=a.thread_id and t.user_id=p.user_id
 where p.kind in ('all','generated_artifact') and p.scope in ('current_thread','user_library')
 and a.status='ready'
 and ((p.scope='current_thread' and a.thread_id=p.thread_id)
 or (p.scope='user_library' and t.incognito=false and not exists(
 select 1 from public.agent_threads ct where ct.id=p.thread_id and ct.user_id=p.user_id and ct.incognito=true)))
 and (a.search_vector @@ p.query or exists(select 1 from public.agent_artifact_files f
 where f.artifact_id=a.id and f.user_id=p.user_id and f.search_vector @@ p.query))
),
attachment_matches as (
 select 'uploaded_file'::text resource_type,a.id resource_id,a.original_filename title,''::text description,
 a.content_type mime_type,'uploaded_file'::text artifact_type,a.page_count,1::integer file_count,
 a.byte_size,a.original_filename entry_file,left(coalesce(a.summary,''),800) summary,
 a.thread_id source_thread_id,t.title source_thread_title,a.created_at,'[]'::jsonb matched_files,
 ts_rank(a.search_vector,p.query)::real search_rank
 from params p join public.agent_attachments a on a.user_id=p.user_id
 join public.agent_threads t on t.id=a.thread_id and t.user_id=p.user_id
 where p.kind in ('all','uploaded_file') and p.scope in ('current_thread','user_library')
 and a.status='ready' and a.extraction_status='ready'
 and ((p.scope='current_thread' and a.thread_id=p.thread_id)
 or (p.scope='user_library' and t.incognito=false and not exists(
 select 1 from public.agent_threads ct where ct.id=p.thread_id and ct.user_id=p.user_id and ct.incognito=true)))
 and a.search_vector @@ p.query
),
combined as (select * from artifact_matches union all select * from attachment_matches)
select * from combined order by search_rank desc,created_at desc limit (select row_limit from params);
$function$;
