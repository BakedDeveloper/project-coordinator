// Fake data for `pnpm screenshots` (issue #113): invented projects, requests and tasks shaped
// like the real views, so every page can be drawn without an account and without real data.
// Dates are relative to today, so "scade 4 dic" and "in ritardo" always make sense.

const now = new Date();
const nowIso = now.toISOString();
const day = (n) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 12).toISOString().slice(0, 10);

/** A stable uuid from a short name: the app accepts only uuids in its addresses. */
export const id = (name) =>
  `00000000-0000-4000-8000-${[...name]
    .map((c) => c.charCodeAt(0).toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 12)
    .padStart(12, '0')}`;

export const PROJECTS = [
  ['p1', 'Reply – Cliente Alfa', 'Alfa', 'work', '#1c7a80', 'active', 1],
  ['p2', 'Reply – Beta migrazione tenant', 'Beta', 'work', '#b42328', 'active', 2],
  ['p3', 'Reply – Gamma Fleet', 'Fleet', 'work', '#2f5f93', 'active', 3],
  ['p4', 'Reply – Gamma DOC', 'DOC', 'work', '#5b3f9e', 'active', 4],
  ['p5', 'Ricette', 'Ricette', 'personal', '#b3266b', 'active', 5],
  ['p6', 'Certificazione', 'Certificazione', 'personal', '#2a6f1f', 'active', 6],
  ['p7', 'Project Coordinator', 'Coordinatore', 'personal', '#7a2f8f', 'active', 7],
  ['p8', 'Competenze IA', 'Competenze IA', 'personal', '#a35200', 'active', 8],
  ['p9', 'Acquisto notebook', 'Notebook', 'personal', '#555e6a', 'paused', null],
  ['p10', 'Sito personale', 'Sito', 'personal', '#c2410c', 'paused', null],
  ['p11', 'Casa', 'Casa', 'personal', '#6b5a2a', 'paused', null],
].map(([key, name, short_name, scope, color, status, priority_position]) => ({
  id: id(key),
  name,
  short_name,
  scope,
  color,
  status,
  priority_position,
  logo: null,
  icon: null,
  client: null,
  focus_on: key === 'p1' ? day(0) : null,
  // The texts of the Panoramica (issue #142); written for Alfa only.
  about_call: key === 'p1' ? 'Un’app per gli acquisti: togliamo i passaggi a mano dalle firme.' : null,
  about_simple:
    key === 'p1'
      ? 'L’azienda usa un’app per gestire gli acquisti. In alcuni momenti qualcuno deve firmare un documento.\nPrima lo si scaricava, firmava e ricaricava a mano: stiamo portando tutti a firmare da una cartellina online.'
      : null,
  about_tech: null,
  call_line:
    key === 'p1'
      ? '«Le firme ora arrivano da sole a chi deve firmare. È tutto pronto in prova; manca solo chi dà gli accessi.»'
      : null,
  about_written_at: key === 'p1' ? nowIso : null,
  weekly_hours: null,
  start_date: null,
  description: null,
  created_at: nowIso,
  updated_at: nowIso,
}));

const project = (key) => PROJECTS.find((p) => p.id === id(key));

export const FEATURES = [
  { id: id('f1'), project_id: id('p1'), name: 'App e segnalazioni', color: '#a5c9ed', position: 1 },
];

export const REQUESTS = [
  [
    'r13',
    13,
    'Lista attività di Marco (punti 1–12) e scambio di domande e risposte',
    'teams',
    -2,
    10,
  ],
  [
    'r7',
    7,
    'Chiamata con Marco su ricerca, fornitori doppi e manuale utente da aggiornare',
    'call',
    -9,
    1,
  ],
  [
    'r5',
    5,
    'Messaggi di Marco sulla firma non acquisita e sulle cartelle del libro firma',
    'teams',
    -9,
    3,
  ],
].map(([key, number, title, channel, offset, last]) => ({
  id: id(key),
  request_id: id(key),
  project_id: id('p1'),
  number,
  title,
  channel,
  person: 'Marco',
  request_date: day(offset),
  last_position: last,
  note: 'Marco aspetta i punti 1–4 per la demo di venerdì.',
  source_text:
    '1. Correggere i refusi nelle etichette.\n2. Il pulsante «Finalizza» si vede appena.\n3. Far firmare l’offerta.',
  total: 10,
  done: 2,
  ready: 3,
  needs_answer: 4,
  blocked: 1,
  on_hold: 0,
  done_with_questions: 1,
  done_percent: 20,
  estimated_hours: 0,
  estimated_hours_done: 0,
}));

let position = 0;
function task(o) {
  position += 1;
  const p = project(o.project || 'p1');
  const request = o.request ? REQUESTS.find((r) => r.id === id(o.request)) : null;
  const done = o.status === 'done';
  return {
    id: id(o.key),
    title: o.title,
    status: o.status || 'todo',
    project_id: p.id,
    project_name: p.name,
    project_scope: p.scope,
    project_status: p.status,
    project_priority_position: p.priority_position,
    project_focus_today: p.focus_on === day(0),
    feature_id: o.feature ? id(o.feature) : null,
    next_action: o.next || null,
    description: o.description || null,
    impact: 'medium',
    due_date: o.due ?? null,
    effective_due_date: o.due ?? null,
    checkpoint_id: null,
    checkpoint_name: null,
    checkpoint_due_date: null,
    blocks_others: false,
    is_blocked: false,
    is_waiting: false,
    has_question_to_ask: !!o.ask,
    waiting_on: null,
    origin: 'manual',
    manual_rank: null,
    source_channel: request ? null : (o.channel ?? null),
    source_person: request ? null : (o.person ?? null),
    source_date: null,
    source_note: null,
    source_quote: request ? 'ti direi di sì a tutti i punti' : null,
    close_request: null,
    close_solution: done ? 'Fatto e verificato.' : null,
    close_open_questions: o.questions || null,
    last_changed_by: 'work',
    updated_at: nowIso,
    created_at: nowIso,
    completed_at: done ? `${day(o.doneDay ?? 0)}T10:00:00Z` : null,
    request_id: request ? request.id : null,
    request_position: o.pos ?? null,
    request_number: request ? request.number : null,
    estimated_hours: null,
    position,
    // Asked for by someone (a request or a person), unless added by us (issue #142).
    requested: !o.ours && !!(request || o.person),
    kind: o.kind ?? null,
    trashed_at: null,
    github_issue_number: null,
    last_activity: nowIso,
    priority_level: 3,
  };
}

export const TASKS = [
  task({
    key: 'a1',
    title:
      'App: correggere i refusi nelle etichette e il pulsante quasi invisibile in «Da correggere»',
    status: 'in_progress',
    request: 'r13',
    pos: 9,
    feature: 'f1',
    next: 'Decidere come portare in Test e Prod le correzioni dell’app (a mano o export da Dev)',
    description: [
      'COSA: correggere i refusi nelle etichette e rendere visibile il pulsante «Finalizza» in «Da correggere».',
      'FONTE: mail di Marco del 09/12, con due schermate.',
      'DOVE SIAMO: refusi corretti in Dev, il pulsante è ancora grigio chiaro.',
      'COSA MANCA / DA CHIARIRE:',
      '- il colore giusto del pulsante;',
      '- se portare le correzioni in Test a mano o con l’export',
      'DETTAGLI: le etichette stanno nella tabella delle traduzioni; il pulsante usa lo stile secondario.',
      '09/12: ricevuta la mail di Marco, letti i punti.',
      '10/12 11:40: corretti tre refusi in Dev; il quarto è nel modulo di stampa.',
      '10/12 16:05: provato il colore primario sul pulsante: si legge, da far vedere a Marco.',
    ].join('\n'),
  }),
  task({
    key: 'a2',
    title: 'Far firmare l’offerta su SharePoint a chi prende in carico (AD o DG)',
    status: 'in_progress',
    request: 'r13',
    pos: 3,
    due: day(2),
    questions: '- Chi firma?',
  }),
  task({
    key: 'a3',
    title: 'Libro firma: portare in Test e Prod la firma della relazione tecnica',
    status: 'in_progress',
    request: 'r13',
    pos: 1,
    due: day(2),
  }),
  task({ key: 'a4', title: 'Libro firma: aggiungere anche il contratto', request: 'r13', pos: 2 }),
  task({
    key: 'a5',
    title: 'Controllare in Prod che finalizzando una richiesta si crei il suo Excel',
    status: 'done',
    request: 'r13',
    pos: 8,
    questions: '- Va bene anche in Test?',
  }),
  task({
    key: 'a6',
    title: 'Rendere di nuovo automatico l’Excel su SharePoint',
    status: 'done',
    request: 'r13',
    pos: 7,
    doneDay: -1,
    questions: '- Uno\n- Due',
  }),
  task({
    key: 'a7',
    title: 'Ricerca: togliere i fornitori doppi',
    request: 'r7',
    pos: 1,
    due: day(-3),
  }),
  task({
    key: 'a8',
    title: 'Firma non acquisita: capire perché',
    request: 'r5',
    pos: 2,
    ask: true,
  }),
  task({
    key: 'b1',
    title: 'Migrare gli utenti del tenant',
    project: 'p2',
    channel: 'email',
    person: 'Giulia Rossi del Procurement',
  }),
  // Our own work on Alfa (issue #142): not asked by anyone, one even inside R13.
  task({
    key: 'a9',
    title: 'Aggiornare le librerie con falle note',
    ours: true,
    kind: 'security',
  }),
  task({
    key: 'a10',
    title: 'Portare in produzione le firme',
    ours: true,
    kind: 'release',
    request: 'r13',
    pos: 11,
  }),
  task({
    key: 'a11',
    title: 'Copia notturna dei documenti firmati',
    status: 'done',
    ours: true,
    kind: 'infra',
    doneDay: -3,
  }),
  task({ key: 'b2', title: 'Aggiornare Angular alla 22', project: 'p7', kind: 'release' }),
  task({ key: 'b3', title: 'Testi newsletter', status: 'in_progress', project: 'p5', due: day(1) }),
  task({ key: 'b4', title: 'Export viaggi', status: 'on_hold', project: 'p3' }),
];

let rank = 0;
/** The suggestions of the Oggi page (issue #31): levels 1 and 2 of `v_priorities`. */
const SUGGESTED = { a1: 1, a3: 1, a9: 2, b3: 1, b2: 2 };
for (const t of TASKS) {
  if (t.status === 'todo' || t.status === 'in_progress') {
    rank += 1;
    t.priority_rank = rank;
    t.priority_level = SUGGESTED[Object.keys(SUGGESTED).find((k) => id(k) === t.id)] ?? 3;
  }
}

/** Today's plan (issue #31): two suggested, one more of request 13 and a done one. */
const DAY_PLAN = ['a3', 'a4', 'b3', 'a1', 'a5'].map((key, position) => ({
  task_id: id(key),
  position,
  created_at: nowIso,
}));

/** Open checkpoints: one tomorrow, one in five days, one far. */
const CHECKPOINTS = [
  ['c1', 'Prova in Test con il cliente', 1, 'p1'],
  ['c2', 'Fine migrazione', 5, 'p2'],
  ['c3', 'Prima versione online', 18, 'p5'],
].map(([key, name, n, projectKey]) => ({
  id: id(key),
  name,
  due_date: day(n),
  project_id: id(projectKey),
  completed_at: null,
}));
// Three open tasks to close before the checkpoint of tomorrow.
for (const key of ['a1', 'a3', 'a4']) {
  TASKS.find((t) => t.id === id(key)).checkpoint_id = id('c1');
}

/** The updates of the projects by the accounts (issue #115): recent for Alfa, older for Beta. */
const hoursAgo = (h) => new Date(now.getTime() - h * 3_600_000).toISOString();
export const UPDATES = [
  ['p1', 'work', 9, hoursAgo(2.4), hoursAgo(2), 22, 2, 1, 6, 1, 1],
  ['p1', 'work', 8, hoursAgo(9), hoursAgo(8.6), 41, 0, 3, 12, 0, 2],
  ['p1', 'work', 7, hoursAgo(30), hoursAgo(30), 6, 0, 0, 6, 0, 0],
  ['p2', 'work', 2, hoursAgo(98), hoursAgo(97), 9, 1, 0, 4, 0, 0],
  ['p7', 'personal', 4, hoursAgo(5), hoursAgo(5), 5, 1, 0, 2, 0, 0],
].map(([key, source, n, started, ended, changes, created, status, updated, requests, waits]) => ({
  project_id: id(key),
  source,
  update_number: n,
  started_at: started,
  ended_at: ended,
  changes,
  tasks_created: created,
  status_changes: status,
  tasks_updated: updated,
  requests_created: requests,
  waits_and_blocks: waits,
}));

/** The log rows of the newest update of Alfa. */
export const ACTIVITY = [
  ['requests', 'INSERT', 'r13', null, null, { title: REQUESTS[0].title }],
  [
    'tasks',
    'INSERT',
    'a4',
    'a4',
    null,
    { title: 'Libro firma: aggiungere anche il contratto', status: 'todo' },
  ],
  [
    'tasks',
    'UPDATE',
    'a1',
    'a1',
    { status: 'todo', due_date: null },
    { status: 'in_progress', due_date: day(2) },
  ],
  ['tasks', 'UPDATE', 'a5', 'a5', { status: 'in_progress' }, { status: 'done' }],
  ['tasks', 'UPDATE', 'a7', 'a7', { next_action: 'a' }, { next_action: 'b' }],
  [
    'waiting_items',
    'INSERT',
    'w1',
    'a8',
    null,
    { description: 'Chiedere a Marco il formato dell’export' },
  ],
  ['features', 'INSERT', 'f1', null, null, { name: 'App e segnalazioni' }],
].map(([table, operation, record, task, oldRow, newRow], i) => ({
  id: i + 1,
  changed_at: hoursAgo(2.3 - i * 0.03),
  source: 'work',
  project_id: id('p1'),
  table_name: table,
  operation,
  record_id: id(record),
  task_id: task ? id(task) : null,
  old_row: oldRow,
  new_row: newRow,
}));

/** The history of the tasks (issue #140): A1 created 5 days ago, its description written yesterday. */
const TASK_HISTORY = [
  ...ACTIVITY,
  {
    id: 101,
    changed_at: hoursAgo(26),
    source: 'work',
    table_name: 'tasks',
    operation: 'UPDATE',
    record_id: id('a1'),
    old_row: { description: 'a' },
    new_row: { description: 'b' },
  },
  {
    id: 102,
    changed_at: hoursAgo(120),
    source: 'work',
    table_name: 'tasks',
    operation: 'INSERT',
    record_id: id('a1'),
    old_row: null,
    new_row: { title: 'A1' },
  },
].sort((a, b) => b.changed_at.localeCompare(a.changed_at));

/** A local time `n` days from today, ISO. */
const at = (n, h, m) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, h, m).toISOString();

/** The conversation of request 13 (issue #124): several people, a mail, a call, notes. */
export const MESSAGES = [
  {
    id: id('m1'),
    kind: 'message',
    from_me: true,
    author: null,
    recipients: ['Marco', 'Laura'],
    channel: 'email',
    subject: 'Domande sulla lista',
    sent_at: at(-2, 17, 40),
    body: 'Ciao Marco, ho qualche domanda sulla lista:',
  },
  {
    id: id('m2'),
    kind: 'message',
    from_me: false,
    author: 'Laura',
    recipients: ['Simone', 'Marco'],
    channel: 'email',
    subject: 'Re: Domande sulla lista',
    sent_at: at(-1, 9, 5),
    body: 'Rispondo io per la parte acquisti: l’offerta va in firma solo sopra soglia, le altre restano come sono.',
  },
  {
    id: id('m3'),
    kind: 'transcript',
    from_me: false,
    author: null,
    recipients: ['Marco', 'Laura', 'Simone'],
    channel: 'call',
    subject: 'Allineamento libro firma',
    sent_at: at(0, 10, 0),
    body:
      'Marco: il sito è pronto, vi ho dato i permessi.\n' +
      'Simone: perfetto. E il workshop sui testi scritti dall’AI?\n' +
      'Laura: ne parlo col cliente e vi dico formato e data.',
  },
  {
    id: id('m4'),
    kind: 'notes',
    from_me: true,
    author: null,
    recipients: ['Marco'],
    channel: 'in_person',
    subject: 'Dopo il caffè con Marco',
    sent_at: at(0, 15, 30),
    body: 'Il workshop si fa a gennaio, la data la conferma Laura entro venerdì.',
  },
];

const person = (key, name) => ({ person_id: id(key), person: { name } });

/** Questions and materials of the tasks of request 13. */
export const WAITING = [
  {
    id: id('w1'),
    task_id: id('a4'),
    ...person('marco', 'Marco'),
    description: 'L’offerta va in firma al RUP o resta com’è?',
    kind: 'question',
    asked_at: at(-2, 17, 40),
    received_at: at(-1, 9, 5),
    asked_in_message_id: id('m1'),
    answered_in_message_id: id('m2'),
    answer: 'Solo sopra soglia, le altre restano come sono.',
  },
  {
    id: id('w2'),
    task_id: id('a1'),
    ...person('marco', 'Marco'),
    description: 'Va bene correggere subito i refusi nelle etichette?',
    kind: 'question',
    asked_at: at(-2, 17, 40),
    received_at: null,
    asked_in_message_id: id('m1'),
    answered_in_message_id: null,
    answer: null,
  },
  {
    id: id('w3'),
    task_id: id('a3'),
    ...person('marco', 'Marco'),
    description: 'il sito del libro firma con i permessi alla nostra utenza',
    kind: 'material',
    asked_at: at(-2, 17, 40),
    received_at: at(0, 10, 0),
    asked_in_message_id: id('m1'),
    answered_in_message_id: id('m3'),
    answer: null,
  },
  {
    id: id('w4'),
    task_id: id('a2'),
    ...person('marco', 'Marco'),
    description: 'Serve l’impegno di spesa anche per gli acquisti piccoli?',
    kind: 'question',
    asked_at: null,
    received_at: null,
    asked_in_message_id: null,
    answered_in_message_id: null,
    answer: null,
  },
  {
    id: id('w5'),
    task_id: id('a3'),
    ...person('laura', 'Laura'),
    description: 'formato e data del workshop sui testi scritti dall’AI',
    kind: 'question',
    asked_at: at(0, 10, 0),
    received_at: null,
    asked_in_message_id: id('m3'),
    answered_in_message_id: null,
    answer: null,
  },
  {
    id: id('w6'),
    task_id: id('a2'),
    ...person('laura', 'Laura'),
    description: 'un file firmato di esempio, per vedere nome ed estensione',
    kind: 'material',
    asked_at: null,
    received_at: null,
    asked_in_message_id: null,
    answered_in_message_id: null,
    answer: null,
  },
];

export function preferences(theme, language = 'en') {
  return {
    theme,
    language,
    board_columns: null,
    column_grouping: {
      todo: ['project', 'source'],
      in_progress: ['project', 'source'],
      done: ['project', 'source'],
    },
    grouping_all: null,
    done_today_only: false,
    task_filters: null,
  };
}

/** a1 waits for a2, and blocks a4 and Marco. */
export const BLOCKS = [
  { blocking_task_id: id('a2'), blocked_task_id: id('a1'), blocked_person_id: null },
  { blocking_task_id: id('a1'), blocked_task_id: id('a4'), blocked_person_id: null },
  { blocking_task_id: id('a1'), blocked_task_id: null, blocked_person_id: id('marco') },
];

export const PEOPLE = [{ id: id('marco'), name: 'Marco' }];

/** Requested and ours by project, as `v_work_split` counts them (issue #142). */
function workSplit() {
  const groups = new Map();
  for (const t of TASKS) {
    const kind = t.requested ? null : (t.kind ?? 'other');
    const key = `${t.project_id}|${t.requested}|${kind}`;
    const row = groups.get(key) ?? {
      project_id: t.project_id,
      requested: t.requested,
      kind,
      total: 0,
      done: 0,
      ready: 0,
      needs_answer: 0,
      blocked: 0,
      on_hold: 0,
    };
    row.total += 1;
    if (t.status === 'done') row.done += 1;
    else if (t.status === 'on_hold') row.on_hold += 1;
    else row.ready += 1;
    groups.set(key, row);
  }
  return [...groups.values()];
}

/** «Fatto negli ultimi 14 giorni» of Alfa: R13 with a text written before its tasks changed. */
function overviewDone() {
  return [
    {
      project_id: id('p1'),
      request_id: id('r13'),
      request_number: 13,
      kind: null,
      title: REQUESTS[0].title,
      done_call: 'L’Excel su SharePoint torna automatico.',
      done_simple:
        'Finalizzando una richiesta si crea di nuovo da solo il suo Excel su SharePoint, e lo abbiamo controllato in produzione.',
      done_tech: null,
      written_at: `${day(-2)}T09:00:00Z`,
      text_behind: true,
      done_recently: 2,
      last_done_at: `${day(-1)}T10:00:00Z`,
    },
    {
      project_id: id('p1'),
      request_id: null,
      request_number: null,
      kind: 'infra',
      title: 'Copia notturna',
      done_call: null,
      done_simple: null,
      done_tech: 'Job notturno che copia i firmati in una seconda libreria, con log degli errori.',
      written_at: `${day(-3)}T18:00:00Z`,
      text_behind: false,
      done_recently: 1,
      last_done_at: `${day(-3)}T10:00:00Z`,
    },
  ];
}

/** The rows of a table or view, as PostgREST would return them before filtering. */
export function rows(name, theme, language = 'en') {
  switch (name) {
    case 'projects':
      return PROJECTS;
    case 'v_priorities':
      return TASKS.filter((t) => t.status === 'todo' || t.status === 'in_progress');
    case 'v_tasks':
      return TASKS;
    case 'v_day_plan_today':
      return DAY_PLAN;
    case 'checkpoints':
      return CHECKPOINTS;
    case 'tasks':
      // With the request embedded, as `requests(number)` reads it.
      return TASKS.map((t) => ({
        ...t,
        requests: t.request_number === null ? null : { number: t.request_number },
      }));
    case 'blocks':
      return BLOCKS;
    case 'people':
      return PEOPLE;
    case 'requests':
    case 'v_request_progress':
      return REQUESTS;
    case 'features':
      return FEATURES;
    case 'v_task_groups':
      return TASKS.map((t) => ({
        id: t.id,
        request_id: t.request_id,
        project_id: t.project_id,
        feature_id: t.feature_id,
        progress_group: t.status === 'done' ? 'done' : 'ready',
        has_open_questions: !!t.close_open_questions,
        requested: t.requested,
        kind: t.kind,
      }));
    case 'v_work_split':
      return workSplit();
    case 'v_overview_done':
      return overviewDone();
    case 'v_project_updates':
      return UPDATES;
    case 'v_project_activity':
      return ACTIVITY;
    case 'user_preferences':
      return [preferences(theme, language)];
    case 'request_messages':
      return MESSAGES.map((m) => ({ ...m, request_id: id('r13') }));
    case 'waiting_items':
      // Last touched when asked (issue #140): the open ones asked days ago are to recheck.
      return WAITING.map((w) => ({ ...w, updated_at: w.received_at ?? w.asked_at ?? at(-3, 9, 0) }));
    case 'activity_log':
      return TASK_HISTORY;
    default:
      return [];
  }
}
