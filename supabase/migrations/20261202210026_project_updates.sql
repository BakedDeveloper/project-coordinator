-- Issue #115: quando gli account hanno aggiornato ogni progetto, e cosa hanno cambiato.
--
-- Solo aggiunte: due viste in sola lettura sopra activity_log, che resta com'è.
--
-- v_project_activity: ogni riga del registro con il suo progetto. Le tabelle
-- con project_id lo danno da sole; projects è il progetto stesso; attese e
-- blocchi arrivano al progetto attraverso il loro task.
--
-- v_project_updates: le modifiche di un account (work o personal) a un
-- progetto, raggruppate in «aggiornamenti»: un nuovo aggiornamento comincia
-- dopo una pausa di più di 30 minuti. Le modifiche fatte da Simone nell'app
-- (manual) e da GitHub non contano. Le righe con lo stesso istante (stessa
-- transazione) si ordinano anche per id, così ogni modifica sta in un solo
-- aggiornamento.


create view public.v_project_activity
with (security_invoker = true)
as
select
  l.id,
  l.changed_at,
  l.source,
  l.table_name,
  l.record_id,
  l.operation,
  l.old_row,
  l.new_row,
  coalesce(
    case
      when l.table_name = 'projects' then l.record_id
      else (coalesce(l.new_row, l.old_row) ->> 'project_id')::uuid
    end,
    t.project_id
  ) as project_id,
  case l.table_name
    when 'tasks' then l.record_id
    when 'waiting_items' then (coalesce(l.new_row, l.old_row) ->> 'task_id')::uuid
    when 'blocks' then (coalesce(l.new_row, l.old_row) ->> 'blocked_task_id')::uuid
  end as task_id
from public.activity_log l
left join public.tasks t
  on t.id = case l.table_name
    when 'waiting_items' then (coalesce(l.new_row, l.old_row) ->> 'task_id')::uuid
    when 'blocks' then (coalesce(l.new_row, l.old_row) ->> 'blocked_task_id')::uuid
  end;

comment on view public.v_project_activity is
  'Il registro (activity_log) con il progetto di ogni riga e, quando c''è, il suo task. Sola lettura.';


create view public.v_project_updates
with (security_invoker = true)
as
with changes as (
  select
    a.*,
    case
      when lag(a.changed_at) over w is null
        or a.changed_at - lag(a.changed_at) over w > interval '30 minutes' then 1
      else 0
    end as starts_update
  from public.v_project_activity a
  where a.project_id is not null
    and a.source in ('work', 'personal')
  window w as (partition by a.project_id, a.source order by a.changed_at, a.id)
),
numbered as (
  select
    c.*,
    sum(c.starts_update) over (
      partition by c.project_id, c.source
      order by c.changed_at, c.id
      rows unbounded preceding
    ) as update_number
  from changes c
)
select
  n.project_id,
  n.source,
  n.update_number,
  min(n.changed_at) as started_at,
  max(n.changed_at) as ended_at,
  count(*) as changes,
  count(*) filter (where n.table_name = 'tasks' and n.operation = 'INSERT') as tasks_created,
  count(*) filter (
    where n.table_name = 'tasks'
      and n.operation = 'UPDATE'
      and n.old_row ->> 'status' is distinct from n.new_row ->> 'status'
  ) as status_changes,
  count(*) filter (where n.table_name = 'tasks' and n.operation = 'UPDATE') as tasks_updated,
  count(*) filter (where n.table_name = 'requests' and n.operation = 'INSERT') as requests_created,
  count(*) filter (where n.table_name in ('waiting_items', 'blocks')) as waits_and_blocks
from numbered n
group by n.project_id, n.source, n.update_number;

comment on view public.v_project_updates is
  'Gli aggiornamenti degli account (work, personal) a ogni progetto: modifiche senza pause di più di 30 minuti, con inizio, fine e conteggi. Il dettaglio è in v_project_activity fra started_at e ended_at.';
