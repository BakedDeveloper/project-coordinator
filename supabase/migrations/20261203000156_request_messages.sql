-- =====================================================================
-- Coordinator — la conversazione di una richiesta (issue #124)
--
-- 1. request_messages: le comunicazioni di una richiesta, una per riga,
--    con quante persone servono: chi scrive o parla (from_me, oppure
--    author), a chi (recipients: destinatari di una mail, partecipanti di
--    una call), canale, quando, oggetto per le mail e il testo parola per
--    parola. kind dice cos'è: message (una mail, un messaggio in chat),
--    transcript (la trascrizione di una call o di una riunione, con più
--    voci dentro), notes (gli appunti di Simone di qualcosa detto a voce).
--    Il testo della fonte della richiesta (requests.source_text) resta
--    dov'è e l'app lo mostra come prima comunicazione: niente copie.
--    Le comunicazioni non si cancellano, come le richieste: si correggono.
--
-- 2. waiting_items: la comunicazione in cui la domanda è stata fatta
--    (asked_in_message_id) e quella in cui ha avuto risposta
--    (answered_in_message_id), più la risposta in breve (answer). Possono
--    essere la stessa, ad esempio una call. La comunicazione deve essere
--    della richiesta del task. Collegandola, asked_at e received_at vuoti
--    prendono la sua data: così domande e conversazione non si
--    contraddicono.
--
-- Solo aggiunte: nessuna colonna o riga cancellata. Le viste non
-- cambiano (leggono colonne nominate di waiting_items, non w.*).
--
-- I testi contengono dettagli dei progetti di lavoro: come il resto del
-- coordinatore non vanno mai nei log né nella console.
-- =====================================================================


-- 1. Comunicazioni -----------------------------------------------------

create table public.request_messages (
  id              uuid primary key default gen_random_uuid(),
  request_id      uuid not null references public.requests (id) on delete restrict,
  kind            text not null default 'message'
                  check (kind in ('message', 'transcript', 'notes')),
  from_me         boolean not null default false,
  author          text
                  check (author is null or char_length(btrim(author)) between 1 and 120),
  recipients      text[]
                  check (recipients is null or cardinality(recipients) between 1 and 50),
  channel         text
                  check (channel in ('email', 'teams', 'call', 'meeting', 'in_person', 'other')),
  subject         text
                  check (subject is null or char_length(btrim(subject)) between 1 and 300),
  sent_at         timestamptz not null,
  body            text not null
                  check (char_length(btrim(body)) between 1 and 100000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_changed_by text not null default 'manual',
  -- un messaggio ha chi l'ha scritto: Simone o un altro; trascrizioni e
  -- appunti possono avere più voci, e allora author resta vuoto
  constraint request_messages_author
    check (kind <> 'message' or from_me or author is not null),
  constraint request_messages_author_not_me
    check (not (from_me and author is not null))
);

comment on table public.request_messages is
  'Le comunicazioni di una richiesta, una per riga: mail, messaggi, trascrizioni di call, appunti di cose dette a voce. Non si cancellano. La prima è requests.source_text, che resta lì.';
comment on column public.request_messages.kind is
  'message: una mail o un messaggio in chat; transcript: la trascrizione di una call o riunione, con più voci; notes: appunti di Simone di qualcosa detto a voce.';
comment on column public.request_messages.from_me is
  'True: l''ha scritto o detto Simone. Allora author resta vuoto.';
comment on column public.request_messages.author is
  'Chi ha scritto o parlato, testo libero (es. "Alfredo"). Obbligatorio per un message non di Simone; vuoto per trascrizioni e appunti con più voci.';
comment on column public.request_messages.recipients is
  'A chi: i destinatari di una mail o di un messaggio, i partecipanti di una call o riunione. Testo libero, Simone compreso se serve. Null: non indicati.';
comment on column public.request_messages.channel is
  'Canale: email, teams, call, meeting, in_person, other. Null: non indicato.';
comment on column public.request_messages.subject is
  'L''oggetto di una mail o il titolo di una riunione. Null: nessuno.';
comment on column public.request_messages.sent_at is
  'Quando è stata mandata o è avvenuta. Se si sa solo il giorno: mezzogiorno ora italiana, non mezzanotte.';
comment on column public.request_messages.body is
  'Il testo parola per parola: la mail, il messaggio, la trascrizione, gli appunti. Mai nei log.';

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


-- 2. Domande e attese: in quale comunicazione, e cosa è stato risposto

alter table public.waiting_items
  add column asked_in_message_id uuid
    references public.request_messages (id) on delete restrict,
  add column answered_in_message_id uuid
    references public.request_messages (id) on delete restrict,
  add column answer text
    check (answer is null or char_length(btrim(answer)) between 1 and 4000);

comment on column public.waiting_items.asked_in_message_id is
  'La comunicazione in cui la domanda è stata fatta, della richiesta del task. Null: non registrata.';
comment on column public.waiting_items.answered_in_message_id is
  'La comunicazione che ha dato la risposta o il materiale, della richiesta del task (anche la stessa della domanda, es. una call). Null: nessuna.';
comment on column public.waiting_items.answer is
  'La risposta in breve, con le parole di chi ha risposto. Mai nei log. Null: nessuna.';

create index waiting_items_asked_msg_idx
  on public.waiting_items (asked_in_message_id) where asked_in_message_id is not null;
create index waiting_items_answered_msg_idx
  on public.waiting_items (answered_in_message_id) where answered_in_message_id is not null;

-- La comunicazione deve essere della richiesta del task; le date vuote
-- prendono la sua.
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
    select m.request_id, m.sent_at into msg
      from public.request_messages m where m.id = new.asked_in_message_id;
    if msg.request_id is distinct from task_request then
      raise exception 'asked_in_message_id: a message of the request of the task'
        using errcode = 'check_violation';
    end if;
    new.asked_at := coalesce(new.asked_at, msg.sent_at);
  end if;

  if new.answered_in_message_id is not null then
    select m.request_id, m.sent_at into msg
      from public.request_messages m where m.id = new.answered_in_message_id;
    if msg.request_id is distinct from task_request then
      raise exception 'answered_in_message_id: a message of the request of the task'
        using errcode = 'check_violation';
    end if;
    new.received_at := coalesce(new.received_at, msg.sent_at);
  end if;

  return new;
end;
$$;

comment on function public.tg_waiting_item_messages() is
  'Controlla che le comunicazioni di una domanda siano della richiesta del task e riempie asked_at e received_at vuoti con la loro data.';

create trigger waiting_items_messages
  before insert or update of asked_in_message_id, answered_in_message_id, task_id
  on public.waiting_items
  for each row execute function public.tg_waiting_item_messages();
