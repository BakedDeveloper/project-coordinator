-- Issue #110: il numero delle fonti specifiche (richieste).
--
-- Ogni richiesta ha un numero progressivo dentro il suo progetto
-- (requests.number): lo dà il database quando la richiesta nasce e non cambia
-- più. L'app lo mostra come riferimento «fonte 3 → task 8/10». Le richieste
-- che ci sono già si numerano per data della richiesta, poi per creazione.
--
-- Solo aggiunte: una colonna, un vincolo, una funzione con il suo trigger,
-- una colonna in più in v_tasks e v_request_progress. v_priorities si
-- ricrea uguale (prende request_number da v_tasks.*): l'ordine delle
-- priorità non cambia.


-- 1. La colonna, con i numeri delle richieste di oggi --------------------

alter table public.requests add column number integer;

update public.requests r
   set number = n.rn
  from (
    select id,
           row_number() over (
             partition by project_id
             order by request_date nulls last, created_at, id
           ) as rn
      from public.requests
  ) n
 where n.id = r.id;

alter table public.requests
  alter column number set not null,
  add constraint requests_number_positive check (number > 0),
  add constraint requests_project_number_key unique (project_id, number);

comment on column public.requests.number is
  'Numero della richiesta nel suo progetto (1, 2, 3…): lo assegna il database alla creazione e non cambia più. Non va mai scritto a mano.';


-- 2. Il numero lo assegna il database ------------------------------------
-- Alla creazione: il numero più alto del progetto + 1, qualunque valore sia
-- stato scritto. Dopo: resta quello; solo se la richiesta passa a un altro
-- progetto prende il prossimo numero di quel progetto. Il lock per progetto
-- evita che due richieste create insieme prendano lo stesso numero.

create function public.requests_assign_number()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.project_id = old.project_id then
    new.number := old.number;
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('requests.number:' || new.project_id::text));
  select coalesce(max(r.number), 0) + 1
    into new.number
    from public.requests r
   where r.project_id = new.project_id;
  return new;
end;
$$;

comment on function public.requests_assign_number() is
  'Assegna requests.number: il prossimo del progetto alla creazione o al cambio di progetto, altrimenti lascia quello che c''era.';

create trigger requests_number before insert or update on public.requests
  for each row execute function public.requests_assign_number();


-- 3. Viste ---------------------------------------------------------------
-- Definizioni di 20261201234259_project_priority.sql (v_tasks, v_priorities)
-- e 20261201195346_request_position.sql (v_request_progress), con la sola
-- colonna in più, in fondo.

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
  coalesce(p.focus_on = public.today_rome(), false)              as project_focus_today,
  (select r.number from public.requests r where r.id = t.request_id)
                                                                  as request_number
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

create or replace view public.v_request_progress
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
                                                                 as last_position,
  r.number
from public.requests r
left join public.v_task_groups g on g.request_id = r.id
group by r.id;

comment on view public.v_request_progress is
  'Avanzamento per richiesta: numero, task per gruppo, percentuale fatta, ore stimate e last_position (il numero più alto dei suoi task). Il testo della fonte resta in requests.';
