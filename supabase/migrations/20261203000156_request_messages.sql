-- =====================================================================
-- Coordinator — la conversazione di una richiesta (issue #124)
--
-- 1. request_messages: un messaggio per riga, nella conversazione di una
--    richiesta con chi l'ha fatta: direzione (in: da loro, out: da
--    Simone), persona, canale, quando, il testo parola per parola. Il
--    testo della fonte della richiesta (requests.source_text) resta dov'è
--    e l'app lo mostra come primo messaggio: niente copie.
--    I messaggi non si cancellano, come le richieste: si correggono.
--
-- 2. waiting_items: il messaggio in cui la domanda è stata fatta
--    (asked_in_message_id, un messaggio out) e quello in cui ha avuto
--    risposta (answered_in_message_id, un messaggio in), più la risposta
--    in breve (answer). Il messaggio deve essere della richiesta del task.
--    Collegando un messaggio, asked_at e received_at vuoti prendono la sua
--    data: così domande e conversazione non si contraddicono.
--
-- Solo aggiunte: nessuna colonna o riga cancellata. Le viste non
-- cambiano (leggono colonne nominate di waiting_items, non w.*).
--
-- I testi dei messaggi contengono dettagli dei progetti di lavoro: come il
-- resto del coordinatore non vanno mai nei log né nella console.
-- =====================================================================


-- 1. Messaggi ---------------------------------------------------------

create table public.request_messages (
  id              uuid primary key default gen_random_uuid(),
  request_id      uuid not null references public.requests (id) on delete restrict,
  direction       text not null check (direction in ('in', 'out')),
  person          text
                  check (person is null or char_length(btrim(person)) between 1 and 120),
  channel         text
                  check (channel in ('email', 'teams', 'call', 'meeting', 'in_person', 'other')),
  sent_at         timestamptz not null,
  body            text not null
                  check (char_length(btrim(body)) between 1 and 50000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_changed_by text not null default 'manual'
);

comment on table public.request_messages is
  'La conversazione di una richiesta: un messaggio per riga. Non si cancellano. Il primo messaggio è requests.source_text, che resta lì.';
comment on column public.request_messages.direction is
  'in: dalla persona della richiesta (o da chi risponde per lei); out: da Simone.';
comment on column public.request_messages.person is
  'Chi ha scritto, testo libero (es. "Alfredo"). Null: la persona della richiesta per in, Simone per out.';
comment on column public.request_messages.channel is
  'Canale: email, teams, call, meeting, in_person, other. Null: non indicato (vale quello della richiesta).';
comment on column public.request_messages.sent_at is
  'Quando è stato mandato. Se si sa solo il giorno: mezzogiorno ora italiana, non mezzanotte.';
comment on column public.request_messages.body is
  'Il testo del messaggio parola per parola. Mai nei log.';

create index request_messages_request_idx on public.request_messages (request_id, sent_at);

create trigger request_messages_set_meta before insert or update on public.request_messages
  for each row execute function public.tg_set_meta();
create trigger request_messages_log after insert or update or delete on public.request_messages
  for each row execute function public.tg_log_activity();

alter table public.request_messages enable row level security;

-- Solo Simone dall'app, nessuna cancellazione (come le richieste).
-- Gli account dei progetti scrivono con il connettore, come postgres.
create policy owner_select on public.request_messages
  for select to authenticated using (public.is_coordinator_owner());
create policy owner_insert on public.request_messages
  for insert to authenticated with check (public.is_coordinator_owner());
create policy owner_update on public.request_messages
  for update to authenticated
  using (public.is_coordinator_owner()) with check (public.is_coordinator_owner());


-- 2. Domande e attese: in quale messaggio, e cosa è stato risposto ------

alter table public.waiting_items
  add column asked_in_message_id uuid
    references public.request_messages (id) on delete restrict,
  add column answered_in_message_id uuid
    references public.request_messages (id) on delete restrict,
  add column answer text
    check (answer is null or char_length(btrim(answer)) between 1 and 4000);

comment on column public.waiting_items.asked_in_message_id is
  'Il messaggio (out) in cui la domanda è stata fatta, della richiesta del task. Null: non registrato.';
comment on column public.waiting_items.answered_in_message_id is
  'Il messaggio (in) che ha dato la risposta o il materiale, della richiesta del task. Null: nessuno.';
comment on column public.waiting_items.answer is
  'La risposta in breve, con le parole di chi ha risposto. Mai nei log. Null: nessuna.';

create index waiting_items_asked_msg_idx
  on public.waiting_items (asked_in_message_id) where asked_in_message_id is not null;
create index waiting_items_answered_msg_idx
  on public.waiting_items (answered_in_message_id) where answered_in_message_id is not null;

-- Il messaggio deve essere della richiesta del task e nella direzione giusta;
-- le date vuote prendono quella del messaggio.
create function public.tg_waiting_item_messages()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  task_request uuid;
  msg record;
begin
  if new.asked_in_message_id is null and new.answered_in_message_id is null then
    return new;
  end if;

  select t.request_id into task_request from public.tasks t where t.id = new.task_id;

  if new.asked_in_message_id is not null then
    select m.request_id, m.direction, m.sent_at into msg
      from public.request_messages m where m.id = new.asked_in_message_id;
    if msg.request_id is distinct from task_request or msg.direction <> 'out' then
      raise exception 'asked_in_message_id: a message sent by Simone in the request of the task'
        using errcode = 'check_violation';
    end if;
    new.asked_at := coalesce(new.asked_at, msg.sent_at);
  end if;

  if new.answered_in_message_id is not null then
    select m.request_id, m.direction, m.sent_at into msg
      from public.request_messages m where m.id = new.answered_in_message_id;
    if msg.request_id is distinct from task_request or msg.direction <> 'in' then
      raise exception 'answered_in_message_id: a message received in the request of the task'
        using errcode = 'check_violation';
    end if;
    new.received_at := coalesce(new.received_at, msg.sent_at);
  end if;

  return new;
end;
$$;

comment on function public.tg_waiting_item_messages() is
  'Controlla che i messaggi di una domanda siano della richiesta del task (out per la domanda, in per la risposta) e riempie asked_at e received_at vuoti con la loro data.';

create trigger waiting_items_messages
  before insert or update of asked_in_message_id, answered_in_message_id, task_id
  on public.waiting_items
  for each row execute function public.tg_waiting_item_messages();
