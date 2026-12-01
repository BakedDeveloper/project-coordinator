-- Filtri dei task (issue #69): la scelta di Simone si salva e torna al
-- prossimo accesso. Valgono per Board, Task e Calendario.
--
-- user_preferences.task_filters è un oggetto; ogni chiave assente è un
-- filtro spento, null vuol dire nessun filtro:
--   projects   elenco di id di progetto (uuid), uno o più
--   scope      'work' o 'personal'
--   due        'today', 'week' (questa settimana) o 'overdue' (scaduti)
--   people     elenco di persone della fonte (source_person)
--   channels   elenco di canali della fonte (source_channel)
--   no_source  true: solo i task senza fonte
--   signals    elenco tra open_questions (domande aperte nelle note di
--              chiusura), waiting (aspetta qualcuno), blocked,
--              question_to_ask (domanda da fare) e changed_by_projects
--              (cambiati dagli account Claude nelle ultime 24 ore)
-- Es. {"projects": ["…"], "due": "week", "signals": ["open_questions"]}.
--
-- Aggiunge soltanto: una funzione di controllo e una colonna.

create function public.is_valid_task_filters(filters jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  -- The case expressions keep jsonb_each and jsonb_array_elements away from
  -- values of the wrong type: "or" does not promise to stop at the first true.
  select case
    when jsonb_typeof(filters) <> 'object' then false
    else not exists (
      select 1
        from jsonb_each(filters) as e(filter_key, filter_value)
       where case e.filter_key
               when 'scope' then
                 jsonb_typeof(e.filter_value) <> 'string'
                 or e.filter_value #>> '{}' not in ('work', 'personal')
               when 'due' then
                 jsonb_typeof(e.filter_value) <> 'string'
                 or e.filter_value #>> '{}' not in ('today', 'week', 'overdue')
               when 'no_source' then
                 e.filter_value <> 'true'::jsonb
               when 'projects' then
                 case
                   when jsonb_typeof(e.filter_value) <> 'array' then true
                   else jsonb_array_length(e.filter_value) = 0
                     or exists (
                          select 1
                            from jsonb_array_elements(e.filter_value) as v(item)
                           where jsonb_typeof(v.item) <> 'string'
                              or v.item #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
                 end
               when 'people' then
                 case
                   when jsonb_typeof(e.filter_value) <> 'array' then true
                   else jsonb_array_length(e.filter_value) = 0
                     or exists (
                          select 1
                            from jsonb_array_elements(e.filter_value) as v(item)
                           where jsonb_typeof(v.item) <> 'string'
                              or char_length(btrim(v.item #>> '{}')) not between 1 and 120)
                 end
               when 'channels' then
                 case
                   when jsonb_typeof(e.filter_value) <> 'array' then true
                   else jsonb_array_length(e.filter_value) = 0
                     or exists (
                          select 1
                            from jsonb_array_elements(e.filter_value) as v(item)
                           where jsonb_typeof(v.item) <> 'string'
                              or v.item #>> '{}' not in ('email', 'teams', 'call', 'meeting', 'in_person', 'other'))
                 end
               when 'signals' then
                 case
                   when jsonb_typeof(e.filter_value) <> 'array' then true
                   else jsonb_array_length(e.filter_value) = 0
                     or exists (
                          select 1
                            from jsonb_array_elements(e.filter_value) as v(item)
                           where jsonb_typeof(v.item) <> 'string'
                              or v.item #>> '{}' not in ('open_questions', 'waiting', 'blocked',
                                                          'question_to_ask', 'changed_by_projects'))
                 end
               else true
             end)
  end;
$$;

comment on function public.is_valid_task_filters(jsonb) is
  'Controllo di user_preferences.task_filters: chiavi tra projects, scope, due, people, channels, no_source e signals, ognuna con i suoi valori.';

alter table public.user_preferences
  add column task_filters jsonb
    check (task_filters is null or public.is_valid_task_filters(task_filters));

comment on column public.user_preferences.task_filters is
  'Filtri dei task di Board, Task e Calendario: {"projects": [uuid…], "scope": "work"|"personal", "due": "today"|"week"|"overdue", "people": […], "channels": […], "no_source": true, "signals": [open_questions, waiting, blocked, question_to_ask, changed_by_projects]}. Chiave assente: filtro spento. Null: nessun filtro.';
