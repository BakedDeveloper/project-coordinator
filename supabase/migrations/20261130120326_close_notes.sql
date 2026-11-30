-- =====================================================================
-- Coordinator — note di chiusura dei task e filtro "Solo chiusi oggi"
-- (issue #68)
--
-- 1. tasks: tre note da leggere prima di una call, per i task fatti.
--    close_request: cosa è stato chiesto. close_solution: cosa è stato
--    fatto. close_open_questions: cosa resta da chiarire, una domanda
--    per riga (l'app conta le righe non vuote). Tutto facoltativo.
--
-- 2. user_preferences.done_today_only: il bottone "Solo chiusi oggi"
--    della colonna Fatto, salvato come le altre scelte della board.
--
-- 3. user_preferences.grouped_columns non serve più: l'app usa
--    column_grouping (20261128102318_request_source_and_grouping.sql).
--
-- v_tasks espone t.*: per mostrare le colonne nuove va ricreata, e con
-- lei v_priorities che ne dipende. Le definizioni restano quelle di
-- 20261128102318_request_source_and_grouping.sql, senza altre modifiche.
-- =====================================================================

-- 1. Note di chiusura -------------------------------------------------

alter table public.tasks
  add column close_request text
    check (close_request is null or char_length(btrim(close_request)) between 1 and 4000),
  add column close_solution text
    check (close_solution is null or char_length(btrim(close_solution)) between 1 and 4000),
  add column close_open_questions text
    check (close_open_questions is null or char_length(btrim(close_open_questions)) between 1 and 4000);

comment on column public.tasks.close_request is
  'Nota di chiusura: cosa è stato chiesto, in breve. Null: nessuna.';
comment on column public.tasks.close_solution is
  'Nota di chiusura: cosa è stato fatto e dove (rilascio, PR, ambiente). Null: nessuna.';
comment on column public.tasks.close_open_questions is
  'Nota di chiusura: domande ancora aperte, una per riga. Null: nessuna.';

-- 2. Filtro "Solo chiusi oggi" ---------------------------------------

alter table public.user_preferences
  add column done_today_only boolean not null default false;

comment on column public.user_preferences.done_today_only is
  'Colonna Fatto delle board: true mostra solo i task chiusi oggi, false gli ultimi 14 giorni.';

-- 3. Colonna sostituita da column_grouping ----------------------------

alter table public.user_preferences
  drop column grouped_columns;

-- 4. Viste ricreate con le colonne nuove -----------------------------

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
             and bt.status not in ('done', 'cancelled'))          as is_blocked,
  (t.status not in ('done', 'cancelled')
   and exists (select 1 from public.blocks b
                where b.blocking_task_id = t.id))                 as blocks_others,
  greatest(
    t.updated_at,
    (select max(w.updated_at)  from public.waiting_items w where w.task_id = t.id),
    (select max(te.created_at) from public.time_entries te where te.task_id = t.id)
  )                                                               as last_activity
from public.tasks t
join public.projects p on p.id = t.project_id
left join public.checkpoints c on c.id = t.checkpoint_id;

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
