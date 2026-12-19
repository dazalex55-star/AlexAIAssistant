create or replace function public.consume_chat_quota(p_user uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare accepted integer;
begin
insert into public.api_usage_quotas as q(user_id,usage_date,requests,daily_limit) values(p_user,(now() at time zone 'UTC')::date,1,20)
on conflict(user_id,usage_date) do update set requests=q.requests+1 where q.requests<least(q.daily_limit,20)
returning requests into accepted;
return accepted is not null;
end; $$;
revoke all on function public.consume_chat_quota(uuid) from public,anon,authenticated;
grant execute on function public.consume_chat_quota(uuid) to service_role;
