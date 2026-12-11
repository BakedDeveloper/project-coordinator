-- When an account last checked the sources of a request's waiting items and
-- conversation (issue #140). Written by the accounts, shown by the app.
alter table public.requests add column reviewed_at timestamptz;

comment on column public.requests.reviewed_at is
  'When an account last checked the sources of this request''s waiting items and conversation.';

-- One short row per open waiting item, so an account can review them with a
-- single cheap query (text cut to 80 characters, no messages or descriptions).
create view public.v_open_followups
with (security_invoker = true)
as
select t.project_id,
       r.number as request_number,
       t.request_position,
       w.id as waiting_id,
       w.kind,
       left(w.description, 80) as what,
       p.name as person,
       w.asked_at::date as asked_on,
       r.id as request_id,
       r.reviewed_at::date as reviewed_on
from public.waiting_items w
join public.tasks t on t.id = w.task_id and t.trashed_at is null
left join public.requests r on r.id = t.request_id
left join public.people p on p.id = w.person_id
where w.received_at is null
  and t.status not in ('done', 'cancelled');
