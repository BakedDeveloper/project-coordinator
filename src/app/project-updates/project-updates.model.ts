import type { TaskStatus } from '../data/task-detail.service';
import { changeText, statusMove } from '../task-detail/task-detail.model';
import { keys, plural, t as tr } from '../i18n/i18n';

/** One row of `v_project_activity` (issue #115), as the service reads it. */
export interface ActivityRow {
  id: number;
  changedAt: string;
  tableName: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  recordId: string;
  /** The task the row is about: the task itself, or the task of a waiting item or a block. */
  taskId: string | null;
  oldRow: Record<string, unknown> | null;
  newRow: Record<string, unknown> | null;
}

/** A new request of the update, with its reference. */
export interface NewRequest {
  id: string;
  title: string;
}

/** What one update did to one task: created it, or moved it and changed some fields. */
export interface TaskUpdate {
  taskId: string;
  /** The title the task had at the end of the update; null when only its waits changed. */
  title: string | null;
  created: boolean;
  move: { from: TaskStatus; to: TaskStatus } | null;
  /** The other changes in words: «ha cambiato la scadenza: 4 dic», «domanda fatta». */
  notes: string[];
}

export interface UpdateSummary {
  requests: NewRequest[];
  tasks: TaskUpdate[];
  /** Changes to the project, its sections, checkpoints and people, in words. */
  other: string[];
}

/** Bookkeeping columns: they change with every write and say nothing to Simone. */
const QUIET = new Set(['updated_at', 'last_changed_by', 'created_at', 'id']);

/**
 * The changes of one update in words (issue #115, canvas «Aggiornamenti dei progetti»): the
 * new requests, then one entry per task in the order of its first change, then the rest.
 * A task created in the update is just «new»: what was filled in at once is not listed.
 */
export function summarize(rows: readonly ActivityRow[]): UpdateSummary {
  const requests: NewRequest[] = [];
  const tasks = new Map<string, TaskUpdate & { firstStatus: unknown; lastStatus: unknown }>();
  const other: string[] = [];

  const entry = (taskId: string) => {
    let t = tasks.get(taskId);
    if (!t) {
      t = {
        taskId,
        title: null,
        created: false,
        move: null,
        notes: [],
        firstStatus: undefined,
        lastStatus: undefined,
      };
      tasks.set(taskId, t);
    }
    return t;
  };
  const note = (t: TaskUpdate, text: string) => {
    if (text && !t.notes.includes(text)) {
      t.notes.push(text);
    }
  };

  for (const row of [...rows].sort(
    (a, b) => a.changedAt.localeCompare(b.changedAt) || a.id - b.id,
  )) {
    const after = row.newRow ?? {};
    const before = row.oldRow ?? {};
    switch (row.tableName) {
      case 'requests':
        if (row.operation === 'INSERT') {
          requests.push({ id: row.recordId, title: String(after['title'] ?? '') });
        }
        break;
      case 'tasks': {
        const t = entry(row.recordId);
        if (typeof after['title'] === 'string') {
          t.title = after['title'];
        }
        if (row.operation === 'INSERT') {
          t.created = true;
          break;
        }
        if (row.operation === 'DELETE') {
          note(t, tr('ha eliminato il task'));
          break;
        }
        const changes = Object.keys(after)
          .filter((k) => !QUIET.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]))
          .map((k) => ({ column: k, before: before[k], after: after[k] }));
        const change = { at: row.changedAt, source: '', operation: 'UPDATE' as const, changes };
        if (statusMove(change)) {
          t.firstStatus ??= before['status'];
          t.lastStatus = after['status'];
        }
        const words = changes.length > 0 ? changeText(change, true) : '';
        for (const part of words.split(', ')) {
          note(t, part);
        }
        break;
      }
      case 'waiting_items':
        if (row.taskId) {
          const t = entry(row.taskId);
          if (row.operation === 'INSERT') {
            note(
              t,
              tr('attesa nuova: {text}', { text: String(after['description'] ?? '') }).trim(),
            );
          } else if (!before['asked_at'] && after['asked_at']) {
            note(t, tr('domanda fatta'));
          } else if (!before['received_at'] && after['received_at']) {
            note(t, tr('risposta arrivata'));
          } else {
            note(t, tr('attesa aggiornata'));
          }
        }
        break;
      case 'blocks':
        if (row.taskId) {
          note(
            entry(row.taskId),
            row.operation === 'DELETE' ? tr('sbloccato') : tr('bloccato da un altro task'),
          );
        }
        break;
      default:
        other.push(otherText(row));
    }
  }

  const list: TaskUpdate[] = [];
  for (const t of tasks.values()) {
    const move = statusMove({
      at: '',
      source: '',
      operation: 'UPDATE',
      changes: [{ column: 'status', before: t.firstStatus, after: t.lastStatus }],
    });
    list.push({
      taskId: t.taskId,
      title: t.title,
      created: t.created,
      move: t.created ? null : move,
      notes: t.created ? [] : t.notes,
    });
  }
  return { requests, tasks: list, other: [...new Set(other)] };
}

/** The phrases of the rest of the project, by table and operation. */
const OTHER: Readonly<
  Record<string, Readonly<Record<ActivityRow['operation'], readonly [string, string]>>>
> = {
  features: {
    INSERT: keys('ha aggiunto la sezione «{name}»', 'ha aggiunto una sezione'),
    UPDATE: keys('ha aggiornato la sezione «{name}»', 'ha aggiornato una sezione'),
    DELETE: keys('ha tolto la sezione «{name}»', 'ha tolto una sezione'),
  },
  checkpoints: {
    INSERT: keys('ha aggiunto il checkpoint «{name}»', 'ha aggiunto un checkpoint'),
    UPDATE: keys('ha aggiornato il checkpoint «{name}»', 'ha aggiornato un checkpoint'),
    DELETE: keys('ha tolto il checkpoint «{name}»', 'ha tolto un checkpoint'),
  },
};

function otherText(row: ActivityRow): string {
  const name = String((row.newRow ?? row.oldRow ?? {})['name'] ?? '');
  const phrases = OTHER[row.tableName]?.[row.operation];
  if (phrases) {
    return name ? tr(phrases[0], { name }) : tr(phrases[1]);
  }
  switch (row.tableName) {
    case 'project_people':
      return tr('ha aggiornato le persone del progetto');
    case 'projects':
      return tr('ha aggiornato il progetto');
    default:
      return tr('ha aggiornato altro');
  }
}

/** «2 ore fa», «ieri», «4 giorni fa»: how long ago, short, for the pill. */
export function agoText(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) {
    return tr('adesso');
  }
  if (minutes < 60) {
    return tr('{n} min fa', { n: minutes });
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return plural(hours, '1 ora fa', '{n} ore fa');
  }
  const days = Math.round(hours / 24);
  if (days === 1) {
    return tr('ieri');
  }
  return days < 30 ? tr('{n} giorni fa', { n: days }) : tr('più di un mese fa');
}

/** Updated in the last 24 hours: the pill is highlighted. */
export function isRecent(iso: string, now: Date): boolean {
  return now.getTime() - new Date(iso).getTime() < 24 * 3_600_000;
}
