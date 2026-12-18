-- Issue #142: la Panoramica del progetto, e i task chiesti da qualcuno
-- distinti da quelli aggiunti da noi.
--
-- Solo aggiunte: nessuna vista si cancella. Le viste che cambiano prendono
-- una colonna in più, in fondo (create or replace).
--
-- 1. tasks.requested: true se una persona ha chiesto il task espressamente,
--    false se l'abbiamo aggiunto noi (funzionalità, sicurezza, rilascio,
--    infrastruttura, correzione, idea), anche dentro una richiesta. Si
--    riempie la prima volta da source_person (chi l'ha chiesto); poi lo
--    scrivono gli account e Simone lo può cambiare. Il riempimento non tocca
--    updated_at, last_changed_by né il registro: i task non sono cambiati, è
--    il campo che è nuovo.
-- 2. v_tasks, v_priorities e v_task_groups espongono requested (e
--    v_task_groups anche kind). v_tasks ora elenca le colonne di tasks una
--    per una, invece di t.*: con t.* la colonna nuova finirebbe in mezzo e
--    la vista andrebbe cancellata e ricreata con tutte quelle che dipendono
--    da lei. Ordine delle priorità invariato.
-- 3. I testi della Panoramica, in tre livelli (call, simple, tech), con la
--    data in cui sono stati scritti, messa dal database quando un testo
--    cambia:
--    - projects: di cosa parla, e la frase per la call (una sola);
--    - requests: cosa è stato fatto;
--    - work_notes (nuova): cosa è stato fatto nel lavoro nostro, una riga
--      per progetto e natura (tasks.kind; 'other' per i task senza natura).
-- 4. v_overview_done: le richieste e i gruppi del lavoro nostro con almeno
--    un task chiuso negli ultimi 14 giorni, con i loro testi e se il testo è
--    più vecchio dell'ultima modifica dei loro task.
-- 5. v_work_split: i conteggi per gruppo di avanzamento, chiesti e nostri
--    (i nostri per natura), come v_project_progress.
-- 6. user_preferences.overview_level: il livello scelto resta.
--
-- I testi contengono dettagli dei progetti di lavoro: mai nei log.


-- 1. Chiesto o nostro ------------------------------------------------------

alter table public.tasks
  add column requested boolean not null default false;

comment on column public.tasks.requested is
  'True: una persona l''ha chiesto espressamente (source_person dice chi). False: l''abbiamo aggiunto noi, di qualunque natura (kind), anche dentro una richiesta.';

alter table public.tasks disable trigger user;

update public.tasks
   set requested = true
 where source_person is not null;

alter table public.tasks enable trigger user;


-- 2. Viste dei task -----------------------------------------------------------
-- Definizioni di 20261202154242_request_number.sql (v_tasks, v_priorities) e
-- 20261201195346_request_position.sql (v_task_groups), con le sole colonne in
-- più, in fondo.

create or replace view public.v_tasks
with (security_invoker = true)
as
select
  t.id,
  t.project_id,
  t.feature_id,
  t.title,
  t.status,
  t.impact,
  t.due_date,
  t.next_action,
  t.estimated_hours,
  t.kind,
  t.position,
  t.origin,
  t.github_issue_number,
  t.completed_at,
  t.created_at,
  t.updated_at,
  t.last_changed_by,
  t.checkpoint_id,
  t.description,
  t.manual_rank,
  t.source_channel,
  t.source_person,
  t.source_date,
  t.source_note,
  t.close_request,
  t.close_solution,
  t.close_open_questions,
  t.trashed_at,
  t.request_id,
  t.source_quote,
  t.request_position,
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
                                                                  as request_number,
  t.requested
from public.tasks t
join public.projects p on p.id = t.project_id
left join public.checkpoints c on c.id = t.checkpoint_id
where t.trashed_at is null;

create or replace view public.v_priorities
with (security_invoker = true)
as
select
  x.id,
  x.project_id,
  x.feature_id,
  x.title,
  x.status,
  x.impact,
  x.due_date,
  x.next_action,
  x.estimated_hours,
  x.kind,
  x.position,
  x.origin,
  x.github_issue_number,
  x.completed_at,
  x.created_at,
  x.updated_at,
  x.last_changed_by,
  x.checkpoint_id,
  x.description,
  x.manual_rank,
  x.source_channel,
  x.source_person,
  x.source_date,
  x.source_note,
  x.close_request,
  x.close_solution,
  x.close_open_questions,
  x.trashed_at,
  x.request_id,
  x.source_quote,
  x.request_position,
  x.project_name,
  x.project_scope,
  x.project_status,
  x.checkpoint_name,
  x.checkpoint_due_date,
  x.effective_due_date,
  x.waiting_on,
  x.is_waiting,
  x.has_question_to_ask,
  x.is_blocked,
  x.blocks_others,
  x.last_activity,
  x.project_priority_position,
  x.project_focus_today,
  x.request_number,
  x.priority_level,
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
  ) as priority_rank,
  x.requested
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

create or replace view public.v_task_groups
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
    when vt.status = 'done' then 'done'
    when vt.status = 'on_hold' then 'on_hold'
    when vt.is_blocked then 'blocked'
    when vt.is_waiting then 'needs_answer'
    else 'ready'
  end as progress_group,
  (vt.status = 'done' and coalesce(btrim(vt.close_open_questions), '') <> '') as has_open_questions,
  vt.requested,
  vt.kind
from public.v_tasks vt
where vt.status <> 'cancelled';


-- 3. Testi della Panoramica --------------------------------------------------

-- Il giorno in cui un testo è stato scritto lo mette il database, quando
-- almeno uno dei testi del gruppo cambia.

alter table public.projects
  add column about_call text
    check (about_call is null or char_length(btrim(about_call)) between 1 and 400),
  add column about_simple text
    check (about_simple is null or char_length(btrim(about_simple)) between 1 and 2000),
  add column about_tech text
    check (about_tech is null or char_length(btrim(about_tech)) between 1 and 2000),
  add column call_line text
    check (call_line is null or char_length(btrim(call_line)) between 1 and 400),
  add column about_written_at timestamptz;

comment on column public.projects.about_call is
  'Panoramica, livello «Per la call»: di cosa parla il progetto in una frase. Lo scrive l''account.';
comment on column public.projects.about_simple is
  'Panoramica, livello «Semplice»: di cosa parla il progetto, per chi non lo conosce.';
comment on column public.projects.about_tech is
  'Panoramica, livello «Tecnico»: il contesto tecnico del progetto.';
comment on column public.projects.call_line is
  'Panoramica: la frase da dire in una call su come va il progetto, uguale nei tre livelli.';
comment on column public.projects.about_written_at is
  'Quando about_* o call_line sono cambiati l''ultima volta. Lo mette il database.';

alter table public.requests
  add column done_call text
    check (done_call is null or char_length(btrim(done_call)) between 1 and 400),
  add column done_simple text
    check (done_simple is null or char_length(btrim(done_simple)) between 1 and 1500),
  add column done_tech text
    check (done_tech is null or char_length(btrim(done_tech)) between 1 and 1500),
  add column done_written_at timestamptz;

comment on column public.requests.done_call is
  'Panoramica, «Per la call»: cosa è stato fatto per questa richiesta, in una frase.';
comment on column public.requests.done_simple is
  'Panoramica, «Semplice»: cosa è stato fatto per questa richiesta.';
comment on column public.requests.done_tech is
  'Panoramica, «Tecnico»: cosa è stato fatto per questa richiesta, con i dettagli tecnici.';
comment on column public.requests.done_written_at is
  'Quando done_* sono cambiati l''ultima volta. Lo mette il database.';

create table public.work_notes (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete restrict,
  kind            text not null
                  check (kind ~ '^[a-z_]{1,40}$'),
  title           text not null
                  check (char_length(btrim(title)) between 1 and 200),
  done_call       text
                  check (done_call is null or char_length(btrim(done_call)) between 1 and 400),
  done_simple     text
                  check (done_simple is null or char_length(btrim(done_simple)) between 1 and 1500),
  done_tech       text
                  check (done_tech is null or char_length(btrim(done_tech)) between 1 and 1500),
  written_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_changed_by text not null default 'manual',
  constraint work_notes_one_per_kind unique (project_id, kind)
);

comment on table public.work_notes is
  'Panoramica: cosa è stato fatto nel lavoro nostro (task con requested = false), una riga per progetto e natura. Non si cancella: si riscrive.';
comment on column public.work_notes.kind is
  'La natura, uguale a tasks.kind (feature, security, release, infra, fix…); other per i task nostri senza natura.';
comment on column public.work_notes.title is
  'Il titolo breve del gruppo nella Panoramica (es. "Librerie aggiornate").';
comment on column public.work_notes.written_at is
  'Quando done_* o title sono cambiati l''ultima volta. Lo mette il database.';

create trigger work_notes_set_meta before insert or update on public.work_notes
  for each row execute function public.tg_set_meta();
create trigger work_notes_log after insert or update or delete on public.work_notes
  for each row execute function public.tg_log_activity();

alter table public.work_notes enable row level security;

-- Solo Simone dall'app, nessuna cancellazione. Gli account scrivono con il
-- connettore, come postgres.
create policy owner_select on public.work_notes
  for select to authenticated using (public.is_coordinator_owner());
create policy owner_insert on public.work_notes
  for insert to authenticated with check (public.is_coordinator_owner());
create policy owner_update on public.work_notes
  for update to authenticated
  using (public.is_coordinator_owner()) with check (public.is_coordinator_owner());

create function public.tg_overview_written()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'projects' then
    if tg_op = 'INSERT'
       or new.about_call is distinct from old.about_call
       or new.about_simple is distinct from old.about_simple
       or new.about_tech is distinct from old.about_tech
       or new.call_line is distinct from old.call_line then
      new.about_written_at := case
        when coalesce(new.about_call, new.about_simple, new.about_tech, new.call_line) is null then null
        else now() end;
    else
      new.about_written_at := old.about_written_at;
    end if;
  elsif tg_table_name = 'requests' then
    if tg_op = 'INSERT'
       or new.done_call is distinct from old.done_call
       or new.done_simple is distinct from old.done_simple
       or new.done_tech is distinct from old.done_tech then
      new.done_written_at := case
        when coalesce(new.done_call, new.done_simple, new.done_tech) is null then null
        else now() end;
    else
      new.done_written_at := old.done_written_at;
    end if;
  else
    if tg_op = 'INSERT'
       or new.title is distinct from old.title
       or new.done_call is distinct from old.done_call
       or new.done_simple is distinct from old.done_simple
       or new.done_tech is distinct from old.done_tech then
      new.written_at := now();
    else
      new.written_at := old.written_at;
    end if;
  end if;
  return new;
end;
$$;

comment on function public.tg_overview_written() is
  'Mette la data in cui i testi della Panoramica sono stati scritti (projects.about_written_at, requests.done_written_at, work_notes.written_at). Nessuno la scrive a mano.';

create trigger projects_overview_written before insert or update on public.projects
  for each row execute function public.tg_overview_written();
create trigger requests_overview_written before insert or update on public.requests
  for each row execute function public.tg_overview_written();
create trigger work_notes_overview_written before insert or update on public.work_notes
  for each row execute function public.tg_overview_written();


-- 4. Fatto negli ultimi 14 giorni -------------------------------------------

create view public.v_overview_done
with (security_invoker = true)
as
with groups as (
  select
    t.project_id,
    case when t.requested then t.request_id end                as request_id,
    case when t.requested then null
         else coalesce(t.kind, 'other') end                     as kind,
    max(t.updated_at)                                           as last_task_change,
    max(t.completed_at) filter (where t.status = 'done')        as last_done_at,
    count(*) filter (
      where t.status = 'done'
        and t.completed_at >= now() - interval '14 days')       as done_recently
  from public.tasks t
  where t.trashed_at is null
    and (t.request_id is not null or not t.requested)
  group by 1, 2, 3
)
select
  g.project_id,
  g.request_id,
  r.number                                                      as request_number,
  g.kind,
  coalesce(r.title, w.title)                                    as title,
  coalesce(r.done_call, w.done_call)                            as done_call,
  coalesce(r.done_simple, w.done_simple)                        as done_simple,
  coalesce(r.done_tech, w.done_tech)                            as done_tech,
  coalesce(r.done_written_at, w.written_at)                     as written_at,
  (coalesce(r.done_written_at, w.written_at) is not null
   and coalesce(r.done_written_at, w.written_at) < g.last_task_change) as text_behind,
  g.done_recently,
  g.last_done_at,
  g.last_task_change
from groups g
left join public.requests r on r.id = g.request_id
left join public.work_notes w on w.project_id = g.project_id and w.kind = g.kind
where g.done_recently > 0;

comment on view public.v_overview_done is
  'Panoramica, «Fatto negli ultimi 14 giorni»: le richieste (dai task chiesti) e i gruppi del lavoro nostro (per natura) con almeno un task chiuso negli ultimi 14 giorni, con i testi nei tre livelli. text_behind: il testo è più vecchio dell''ultima modifica dei loro task.';


-- 5. Chiesti e nostri -------------------------------------------------------

create view public.v_work_split
with (security_invoker = true)
as
select
  g.project_id,
  g.requested,
  case when g.requested then null else coalesce(g.kind, 'other') end as kind,
  count(*)                                                     as total,
  count(*) filter (where g.progress_group = 'done')            as done,
  count(*) filter (where g.progress_group = 'ready')           as ready,
  count(*) filter (where g.progress_group = 'needs_answer')    as needs_answer,
  count(*) filter (where g.progress_group = 'blocked')         as blocked,
  count(*) filter (where g.progress_group = 'on_hold')         as on_hold
from public.v_task_groups g
group by 1, 2, 3;

comment on view public.v_work_split is
  'I task di ogni progetto divisi in chiesti (requested, una riga) e nostri (una riga per natura), contati per gruppo di avanzamento come v_project_progress. Annullati esclusi.';


-- 6. Il livello scelto --------------------------------------------------------

alter table public.user_preferences
  add column overview_level text
    check (overview_level in ('call', 'simple', 'tech'));

comment on column public.user_preferences.overview_level is
  'Il livello di lettura della Panoramica: call, simple o tech. Null: simple.';
