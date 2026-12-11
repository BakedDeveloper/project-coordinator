import type { RequestMessage, WaitingItem } from '../data/conversation.service';
import type { SourceChannel } from '../data/request-source';
import type { RequestTask } from '../data/requests.service';
import { isAccount, isBehind, latest } from '../shared/freshness';

/** A question or material still open, with the task it belongs to. */
export interface OpenItem {
  item: WaitingItem;
  /** The number of the task in the request: the 3 of «3/10». */
  position: number | null;
  taskTitle: string;
  /** Whole days since it was asked; null when not asked yet. */
  daysWaiting: number | null;
  /**
   * The last time someone looked at it (issue #140): its own last change or the last review of
   * the request, whichever is newer; null when unknown.
   */
  lookedAt?: string | null;
  /** Asked, and looked at before the last change an account made to the tasks. */
  behind?: boolean;
}

/** What is still open with one person (issue #124, tab «Aperto»). */
export interface PersonOpen {
  personId: string;
  personName: string;
  /** Not asked yet. */
  toAsk: OpenItem[];
  /** Asked, no answer yet. */
  waiting: OpenItem[];
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * Calendar days between the day of `iso` and today, as one counts them: asked on the 30th,
 * on the 3rd it is «3 days». Never negative.
 */
export function daysSince(iso: string, now: Date): number {
  const then = new Date(iso);
  const a = Date.UTC(then.getFullYear(), then.getMonth(), then.getDate());
  const b = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((b - a) / DAY));
}

const byPosition = (a: OpenItem, b: OpenItem) =>
  (a.position ?? Infinity) - (b.position ?? Infinity);

/**
 * The questions and materials not received yet, by the person they are for, names in
 * alphabetical order and items in the order of their task. Tasks already done, cancelled or
 * in the trash are left out: what they waited for no longer matters.
 */
export function openByPerson(
  items: readonly WaitingItem[],
  tasks: readonly RequestTask[],
  now: Date,
  reviewedAt: string | null = null,
): PersonOpen[] {
  const reference = lastAccountChange(tasks);
  const openTasks = new Map(tasks.filter((t) => t.group !== 'done').map((t) => [t.id, t]));
  const people = new Map<string, PersonOpen>();
  for (const item of items) {
    const task = openTasks.get(item.taskId);
    if (!task || item.receivedAt !== null) {
      continue;
    }
    let person = people.get(item.personId);
    if (!person) {
      person = { personId: item.personId, personName: item.personName, toAsk: [], waiting: [] };
      people.set(item.personId, person);
    }
    const open: OpenItem = {
      item,
      position: task.position,
      taskTitle: task.title,
      daysWaiting: item.askedAt === null ? null : daysSince(item.askedAt, now),
      lookedAt: lookedAt(item, reviewedAt),
      behind: item.askedAt !== null && isBehind(lookedAt(item, reviewedAt), reference),
    };
    (item.askedAt === null ? person.toAsk : person.waiting).push(open);
  }
  const list = [...people.values()];
  for (const p of list) {
    p.toAsk.sort(byPosition);
    p.waiting.sort(byPosition);
  }
  return list.sort((a, b) => a.personName.localeCompare(b.personName, 'it'));
}

/** How many things are open in all: the number on the «Aperto» tab. */
export function openCount(people: readonly PersonOpen[]): number {
  return people.reduce((n, p) => n + p.toAsk.length + p.waiting.length, 0);
}

/**
 * «Copia come messaggio»: the questions chosen, as text ready to paste in Teams or a mail. It
 * is a message to people, not interface: it stays in Italian, the language the requests are
 * written in, whatever the language of the app.
 */
export function draftMessage(
  personName: string,
  chosen: readonly OpenItem[],
  requestDate: string | null,
): string {
  const name = personName.trim().split(/\s+/)[0] ?? '';
  const greeting = name ? `Ciao ${name},` : 'Ciao,';
  const about = requestDate ? ` sulla richiesta del ${dayMonth(requestDate)}` : '';
  const intro =
    chosen.length === 1 ? `${greeting} una cosa${about}:` : `${greeting} alcune cose${about}:`;
  const lines = chosen.map((o, i) => {
    const text = o.item.description.trim();
    const what = o.item.kind === 'material' ? `Mi serve: ${text}` : text;
    const point = o.position === null ? '' : ` (punto ${o.position})`;
    return `${i + 1}. ${what}${point}`;
  });
  return [intro, ...lines, 'Grazie!'].join('\n');
}

function dayMonth(iso: string): string {
  const [, month, day] = iso.split('-');
  return `${day}/${month}`;
}

/** A question shown in the message that asked it, with its state now. */
export interface AskedQuestion {
  itemId: string;
  position: number | null;
  description: string;
  answered: boolean;
}

/** An answer shown under the message that gave it. */
export interface GivenAnswer {
  itemId: string;
  position: number | null;
  answer: string | null;
}

/** One entry of the conversation (tab «Conversazione»). */
export interface ConversationEntry {
  /** The message id, or `source` for the text of the request. */
  id: string;
  kind: RequestMessage['kind'];
  fromMe: boolean;
  /** Who wrote or spoke; null when Simone, or several voices. */
  author: string | null;
  recipients: string[];
  channel: SourceChannel | null;
  subject: string | null;
  /** ISO timestamp. */
  sentAt: string;
  body: string;
  /** First entry of its day: the day label goes above it. */
  newDay: boolean;
  asked: AskedQuestion[];
  answers: GivenAnswer[];
}

/** The request itself, shown as the first communication when its text was saved. */
export interface RequestSourceEntry {
  text: string | null;
  person: string | null;
  channel: SourceChannel | null;
  /** ISO date (`YYYY-MM-DD`). */
  date: string | null;
}

/**
 * The conversation in order: the text of the request first (at noon of its day, when it has
 * one), then every communication by time. Each shows the questions it asked and the answers it
 * gave, with the number of their task.
 */
export function conversation(
  source: RequestSourceEntry,
  messages: readonly RequestMessage[],
  items: readonly WaitingItem[],
  tasks: readonly RequestTask[],
): ConversationEntry[] {
  const positions = new Map(tasks.map((t) => [t.id, t.position]));
  const position = (item: WaitingItem) => positions.get(item.taskId) ?? null;
  const byPos = <T extends { position: number | null }>(a: T, b: T) =>
    (a.position ?? Infinity) - (b.position ?? Infinity);

  const entries: Omit<ConversationEntry, 'newDay'>[] = [];
  if (source.text) {
    entries.push({
      id: 'source',
      kind: 'message',
      fromMe: false,
      author: source.person,
      recipients: [],
      channel: source.channel,
      subject: null,
      sentAt: source.date ? `${source.date}T12:00:00` : (messages[0]?.sentAt ?? ''),
      body: source.text,
      asked: [],
      answers: [],
    });
  }
  const sorted = [...messages].sort((a, b) => a.sentAt.localeCompare(b.sentAt));
  for (const m of sorted) {
    entries.push({
      id: m.id,
      kind: m.kind,
      fromMe: m.fromMe,
      author: m.author,
      recipients: m.recipients,
      channel: m.channel,
      subject: m.subject,
      sentAt: m.sentAt,
      body: m.body,
      asked: items
        .filter((i) => i.askedInMessageId === m.id)
        .map((i) => ({
          itemId: i.id,
          position: position(i),
          description: i.description,
          answered: i.receivedAt !== null,
        }))
        .sort(byPos),
      answers: items
        .filter((i) => i.answeredInMessageId === m.id)
        .map((i) => ({ itemId: i.id, position: position(i), answer: i.answer }))
        .sort(byPos),
    });
  }
  let lastDay = '';
  return entries.map((e) => {
    const day = localDay(e.sentAt);
    const newDay = day !== lastDay;
    lastDay = day;
    return { ...e, newDay };
  });
}

/** The local calendar day of a timestamp, `YYYY-MM-DD`. */
export function localDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** When someone last looked at a waiting item: its own change, or the review of the request. */
function lookedAt(item: WaitingItem, reviewedAt: string | null): string | null {
  return latest(item.updatedAt, reviewedAt);
}

/** The newest change an account made to the tasks of the request; null when none is known. */
export function lastAccountChange(tasks: readonly RequestTask[]): string | null {
  return latest(...tasks.filter((t) => isAccount(t.lastChangedBy)).map((t) => t.updatedAt));
}

/** How fresh a request is (issue #140): its last change, and what stayed behind the tasks. */
export interface RequestFreshness {
  /** The newest change of its tasks, by anyone; null when unknown. */
  lastChange: { at: string; source: string; position: number | null } | null;
  /** The newest look at the open waiting items left behind; null when none is behind. */
  waitingSince: string | null;
  /** The last communication, when it is behind and something is still awaited; else null. */
  conversationSince: string | null;
  /** The account change they are behind of. */
  tasksChanged: string | null;
}

export function requestFreshness(
  people: readonly PersonOpen[],
  tasks: readonly RequestTask[],
  messages: readonly RequestMessage[],
  requestDate: string | null,
): RequestFreshness {
  let lastChange: RequestFreshness['lastChange'] = null;
  for (const t of tasks) {
    if (
      t.updatedAt &&
      (lastChange === null || latest(t.updatedAt, lastChange.at) !== lastChange.at)
    ) {
      lastChange = { at: t.updatedAt, source: t.lastChangedBy ?? '', position: t.position };
    }
  }
  const reference = lastAccountChange(tasks);
  const awaited = people.flatMap((p) => p.waiting);
  const behind = awaited.filter((o) => o.behind === true);
  const lastMessage = latest(requestDate, ...messages.map((m) => m.sentAt));
  return {
    lastChange,
    waitingSince: latest(...behind.map((o) => o.lookedAt)),
    conversationSince: awaited.length > 0 && isBehind(lastMessage, reference) ? lastMessage : null,
    tasksChanged: reference,
  };
}
