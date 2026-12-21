-- Il piano di oggi (issue #31, pagina Oggi).
--
-- Solo aggiunte:
--   - day_plan (nuova): i task scelti per un giorno, nell'ordine scelto a mano.
--     Una riga per giorno e task. Il task fatto resta nel piano del giorno
--     (serve per «fatti oggi»). I giorni passati restano: non si riportano
--     da soli al giorno dopo.
--   - v_day_plan_today: le righe di oggi (ora di Roma), così l'app non
--     calcola la data con il fuso del browser.
--
-- L'ordine del piano è una scelta del giorno, non una priorità: v_priorities
-- resta l'unica regola e non cambia.

create table public.day_plan (
  plan_date  date not null default public.today_rome(),
  task_id    uuid not null references public.tasks (id) on delete cascade,
  position   integer not null check (position >= 0),
  created_at timestamptz not null default now(),
  primary key (plan_date, task_id)
);

create index day_plan_task_id_idx on public.day_plan (task_id);

comment on table public.day_plan is
  'Piano del giorno: i task che Simone ha scelto per quel giorno, in ordine. Lo scrive solo l''app; non è una priorità (quella è v_priorities).';
comment on column public.day_plan.position is
  'Ordine scelto a mano nel giorno, da 0. L''app raggruppa per richiesta: la richiesta va dove sta il suo primo task.';

alter table public.day_plan enable row level security;

-- Solo Simone. Togliere un task dal piano cancella la riga: il task non cambia.
create policy owner_select on public.day_plan
  for select to authenticated using (public.is_coordinator_owner());
create policy owner_insert on public.day_plan
  for insert to authenticated with check (public.is_coordinator_owner());
create policy owner_update on public.day_plan
  for update to authenticated
  using (public.is_coordinator_owner()) with check (public.is_coordinator_owner());
create policy owner_delete on public.day_plan
  for delete to authenticated using (public.is_coordinator_owner());

create view public.v_day_plan_today
with (security_invoker = true)
as
select dp.task_id, dp.position, dp.created_at
from public.day_plan dp
where dp.plan_date = public.today_rome();

comment on view public.v_day_plan_today is
  'Le righe di day_plan di oggi (ora di Roma), in ordine di position.';
