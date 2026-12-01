-- =====================================================================
-- Coordinator — i task sospesi in un gruppo a parte (issue #87)
--
-- In 20261201190831_requests.sql i task on_hold contavano tra i pronti
-- (o tra quelli in attesa di risposta). Simone li vuole a parte
-- (01/12/2026): un quinto gruppo on_hold. L'ordine dei gruppi diventa:
--   done, on_hold, blocked, needs_answer, ready.
-- Un task sospeso resta sospeso anche se aspetta qualcuno o è bloccato.
--
-- Solo create or replace: v_task_groups cambia il calcolo, non le
-- colonne; le due viste dei conteggi prendono la colonna on_hold in fondo.
-- =====================================================================

create or replace view public.v_task_groups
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

create or replace view public.v_section_progress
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
  count(g.id) filter (where g.progress_group = 'on_hold')        as on_hold
from public.requests r
left join public.v_task_groups g on g.request_id = r.id
group by r.id;
