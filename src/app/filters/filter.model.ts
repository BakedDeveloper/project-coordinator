import { toIsoDate } from '../all-projects/all-projects.model';
import type { BoardTask } from '../data/board.service';
import type { ProjectScope } from '../data/priorities.service';
import type { SourceChannel } from '../data/request-source';
import { hasSource } from '../data/request-source';
import type { DueFilter, TaskFilters, TaskSignal } from '../data/task-filters';
import { CHANNEL_LABELS } from '../shared/source-labels';
import { labels, locale, t } from '../i18n/i18n';

/** What a filter looks at: the same fields on Board, Tasks and Calendar. */
export type FilterableTask = Pick<
  BoardTask,
  | 'projectId'
  | 'projectScope'
  | 'status'
  | 'effectiveDueDate'
  | 'source'
  | 'isBlocked'
  | 'isWaiting'
  | 'hasQuestionToAsk'
  | 'hasOpenQuestions'
  | 'changedByProjectAt'
  | 'requested'
>;

export const SCOPE_LABELS: Readonly<Record<ProjectScope, string>> = labels({
  work: 'Lavoro',
  personal: 'Personale',
});

export const DUE_LABELS: Readonly<Record<DueFilter, string>> = labels({
  today: 'Oggi',
  week: 'Questa settimana',
  overdue: 'Scaduti',
});

export const SIGNAL_LABELS: Readonly<Record<TaskSignal, string>> = labels({
  open_questions: 'Con domande aperte',
  waiting: 'Aspetta qualcuno',
  blocked: 'Bloccato',
  question_to_ask: 'Domanda da fare',
  changed_by_projects: 'Cambiati dai progetti nelle ultime 24 ore',
});

/** "Changed by the projects" looks back this far. */
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether a task passes the filters (issue #69). Different filters add up (all must pass);
 * inside one filter any value is enough: Reply or Casa, Alfredo or Marta, blocked or waiting.
 */
export function matchesFilters(task: FilterableTask, filters: TaskFilters, now: Date): boolean {
  if (filters.projects && !filters.projects.includes(task.projectId)) {
    return false;
  }
  if (filters.scope && task.projectScope !== filters.scope) {
    return false;
  }
  if (filters.due && !matchesDue(task, filters.due, now)) {
    return false;
  }
  if (filters.people) {
    const person = samePerson(task.source.person);
    if (person === '' || !filters.people.some((p) => samePerson(p) === person)) {
      return false;
    }
  }
  if (
    filters.channels &&
    (task.source.channel === null || !filters.channels.includes(task.source.channel))
  ) {
    return false;
  }
  if (filters.noSource && hasSource(task.source)) {
    return false;
  }
  if (filters.signals && !filters.signals.some((s) => hasSignal(task, s, now))) {
    return false;
  }
  if (filters.origin && task.requested !== (filters.origin === 'requested')) {
    return false;
  }
  return true;
}

function matchesDue(task: FilterableTask, due: DueFilter, now: Date): boolean {
  const date = task.effectiveDueDate;
  if (date === null) {
    return false;
  }
  const today = toIsoDate(now);
  switch (due) {
    case 'today':
      return date === today;
    case 'week':
      return date >= today && date <= endOfWeek(now);
    case 'overdue':
      return date < today && task.status !== 'done' && task.status !== 'cancelled';
  }
}

/** Sunday of the week of `now`, as an ISO date: the week runs Monday to Sunday. */
export function endOfWeek(now: Date): string {
  const daysToSunday = (7 - now.getDay()) % 7;
  return toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToSunday));
}

function hasSignal(task: FilterableTask, signal: TaskSignal, now: Date): boolean {
  switch (signal) {
    case 'open_questions':
      return task.hasOpenQuestions;
    case 'waiting':
      return task.isWaiting;
    case 'blocked':
      return task.isBlocked;
    case 'question_to_ask':
      return task.hasQuestionToAsk;
    case 'changed_by_projects':
      return (
        task.changedByProjectAt !== null &&
        now.getTime() - Date.parse(task.changedByProjectAt) <= DAY_MS
      );
  }
}

/** A person as the filter compares it: no spaces around, any case. */
export function samePerson(person: string | null): string {
  return person?.trim().toLocaleLowerCase('it') ?? '';
}

/** The filters a project board uses: the project and its scope are already chosen. */
export function withoutProjectFilters(filters: TaskFilters): TaskFilters {
  return withField(withField(filters, 'projects', undefined), 'scope', undefined);
}

/** What a removable chip takes away: a whole filter, or one signal. */
export type ChipKey =
  'projects' | 'scope' | 'due' | 'people' | 'channels' | 'noSource' | `signal:${TaskSignal}`;

export interface FilterChip {
  key: ChipKey;
  label: string;
}

/**
 * The active filters as chips, in panel order: "Progetti: Reply · Casa", "Chi: Alfredo",
 * one chip per signal. A project not in `projectNames` shows as "progetto non disponibile".
 */
export function filterChips(
  filters: TaskFilters,
  projectNames: ReadonlyMap<string, string>,
  showProjects = true,
): FilterChip[] {
  const chips: FilterChip[] = [];
  if (showProjects && filters.projects) {
    const names = filters.projects.map(
      (id) => projectNames.get(id) ?? t('progetto non disponibile'),
    );
    chips.push({ key: 'projects', label: t('Progetti: {names}', { names: names.join(' · ') }) });
  }
  if (showProjects && filters.scope) {
    chips.push({
      key: 'scope',
      label: t('Ambito: {scope}', { scope: SCOPE_LABELS[filters.scope] }),
    });
  }
  if (filters.due) {
    chips.push({
      key: 'due',
      label: t('Scadenza: {due}', { due: DUE_LABELS[filters.due].toLocaleLowerCase(locale()) }),
    });
  }
  if (filters.people) {
    chips.push({
      key: 'people',
      label: t('Chi: {people}', { people: filters.people.join(' · ') }),
    });
  }
  if (filters.channels) {
    const names = filters.channels.map((c: SourceChannel) => CHANNEL_LABELS[c]);
    chips.push({ key: 'channels', label: t('Canale: {names}', { names: names.join(' · ') }) });
  }
  if (filters.noSource) {
    chips.push({ key: 'noSource', label: t('Senza fonte') });
  }
  for (const signal of filters.signals ?? []) {
    chips.push({ key: `signal:${signal}`, label: SIGNAL_LABELS[signal] });
  }
  return chips;
}

/** The filters without the one a chip stands for. */
export function withoutChip(filters: TaskFilters, key: ChipKey): TaskFilters {
  const next: TaskFilters = { ...filters };
  if (key.startsWith('signal:')) {
    const signal = key.slice('signal:'.length);
    const signals = (filters.signals ?? []).filter((s) => s !== signal);
    if (signals.length > 0) {
      next.signals = signals;
    } else {
      delete next.signals;
    }
    return next;
  }
  delete next[key as Exclude<ChipKey, `signal:${string}`>];
  return next;
}

/** A list with the value added, or taken away when it was there; undefined when empty. */
export function toggled<T>(list: readonly T[] | undefined, value: T): T[] | undefined {
  const current = list ?? [];
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  return next.length > 0 ? next : undefined;
}

/** The filters with one field set, or removed when the value is undefined. */
export function withField<K extends keyof TaskFilters>(
  filters: TaskFilters,
  key: K,
  value: TaskFilters[K] | undefined,
): TaskFilters {
  const next: TaskFilters = { ...filters };
  if (value === undefined) {
    delete next[key];
  } else {
    next[key] = value;
  }
  return next;
}

/** The people written on the tasks, once each (first spelling wins), by name. */
export function sourcePeople(tasks: readonly Pick<FilterableTask, 'source'>[]): string[] {
  const byKey = new Map<string, string>();
  for (const task of tasks) {
    const key = samePerson(task.source.person);
    if (key !== '' && !byKey.has(key)) {
      byKey.set(key, task.source.person!.trim());
    }
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, 'it'));
}
