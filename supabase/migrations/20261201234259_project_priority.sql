-- =====================================================================
-- Coordinator — priorità dei progetti: ordine fisso e focus di oggi
-- (issue #70)
--
-- 1. projects.priority_position: l'ordine fisso dei progetti scelto da
--    Simone (1 = il primo); null = senza ordine, dopo gli altri. Unico; si
--    scrive tutto insieme con set_project_order, così uno scambio non
--    inciampa nel vincolo.
-- 2. projects.focus_on: il giorno in cui il progetto è "a fuoco". Vale solo
--    quel giorno, ora italiana: a mezzanotte finisce da solo. La data la
--    scrive il database (set_project_focus), non l'orologio di chi usa l'app.
-- 3. v_tasks espone project_priority_position e project_focus_today;
--    v_priorities ordina così (scelta di Simone del 01/12/2026):
--      focus di oggi, ordine a mano dei task, ordine fisso dei progetti,
--      poi la regola di sempre.
--    v_priorities espone x.*: le colonne nuove spostano priority_rank, quindi
--    va cancellata e ricreata; v_tasks prende le colonne in fondo.
--
-- Gli account dei progetti non toccano né l'ordine né il focus
-- (istruzione in agent_instructions).
-- =====================================================================


-- 1. Oggi, ora italiana -------------------------------------------------

create function public.today_rome()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Europe/Rome')::date
$$;

comment on function public.today_rome() is
  'Il giorno di oggi a Roma: il focus dei progetti finisce a mezzanotte, ora italiana.';


-- 2. Le colonne ---------------------------------------------------------

alter table public.projects
  add column priority_position integer check (priority_position > 0),
  add column focus_on date,
  add constraint projects_priority_position_unique
    unique (priority_position) deferrable initially immediate;

comment on column public.projects.priority_position is
  'Ordine fisso dei progetti scelto da Simone (1 = il primo). Null: senza ordine, dopo gli altri. Si scrive con set_project_order.';
comment on column public.projects.focus_on is
  'Il giorno in cui Simone ha messo il progetto a fuoco: i suoi task vanno in cima solo quel giorno. Si scrive con set_project_focus.';


-- 3. Scriverle -----------------------------------------------------------
-- Con i permessi di chi chiama: valgono le policy RLS (solo Simone).

create function public.set_project_order(project_ids uuid[])
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.projects p
     set priority_position = case
           when p.id = any (project_ids) then array_position(project_ids, p.id)
         end
   where p.id = any (project_ids) or p.priority_position is not null;
$$;

comment on function public.set_project_order(uuid[]) is
  'Ordine fisso dei progetti: il primo id prende 1, il secondo 2…; i progetti non elencati tornano senza ordine.';

create function public.set_project_focus(project_id uuid, focused boolean)
returns date
language sql
security invoker
set search_path = ''
as $$
  update public.projects p
     set focus_on = case when focused then public.today_rome() end
   where p.id = project_id
  returning p.focus_on;
$$;

comment on function public.set_project_focus(uuid, boolean) is
  'Mette il progetto a fuoco per oggi (ora italiana) o lo toglie. Restituisce la data scritta, o null.';

revoke execute on function public.set_project_order(uuid[]) from public, anon;
revoke execute on function public.set_project_focus(uuid, boolean) from public, anon;
grant execute on function public.set_project_order(uuid[]) to authenticated;
grant execute on function public.set_project_focus(uuid, boolean) to authenticated;


-- 4. Viste ---------------------------------------------------------------
-- Definizioni di 20261201195346_request_position.sql, con le sole aggiunte
-- sopra.

create or replace view public.v_tasks
with (security_invoker = true)
as
select
  t.*,
  p.name   as project_name,
  p.scope  as project_scope,
  p.status as project_status,
  c.name     as checkpoint_name,
  c.due_date as checkpoint_due_date,
  least(t.due_date, case when c.completed_at is null then c.due_date end) as effective_due_date,
  (select string_agg(distinct pe.name, ', ' order by pe.name)
     from public.waiting_items w
     join public.people pe on pe.id = w.person_id
    where w.task_id = t.id and w.received_at is null)            as waiting_on,
  exists (select 1 from public.waiting_items w
           where w.task_id = t.id and w.received_at is null)      as is_waiting,
  exists (select 1 from public.waiting_items w
           where w.task_id = t.id and w.received_at is null
             and w.asked_at is null)                              as has_question_to_ask,
  exists (select 1 from public.blocks b
            join public.tasks bt on bt.id = b.blocking_task_id
           where b.blocked_task_id = t.id
             and bt.status not in ('done', 'cancelled')
             and bt.trashed_at is null)                           as is_blocked,
  (t.status not in ('done', 'cancelled')
   and exists (select 1 from public.blocks b
                 join public.tasks bd on bd.id = b.blocked_task_id
                where b.blocking_task_id = t.id
                  and bd.trashed_at is null))                     as blocks_others,
  greatest(
    t.updated_at,
    (select max(w.updated_at)  from public.waiting_items w where w.task_id = t.id),
    (select max(te.created_at) from public.time_entries te where te.task_id = t.id)
  )                                                               as last_activity,
  p.priority_position                                             as project_priority_position,
  coalesce(p.focus_on = public.today_rome(), false)              as project_focus_today
from public.tasks t
join public.projects p on p.id = t.project_id
left join public.checkpoints c on c.id = t.checkpoint_id
where t.trashed_at is null;

drop view public.v_priorities;

create view public.v_priorities
with (security_invoker = true)
as
select
  x.*,
  row_number() over (
    order by
      x.project_focus_today desc,
      x.manual_rank nulls last,
      x.project_priority_position nulls last,
      x.priority_level,
      x.is_blocked,
      x.effective_due_date nulls last,
      case x.impact when 'high' then 1 when 'medium' then 2 else 3 end,
      x.last_activity,
      x.position nulls last,
      x.id
  ) as priority_rank
from (
  select
    vt.*,
    case
      when vt.blocks_others
        or (vt.effective_due_date is not null and vt.effective_due_date <= current_date + 7) then 1
      when vt.has_question_to_ask then 2
      else 3
    end as priority_level
  from public.v_tasks vt
  where vt.status in ('todo', 'in_progress')
    and vt.project_status = 'active'
) x
order by priority_rank;
