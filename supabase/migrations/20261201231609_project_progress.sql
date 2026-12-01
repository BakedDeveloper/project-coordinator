-- =====================================================================
-- Coordinator — avanzamento di tutto il progetto, per la mappa delle
-- sezioni (issue #88, idea 1)
--
-- La mappa delle sezioni mostra in alto quanto è fatto di tutto il
-- progetto, e su ogni riquadro quante richieste tocca la sezione e il suo
-- colore. Anche questi numeri li calcola il database (CLAUDE.md, regola 5):
--
-- 1. v_section_progress prende due colonne in fondo: requests (quante
--    richieste diverse hanno task nella sezione) e feature_color (il colore
--    della sezione, null per "senza sezione").
-- 2. v_project_progress, nuova: per ogni progetto i task di ogni gruppo,
--    la percentuale fatta e le ore stimate, con le stesse regole delle
--    altre viste (v_task_groups: fuori i task annullati e quelli nel
--    cestino).
--
-- Solo create or replace e create: niente si cancella.
-- =====================================================================


-- 1. Sezioni: richieste e colore --------------------------------------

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
  count(g.id) filter (where g.progress_group = 'on_hold')        as on_hold,
  count(distinct g.request_id)                                   as requests,
  s.color                                                        as feature_color
from (
  -- le sezioni del progetto, anche senza task, più "senza sezione"
  select f.project_id, f.id as feature_id, f.name as feature_name, f.position, f.color
    from public.features f
  union all
  select p.id, null, null, null, null
    from public.projects p
) s
left join public.v_task_groups g
  on g.project_id = s.project_id
 and g.feature_id is not distinct from s.feature_id
group by s.project_id, s.feature_id, s.feature_name, s.position, s.color
-- "senza sezione" solo se ha task
having s.feature_id is not null or count(g.id) > 0;

comment on view public.v_section_progress is
  'Avanzamento per sezione (features) di ogni progetto: task per gruppo, percentuale fatta, ore stimate, quante richieste la toccano e il colore. feature_id null: i task senza sezione.';


-- 2. Tutto il progetto ------------------------------------------------

create view public.v_project_progress
with (security_invoker = true)
as
select
  p.id                                                           as project_id,
  count(g.id)                                                    as total,
  count(g.id) filter (where g.progress_group = 'done')           as done,
  count(g.id) filter (where g.progress_group = 'ready')          as ready,
  count(g.id) filter (where g.progress_group = 'needs_answer')   as needs_answer,
  count(g.id) filter (where g.progress_group = 'blocked')        as blocked,
  count(g.id) filter (where g.progress_group = 'on_hold')        as on_hold,
  count(g.id) filter (where g.has_open_questions)                as done_with_questions,
  case when count(g.id) > 0 then
    round(100.0 * count(g.id) filter (where g.progress_group = 'done') / count(g.id))::integer
  end                                                            as done_percent,
  coalesce(sum(g.estimated_hours), 0)                            as estimated_hours,
  coalesce(sum(g.estimated_hours) filter (where g.progress_group = 'done'), 0)
                                                                 as estimated_hours_done
from public.projects p
left join public.v_task_groups g on g.project_id = p.id
group by p.id;

comment on view public.v_project_progress is
  'Avanzamento di tutto il progetto: task per gruppo, percentuale fatta e ore stimate, con le regole di v_task_groups.';
