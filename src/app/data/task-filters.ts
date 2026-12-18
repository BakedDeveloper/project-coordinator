import type { Json } from './database.types';
import type { ProjectScope } from './priorities.service';
import { isSourceChannel, type SourceChannel } from './request-source';

/** A due-date filter: due today, due by Sunday of this week, or overdue. */
export type DueFilter = 'today' | 'week' | 'overdue';

export const DUE_FILTERS: readonly DueFilter[] = ['today', 'week', 'overdue'];

/**
 * A signal on a task (issue #69): open questions in the close notes, waiting for someone,
 * blocked, a question still to ask, changed by the Claude accounts in the last 24 hours.
 */
export type TaskSignal =
  'open_questions' | 'waiting' | 'blocked' | 'question_to_ask' | 'changed_by_projects';

export const TASK_SIGNALS: readonly TaskSignal[] = [
  'open_questions',
  'waiting',
  'blocked',
  'question_to_ask',
  'changed_by_projects',
];

/**
 * The task filters of Board, Tasks and Calendar (issue #69), as `user_preferences.task_filters`
 * stores them. A missing field is a filter that is off; lists are never empty.
 */
export interface TaskFilters {
  /** One or more project ids. */
  projects?: string[];
  scope?: ProjectScope;
  due?: DueFilter;
  /** People of the request source, as written on the tasks. */
  people?: string[];
  channels?: SourceChannel[];
  /** Only the tasks without a source. */
  noSource?: true;
  /** The tasks with at least one of these signals. */
  signals?: TaskSignal[];
  /**
   * Only the tasks someone asked for, or only ours (issue #142). Kept on this device:
   * `user_preferences.task_filters` accepts only the keys above, and the column is not saved.
   */
  origin?: OriginFilter;
}

/** Requested by someone, or added by us (issue #142). */
export type OriginFilter = 'requested' | 'ours';

export const NO_FILTERS: TaskFilters = {};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Keeps what the database check accepts (`is_valid_task_filters`): known keys and values,
 * lists without blanks or repeats, empty lists dropped. Reads the stored form (snake_case).
 */
export function toTaskFilters(value: unknown): TaskFilters {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }
  const saved = value as Record<string, unknown>;
  const filters: TaskFilters = {};
  const projects = strings(saved['projects']).filter((id) => UUID.test(id));
  if (projects.length > 0) {
    filters.projects = projects;
  }
  if (saved['scope'] === 'work' || saved['scope'] === 'personal') {
    filters.scope = saved['scope'];
  }
  if (DUE_FILTERS.includes(saved['due'] as DueFilter)) {
    filters.due = saved['due'] as DueFilter;
  }
  const people = strings(saved['people'])
    .map((p) => p.trim())
    .filter((p) => p.length >= 1 && p.length <= 120);
  if (people.length > 0) {
    filters.people = [...new Set(people)];
  }
  const channels = strings(saved['channels']).filter(isSourceChannel);
  if (channels.length > 0) {
    filters.channels = channels;
  }
  if (saved['no_source'] === true || saved['noSource'] === true) {
    filters.noSource = true;
  }
  const signals = strings(saved['signals']).filter((s): s is TaskSignal =>
    TASK_SIGNALS.includes(s as TaskSignal),
  );
  if (signals.length > 0) {
    filters.signals = signals;
  }
  return filters;
}

/** The value to store: snake_case keys, null when no filter is on. */
export function taskFiltersColumn(filters: TaskFilters): Json | null {
  const clean = toTaskFilters(filters);
  const stored: Record<string, Json> = {};
  if (clean.projects) stored['projects'] = clean.projects;
  if (clean.scope) stored['scope'] = clean.scope;
  if (clean.due) stored['due'] = clean.due;
  if (clean.people) stored['people'] = clean.people;
  if (clean.channels) stored['channels'] = clean.channels;
  if (clean.noSource) stored['no_source'] = true;
  if (clean.signals) stored['signals'] = clean.signals;
  return Object.keys(stored).length > 0 ? stored : null;
}

/** Distinct strings of a list; anything else is dropped. */
function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((v): v is string => typeof v === 'string'))]
    : [];
}
