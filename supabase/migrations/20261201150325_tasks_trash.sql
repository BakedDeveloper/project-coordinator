-- =====================================================================
-- Coordinator — cestino dei task (issue #84)
--
-- "Elimina" non cancella più subito: il task va nel cestino
-- (tasks.trashed_at) e si può ripristinare. Si cancella per sempre solo
-- dal cestino. Il cestino si svuota solo a mano.
--
-- - Stato, ordine e note del task non cambiano: ripristinato, torna
--   dov'era.
-- - Mai un task di origine GitHub: lo decide GitHub.
-- - Mai un task con ore registrate: le ore devono restare (per quelli
--   l'app propone Annullato).
-- - I task nel cestino escono da v_tasks e quindi da v_priorities e da
--   tutte le letture dell'app. Un task nel cestino non blocca più
--   nessuno.
-- - Mettere nel cestino e ripristinare sono update: restano in
--   activity_log, con last_changed_by e updated_at dai trigger.
-- - La data la scrive il database (funzioni trash_tasks e restore_tasks),
--   mai l'app (CLAUDE.md, regola 6).
-- =====================================================================


-- 1. La colonna --------------------------------------------------------

alter table public.tasks
  add column trashed_at timestamptz,
  add constraint tasks_trashed_not_github
    check (trashed_at is null or origin <> 'github');

comment on column public.tasks.trashed_at is
  'Quando Simone ha messo il task nel cestino. Null: il task non è nel cestino. Si scrive solo con trash_tasks e restore_tasks.';

create index tasks_trashed_at_idx on public.tasks (trashed_at desc)
  where trashed_at is not null;


-- 2. Un task con ore registrate non va nel cestino ----------------------
-- Vale per ogni strada, non solo per trash_tasks.

create function public.tg_tasks_trash_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.trashed_at is not null and old.trashed_at is null
     and exists (select 1 from public.time_entries te where te.task_id = new.id) then
    raise exception 'A task with logged hours cannot go to the trash'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger tasks_trash_guard
  before update of trashed_at on public.tasks
  for each row execute function public.tg_tasks_trash_guard();


-- 3. Mettere nel cestino e ripristinare ---------------------------------
-- Prendono un elenco di id e restituiscono quelli cambiati davvero: gli
-- altri (GitHub, con ore, già nel cestino, non trovati) restano come sono
-- e l'app dice quanti e perché. Lavorano con i permessi di chi chiama, quindi
-- valgono le policy RLS (solo Simone).

create function public.trash_tasks(task_ids uuid[])
returns setof uuid
language sql
security invoker
set search_path = ''
as $$
  update public.tasks t
     set trashed_at = now()
   where t.id = any (task_ids)
     and t.trashed_at is null
     and t.origin <> 'github'
     and not exists (select 1 from public.time_entries te where te.task_id = t.id)
  returning t.id;
$$;

comment on function public.trash_tasks(uuid[]) is
  'Mette nel cestino i task indicati, tranne quelli di GitHub e quelli con ore registrate. Restituisce gli id messi nel cestino.';

create function public.restore_tasks(task_ids uuid[])
returns setof uuid
language sql
security invoker
set search_path = ''
as $$
  update public.tasks t
     set trashed_at = null
   where t.id = any (task_ids)
     and t.trashed_at is not null
  returning t.id;
$$;

comment on function public.restore_tasks(uuid[]) is
  'Toglie dal cestino i task indicati: tornano nella loro colonna. Restituisce gli id ripristinati.';

revoke execute on function public.trash_tasks(uuid[]) from public, anon;
revoke execute on function public.restore_tasks(uuid[]) from public, anon;
grant execute on function public.trash_tasks(uuid[]) to authenticated;
grant execute on function public.restore_tasks(uuid[]) to authenticated;


-- 4. Si cancella per sempre solo dal cestino ----------------------------
-- Prima (issue #43) bastava che il task non fosse di GitHub.

drop policy owner_delete on public.tasks;

create policy owner_delete on public.tasks
  for delete to authenticated
  using (public.is_coordinator_owner() and origin <> 'github' and trashed_at is not null);


-- 5. Viste ricreate senza i task nel cestino ---------------------------
-- Come in 20261130120326_close_notes.sql, più:
-- - where t.trashed_at is null;
-- - un task nel cestino non blocca (is_blocked) e non è bloccato da chi
--   blocca (blocks_others conta solo i task fuori dal cestino).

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
