-- Supabase Storage must remove object bytes through the Storage API.
-- Drop the earlier draft trigger; chunk and extraction rows still cascade from
-- agent_attachments, while the private Storage blob is deleted via storage.remove().
drop trigger if exists agent_attachments_delete_storage_object on public.agent_attachments;
drop function if exists public.delete_agent_attachment_storage_object();
