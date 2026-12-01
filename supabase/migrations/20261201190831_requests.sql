-- =====================================================================
-- Coordinator — richieste e sezioni: legare i task e calcolare a che
-- punto sono (issue #87)
--
-- 1. requests: una riga per richiesta (una mail, una riunione, una
--    chiamata) di un progetto, con titolo ("Mail di Alfredo del 12/11
--    sull'export"), canale, persona, data, una nota o un link facoltativi
--    e il testo della fonte parola per parola (source_text). Le richieste
--    non si cancellano, come progetti e persone.
--
-- 2. tasks.request_id: la richiesta da cui nasce il task, dello stesso
--    progetto. tasks.source_quote: la frase esatta della fonte da cui
--    nasce. La sezione resta tasks.feature_id (tabella features). I campi
--    della fonte di #67 restano sul task: un task con una richiesta mostra
--    la fonte della richiesta.
--
-- 3. v_task_groups: ogni task in uno di quattro gruppi, calcolati qui
--    (CLAUDE.md, regola 5), in quest'ordine:
--      done          stato done; con domande aperte nelle note di chiusura
--                    resta done e porta il segnale has_open_questions;
--      blocked       dipende da un altro task (is_blocked);
--      needs_answer  aspetta qualcuno o ha una domanda da fare (is_waiting);
--      ready         il resto dei task aperti (todo, in_progress, on_hold).
--    Restano fuori i task annullati e quelli nel cestino.
--
-- 4. v_section_progress e v_request_progress: i conteggi per sezione e
--    per richiesta, per le barre e le percentuali. La misura è il numero
--    di task; le ore stimate sono la seconda misura.
--
-- Il testo della fonte contiene dettagli dei progetti di lavoro: come il
-- resto del coordinatore non va mai nei log né nella console.
--
-- v_tasks espone t.*: per mostrare le colonne nuove va ricreata, e con
-- lei v_priorities che ne dipende. Le definizioni restano quelle di
-- 20261201150325_tasks_trash.sql, senza altre modifiche.
-- =====================================================================


-- 1. Richieste --------------------------------------------------------

create table public.requests (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete restrict,
  title           text not null
                  check (char_length(btrim(title)) between 1 and 200),
  channel         text
                  check (channel in ('email', 'teams', 'call', 'meeting', 'in_person', 'other')),
  person          text
                  check (person is null or char_length(btrim(person)) between 1 and 120),
  request_date    date,
  note            text
                  check (note is null or char_length(btrim(note)) between 1 and 500),
  source_text     text
                  check (source_text is null or char_length(btrim(source_text)) between 1 and 50000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_changed_by text not null default 'manual',
  unique (id, project_id)            -- serve alla FK composta da tasks
);

comment on table public.requests is
  'Richieste da cui nascono i task: una mail, una riunione, una chiamata. Non si cancellano.';
comment on column public.requests.title is
  'Titolo breve, es. "Mail di Alfredo del 12/11 sull''export".';
comment on column public.requests.channel is
  'Canale: email, teams, call (chiamata), meeting (riunione), in_person (di persona), other. Null: non indicato.';
comment on column public.requests.person is
  'Chi ha fatto la richiesta, testo libero (es. "Alfredo", "Cliente Reply"). Null: non indicato.';
comment on column public.requests.request_date is
  'Quando è arrivata la richiesta. Null: non indicata.';
comment on column public.requests.note is
  'Nota o link alla fonte (es. il link alla mail). Null: nessuno.';
comment on column public.requests.source_text is
  'Il testo della fonte parola per parola: la mail o gli appunti della riunione. Mai nei log. Null: non salvato.';

create index requests_project_idx on public.requests (project_id, request_date desc);

create trigger requests_set_meta before insert or update on public.requests
  for each row execute function public.tg_set_meta();
create trigger requests_log after insert or update or delete on public.requests
  for each row execute function public.tg_log_activity();

alter table public.requests enable row level security;

-- Solo Simone dall'app, nessuna cancellazione (come progetti e persone).
-- Gli account dei progetti scrivono con il connettore, come postgres.
create policy owner_select on public.requests
  for select to authenticated using (public.is_coordinator_owner());
create policy owner_insert on public.requests
  for insert to authenticated with check (public.is_coordinator_owner());
create policy owner_update on public.requests
  for update to authenticated
  using (public.is_coordinator_owner()) with check (public.is_coordinator_owner());


-- 2. Task: richiesta e frase della fonte ------------------------------

alter table public.tasks
  add column request_id uuid,
  add column source_quote text
    check (source_quote is null or char_length(btrim(source_quote)) between 1 and 2000),
  -- la richiesta deve essere dello stesso progetto del task
  add constraint tasks_request_same_project
    foreign key (request_id, project_id) references public.requests (id, project_id)
    on delete restrict;

comment on column public.tasks.request_id is
  'La richiesta da cui nasce il task (requests), dello stesso progetto. Null: nessuna.';
comment on column public.tasks.source_quote is
  'La frase esatta della fonte da cui nasce il task, parola per parola. Mai nei log. Null: nessuna.';

create index tasks_request_idx on public.tasks (request_id);


-- 3. Viste ricreate con le colonne nuove ------------------------------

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


-- 4. Gruppi di avanzamento --------------------------------------------

create view public.v_task_groups
with (security_invoker = true)
as
select
  vt.id,
  vt.project_id,
  vt.feature_id,
  vt.request_id,
  vt.title,
  vt.status,
  vt.estimated_hours,
  case
    when vt.status = 'done' then 'done'
    when vt.is_blocked      then 'blocked'
    when vt.is_waiting      then 'needs_answer'
    else 'ready'
  end as progress_group,
  (vt.status = 'done'
   and coalesce(btrim(vt.close_open_questions), '') <> '') as has_open_questions
from public.v_tasks vt
where vt.status <> 'cancelled';

comment on view public.v_task_groups is
  'Ogni task non annullato e fuori dal cestino in un gruppo: done, blocked, needs_answer, ready (in quest''ordine). has_open_questions: fatto, ma con domande aperte nelle note di chiusura.';


-- 5. Conteggi per sezione e per richiesta -----------------------------
-- total conta i task dei quattro gruppi; done_percent è la parte fatta
-- (null se non ci sono task). Le ore stimate: totale e parte fatta.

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
                                                                 as estimated_hours_done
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

comment on view public.v_section_progress is
  'Avanzamento per sezione (features) di ogni progetto: task per gruppo, percentuale fatta e ore stimate. feature_id null: i task senza sezione.';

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
                                                                 as estimated_hours_done
from public.requests r
left join public.v_task_groups g on g.request_id = r.id
group by r.id;

comment on view public.v_request_progress is
  'Avanzamento per richiesta: task per gruppo, percentuale fatta e ore stimate. Il testo della fonte resta in requests.';
