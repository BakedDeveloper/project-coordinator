-- =====================================================================
-- Coordinator — il numero di ogni task dentro la sua richiesta (issue #88)
--
-- Simone vuole i task della stessa fonte numerati chiaramente anche sulla
-- board (01/12/2026): "4/7" prima del titolo, cioè il quarto dei sette task
-- della mail. L'ordine lo scrivono gli account, nell'ordine in cui le
-- richieste compaiono nel testo della fonte.
--
-- 1. tasks.request_position: 1, 2, 3… dentro la richiesta, unico per
--    richiesta; solo per i task con una richiesta. I task che hanno già una
--    richiesta e nessun numero lo prendono dall'ordine di creazione.
-- 2. v_task_groups espone request_position; v_request_progress aggiunge
--    last_position, il numero più alto della richiesta (il "di 7"), contando
--    anche i task annullati e quelli nel cestino, così i numeri non cambiano.
--
-- v_tasks espone t.*: per mostrare la colonna nuova va ricreata, e con lei
-- le viste che ne dipendono (v_priorities, v_task_groups e le due viste dei
-- conteggi). Le definizioni restano quelle di 20261201190831_requests.sql
-- (v_tasks, v_priorities) e di 20261201191445_on_hold_progress_group.sql
-- (le altre tre), con le sole aggiunte sopra.
-- =====================================================================


-- 1. Il numero ---------------------------------------------------------

alter table public.tasks
  add column request_position integer
    check (request_position > 0),
  add constraint tasks_request_position_needs_request
    check (request_position is null or request_id is not null);

comment on column public.tasks.request_position is
  'Il numero del task dentro la sua richiesta: 1, 2, 3… nell''ordine del testo della fonte. Unico per richiesta. Null: nessun numero.';

create unique index tasks_request_position_unique
  on public.tasks (request_id, request_position)
  where request_position is not null;

update public.tasks t
   set request_position = n.position
  from (
    select id, row_number() over (partition by request_id order by created_at, id) as position
      from public.tasks
     where request_id is not null
  ) n
 where t.id = n.id
   and t.request_position is null;


-- 2. Viste ricreate ----------------------------------------------------

drop view public.v_section_progress;
drop view public.v_request_progress;
drop view public.v_task_groups;
drop view public.v_priorities;
drop view public.v_tasks;

create view public.v_tasks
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
  )                                                               as last_activity
from public.tasks t
join public.projects p on p.id = t.project_id
left join public.checkpoints c on c.id = t.checkpoint_id
where t.trashed_at is null;

create view public.v_priorities
with (security_invoker = true)
as
select
  x.*,
  row_number() over (
    order by
      x.manual_rank nulls last,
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

create view public.v_task_groups
with (security_invoker = true)
as
select
  vt.id,
  vt.project_id,
  vt.feature_id,
  vt.request_id,
  vt.request_position,
  vt.title,
  vt.status,
  vt.estimated_hours,
  case
    when vt.status = 'done'    then 'done'
    when vt.status = 'on_hold' then 'on_hold'
    when vt.is_blocked         then 'blocked'
    when vt.is_waiting         then 'needs_answer'
    else 'ready'
  end as progress_group,
  (vt.status = 'done'
   and coalesce(btrim(vt.close_open_questions), '') <> '') as has_open_questions
from public.v_tasks vt
where vt.status <> 'cancelled';

comment on view public.v_task_groups is
  'Ogni task non annullato e fuori dal cestino in un gruppo: done, on_hold, blocked, needs_answer, ready (in quest''ordine). has_open_questions: fatto, ma con domande aperte nelle note di chiusura.';

create view public.v_section_progress
with (security_invoker = true)
as
select
  s.project_id,
  s.feature_id,
  s.feature_name,
  s.position,
  count(g.id)                                                    as total,
  count(g.id) filter (where g.progress_group = 'done')           as done,
  count(g.id) filter (where g.progress_group = 'ready')          as ready,
  count(g.id) filter (where g.progress_group = 'needs_answer')   as needs_answer,
  count(g.id) filter (where g.progress_group = 'blocked')        as blocked,
  count(g.id) filter (where g.has_open_questions)                as done_with_questions,
  case when count(g.id) > 0 then
    round(100.0 * count(g.id) filter (where g.progress_group = 'done') / count(g.id))::integer
  end                                                            as done_percent,
  coalesce(sum(g.estimated_hours), 0)                            as estimated_hours,
  coalesce(sum(g.estimated_hours) filter (where g.progress_group = 'done'), 0)
                                                                 as estimated_hours_done,
  count(g.id) filter (where g.progress_group = 'on_hold')        as on_hold
from (
  -- le sezioni del progetto, anche senza task, più "senza sezione"
  select f.project_id, f.id as feature_id, f.name as feature_name, f.position
    from public.features f
  union all
  select p.id, null, null, null
    from public.projects p
) s
left join public.v_task_groups g
  on g.project_id = s.project_id
 and g.feature_id is not distinct from s.feature_id
group by s.project_id, s.feature_id, s.feature_name, s.position
-- "senza sezione" solo se ha task
having s.feature_id is not null or count(g.id) > 0;

create view public.v_request_progress
with (security_invoker = true)
as
select
  r.id           as request_id,
  r.project_id,
  r.title,
  r.channel,
  r.person,
  r.request_date,
  count(g.id)                                                    as total,
  count(g.id) filter (where g.progress_group = 'done')           as done,
  count(g.id) filter (where g.progress_group = 'ready')          as ready,
  count(g.id) filter (where g.progress_group = 'needs_answer')   as needs_answer,
  count(g.id) filter (where g.progress_group = 'blocked')        as blocked,
  count(g.id) filter (where g.has_open_questions)                as done_with_questions,
  case when count(g.id) > 0 then
    round(100.0 * count(g.id) filter (where g.progress_group = 'done') / count(g.id))::integer
  end                                                            as done_percent,
  coalesce(sum(g.estimated_hours), 0)                            as estimated_hours,
  coalesce(sum(g.estimated_hours) filter (where g.progress_group = 'done'), 0)
                                                                 as estimated_hours_done,
  count(g.id) filter (where g.progress_group = 'on_hold')        as on_hold,
  -- il numero più alto dei task della richiesta, anche annullati o nel
  -- cestino: è il "di 7" di "4/7"; null se nessuno ha un numero
  (select max(t.request_position) from public.tasks t where t.request_id = r.id)
                                                                 as last_position
from public.requests r
left join public.v_task_groups g on g.request_id = r.id
group by r.id;

comment on view public.v_section_progress is
  'Avanzamento per sezione (features) di ogni progetto: task per gruppo, percentuale fatta e ore stimate. feature_id null: i task senza sezione.';

comment on view public.v_request_progress is
  'Avanzamento per richiesta: task per gruppo, percentuale fatta, ore stimate e last_position (il numero più alto dei suoi task). Il testo della fonte resta in requests.';
