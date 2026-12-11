import { formatShortDate } from '../all-projects/all-projects.model';
import type { TaskChange, TaskDetail, TaskStatus } from '../data/task-detail.service';
import { labels, locale, plural, t } from '../i18n/i18n';

export const STATUS_LABELS: Readonly<Record<TaskStatus, string>> = labels({
  todo: 'Da fare',
  in_progress: 'In corso',
  on_hold: 'Sospeso',
  done: 'Fatto',
  cancelled: 'Annullato',
});

const IMPACT_LABELS: Readonly<Record<string, string>> = labels({
  high: 'alta',
  medium: 'media',
  low: 'bassa',
});

/** Days from `today` to `iso` (both `YYYY-MM-DD`): negative when past. */
export function daysUntil(iso: string, today: string): number {
  const [y1, m1, d1] = iso.split('-').map(Number);
  const [y2, m2, d2] = today.split('-').map(Number);
  return Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / 86_400_000);
}

/** "scade oggi", "scade domani", "scade tra 3 giorni", "scaduto da 2 giorni". */
export function dueIn(iso: string, today: string): string {
  const days = daysUntil(iso, today);
  if (days === 0) {
    return t('scade oggi');
  }
  if (days === 1) {
    return t('scade domani');
  }
  if (days > 1) {
    return t('scade tra {n} giorni', { n: days });
  }
  return days === -1 ? t('scaduto da 1 giorno') : t('scaduto da {n} giorni', { n: -days });
}

/**
 * Why the task has its place (issue #106): the level the database gave it (CLAUDE.md, rule 5),
 * said in words. The rank and the level come from `v_priorities`; the app only names them.
 */
export function priorityReason(detail: TaskDetail, today: string): string | null {
  if (detail.priorityRank === null) {
    return null;
  }
  if (detail.manualRank !== null) {
    return t('ordinato a mano');
  }
  switch (detail.priorityLevel) {
    case 1:
      if (detail.blocksOthers) {
        return t('sblocca altri task');
      }
      return detail.effectiveDueDate ? dueIn(detail.effectiveDueDate, today) : null;
    case 2:
      return t('ha una domanda da fare');
    case 3:
      return t('importanza {level}', { level: IMPACT_LABELS[detail.impact] ?? detail.impact });
    default:
      return null;
  }
}

/** Who made a change, as Simone reads it. */
export function changedBy(source: string): string {
  switch (source) {
    case 'work':
      return t('Claude lavoro');
    case 'personal':
      return t('Claude personale');
    case 'github':
      return 'GitHub';
    default:
      return t('Tu');
  }
}

/** Who made a change, after «da» (issue #140): «da Claude lavoro», «da te». */
export function byWhom(source: string): string {
  return ['work', 'personal', 'github'].includes(source) ? changedBy(source) : t('te');
}

const COLUMN_PHRASES: Readonly<Record<string, string>> = labels({
  title: 'ha cambiato il titolo',
  next_action: 'ha aggiornato la prossima azione',
  description: 'ha aggiornato la descrizione',
  impact: "ha cambiato l'importanza",
  manual_rank: "ha cambiato l'ordine a mano",
  feature_id: 'ha cambiato la sezione',
  request_id: 'ha collegato la richiesta',
  request_position: 'ha numerato il task nella richiesta',
  source_quote: 'ha scritto la frase della fonte',
  checkpoint_id: 'ha cambiato il checkpoint',
  estimated_hours: 'ha cambiato la stima',
});

/**
 * The status move of a change, when there is one between two known statuses (issue #116): the
 * history shows it with the status labels instead of words.
 */
export function statusMove(change: TaskChange): { from: TaskStatus; to: TaskStatus } | null {
  const c =
    change.operation === 'UPDATE' ? change.changes.find((x) => x.column === 'status') : null;
  return c && isTaskStatus(c.before) && isTaskStatus(c.after)
    ? { from: c.before, to: c.after }
    : null;
}

function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === 'string' && value in STATUS_LABELS;
}

/**
 * One change in words: "spostato da In corso a Da fare", "ha cambiato la scadenza: 4 dic".
 * `withoutMove`: the status move is shown apart (statusMove), the words say the rest only;
 * empty when nothing else changed.
 */
export function changeText(change: TaskChange, withoutMove = false): string {
  if (change.operation === 'INSERT') {
    return t('ha creato il task');
  }
  if (change.operation === 'DELETE') {
    return t('ha eliminato il task');
  }
  const parts: string[] = [];
  const columns = new Set(change.changes.map((c) => c.column));
  for (const c of change.changes) {
    if (c.column === 'status') {
      if (withoutMove) {
        continue;
      }
      const from = STATUS_LABELS[c.before as TaskStatus] ?? String(c.before);
      const to = STATUS_LABELS[c.after as TaskStatus] ?? String(c.after);
      parts.push(t("l'ha spostato da {from} a {to}", { from, to }));
    } else if (c.column === 'trashed_at') {
      parts.push(c.after === null ? t("l'ha tolto dal cestino") : t("l'ha messo nel cestino"));
    } else if (c.column === 'due_date') {
      parts.push(
        typeof c.after === 'string'
          ? t('ha cambiato la scadenza: {date}', { date: formatShortDate(c.after) })
          : t('ha tolto la scadenza'),
      );
    } else if (COLUMN_PHRASES[c.column]) {
      parts.push(COLUMN_PHRASES[c.column]);
    }
  }
  if (
    ['source_channel', 'source_person', 'source_date', 'source_note'].some((k) => columns.has(k))
  ) {
    parts.push(t('ha cambiato la fonte'));
  }
  if (['close_request', 'close_solution', 'close_open_questions'].some((k) => columns.has(k))) {
    parts.push(t('ha scritto le note di chiusura'));
  }
  if (parts.length === 0) {
    return withoutMove ? '' : t('ha modificato il task');
  }
  return parts.join(', ');
}

/** "oggi 9:14", "ieri 18:02", "28 nov" — the moment of a change, short. */
export function whenText(iso: string, now: Date): string {
  const at = new Date(iso);
  const time = at.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  const day = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (day(at) === day(now)) {
    return t('oggi {time}', { time });
  }
  if (day(at) === day(yesterday)) {
    return t('ieri {time}', { time });
  }
  return at.toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
}

/** "1,5 di 4 stimate", "1,5 ore", "nessuna" — the hours of the task. */
export function hoursText(hours: number, estimated: number | null): string {
  const n = (v: number) => v.toLocaleString(locale(), { maximumFractionDigits: 2 });
  if (estimated !== null) {
    return t('{hours} di {estimated} stimate', { hours: n(hours), estimated: n(estimated) });
  }
  return hours === 0 ? t('nessuna') : plural(hours, '1 ora', '{n} ore', { n: n(hours) });
}
