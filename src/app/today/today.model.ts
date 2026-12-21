import { dueLabel } from '../all-projects/all-projects.model';
import type { ScopeFilter } from '../all-projects/all-projects.model';
import type {
  Suggestion,
  TodayCheckpoint,
  TodayData,
  TodayRequest,
  TodayTask,
} from '../data/day-plan.service';
import { t } from '../i18n/i18n';

/** One task line: the task, its suggestion if any, and whether it is in today's plan. */
export interface TodayRow {
  task: TodayTask;
  suggestion: Suggestion | null;
  planned: boolean;
}

/** The rings of a request header (canvas board Oggi, layout «A compatta»). */
export interface TodayCounts {
  /** Tasks of the request still open, of all of them: «8/10 da fare». */
  open: number;
  total: number;
  /** In the plan: suggested + additional, of the tasks one could pick: «2/8 da fare oggi 1+1». */
  suggestedToday: number;
  additionalToday: number;
  pickable: number;
  /** In the plan and done, of those in the plan: «0/2 fatti oggi». */
  doneToday: number;
  planned: number;
}

/** A request (or «Senza richiesta») with the tasks shown under it. */
export interface TodayGroup {
  /** The request id, or `loose` for the tasks without a request. */
  key: string;
  request: TodayRequest | null;
  /** The request's project; for the loose group, each row carries its own. */
  project: { id: string; name: string; color: string | null } | null;
  rows: TodayRow[];
  /** Every task of the request, for «Tutti i N task della richiesta»; empty when loose. */
  all: TodayRow[];
  counts: TodayCounts;
}

export const LOOSE = 'loose';

export interface SuggestionFilter {
  scope: ScopeFilter;
  /** Only this project, or null for every project of the scope. */
  projectId: string | null;
}

/**
 * The column «Suggeriti»: levels 1 and 2 of `v_priorities`, grouped by request. Requests come in
 * the order of their best suggestion, their tasks in the request's own order; the tasks without a
 * request come last, in priority order. Tasks already in the plan stay, marked «✓ Nel piano».
 */
export function suggestionGroups(data: TodayData, filter: SuggestionFilter): TodayGroup[] {
  const planned = new Set(data.plan);
  const suggestions = new Map(data.suggestions.map((s) => [s.taskId, s]));
  const keys: string[] = [];
  const members = new Map<string, TodayRow[]>();
  for (const suggestion of data.suggestions) {
    const task = data.tasks.get(suggestion.taskId);
    if (!task || !matches(task, filter)) {
      continue;
    }
    const key = task.requestId && data.requests.has(task.requestId) ? task.requestId : LOOSE;
    if (!members.has(key)) {
      keys.push(key);
      members.set(key, []);
    }
    members.get(key)!.push({ task, suggestion, planned: planned.has(task.id) });
  }
  const ordered = [...keys.filter((k) => k !== LOOSE), ...keys.filter((k) => k === LOOSE)];
  return ordered.map((key) =>
    group(data, key, inRequestOrder(members.get(key)!, key), suggestions, planned),
  );
}

/**
 * The column «Piano di oggi»: every planned task, also outside the filters. A request takes the
 * place of its first task in the plan, and shows its tasks in the request's own order.
 */
export function planGroups(data: TodayData): TodayGroup[] {
  const planned = new Set(data.plan);
  const suggestions = new Map(data.suggestions.map((s) => [s.taskId, s]));
  const keys: string[] = [];
  const members = new Map<string, TodayRow[]>();
  for (const id of data.plan) {
    const task = data.tasks.get(id);
    if (!task) {
      continue;
    }
    const key = task.requestId && data.requests.has(task.requestId) ? task.requestId : LOOSE;
    if (!members.has(key)) {
      keys.push(key);
      members.set(key, []);
    }
    members.get(key)!.push({ task, suggestion: suggestions.get(id) ?? null, planned: true });
  }
  return keys.map((key) =>
    group(data, key, inRequestOrder(members.get(key)!, key), suggestions, planned),
  );
}

/** The plan's task ids after moving the group at `from` to `to`: the order saved for the day. */
export function movePlanGroup(groups: readonly TodayGroup[], from: number, to: number): string[] {
  const next = [...groups];
  const [moved] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, moved);
  return next.flatMap((g) => g.rows.map((r) => r.task.id));
}

/** The tasks a button «Aggiungi» would add: the ones not yet planned, done ones left out. */
export function notPlanned(rows: readonly TodayRow[]): string[] {
  return rows.filter((r) => !r.planned && r.task.status !== 'done').map((r) => r.task.id);
}

/** Totals of the plan: «3 da fare oggi = 2 suggeriti + 1 aggiuntivo · 1 fatto». */
export function planTotals(data: TodayData): {
  total: number;
  suggested: number;
  additional: number;
  done: number;
} {
  const suggested = new Set(data.suggestions.map((s) => s.taskId));
  const tasks = data.plan.flatMap((id) => data.tasks.get(id) ?? []);
  const fromSuggestions = tasks.filter((task) => suggested.has(task.id)).length;
  return {
    total: tasks.length,
    suggested: fromSuggestions,
    additional: tasks.length - fromSuggestions,
    done: tasks.filter((task) => task.status === 'done').length,
  };
}

/** Why the database suggests the task, in words: «focus di oggi · scade 24 nov». */
export function reasonText(suggestion: Suggestion, todayIso: string): string {
  const { reason } = suggestion;
  const parts: string[] = [];
  if (reason.focus) {
    parts.push(t('focus di oggi'));
  }
  const due = dueLabel(reason.dueDate, todayIso);
  if (due) {
    parts.push(due.text);
  }
  if (reason.blocksOthers) {
    parts.push(t('sblocca altri task'));
  }
  if (reason.askWho) {
    parts.push(t('da chiedere a {who}', { who: reason.askWho }));
  }
  if (reason.isBlocked) {
    parts.push(t('bloccato'));
  }
  return parts.join(' · ');
}

export type CheckpointTone = 'near' | 'soon' | 'calm';

/** Days from today to the checkpoint (negative when past) and how urgent it looks. */
export function checkpointDays(
  checkpoint: TodayCheckpoint,
  todayIso: string,
): { days: number; tone: CheckpointTone } {
  const days = Math.round((Date.parse(checkpoint.dueDate) - Date.parse(todayIso)) / 86_400_000);
  return { days, tone: days <= 2 ? 'near' : days <= 7 ? 'soon' : 'calm' };
}

function matches(task: TodayTask, filter: SuggestionFilter): boolean {
  return (
    (filter.scope === 'all' || task.projectScope === filter.scope) &&
    (filter.projectId === null || task.projectId === filter.projectId)
  );
}

function inRequestOrder(rows: TodayRow[], key: string): TodayRow[] {
  return key === LOOSE
    ? rows
    : [...rows].sort(
        (a, b) =>
          (a.task.requestPosition ?? Number.MAX_SAFE_INTEGER) -
          (b.task.requestPosition ?? Number.MAX_SAFE_INTEGER),
      );
}

function group(
  data: TodayData,
  key: string,
  rows: TodayRow[],
  suggestions: ReadonlyMap<string, Suggestion>,
  planned: ReadonlySet<string>,
): TodayGroup {
  const request = key === LOOSE ? null : (data.requests.get(key) ?? null);
  const first = rows[0]?.task;
  const all = request
    ? request.taskIds.flatMap((id) => {
        const task = data.tasks.get(id);
        return task
          ? [{ task, suggestion: suggestions.get(id) ?? null, planned: planned.has(id) }]
          : [];
      })
    : [];
  return {
    key,
    request,
    project:
      request && first
        ? { id: first.projectId, name: first.projectName, color: first.projectColor }
        : null,
    rows,
    all,
    counts: counts(request ? all : rows),
  };
}

function counts(rows: readonly TodayRow[]): TodayCounts {
  // Suggested tasks always count; the others only while open, or when already picked.
  const pickable = rows.filter((r) => r.suggestion || r.task.status !== 'done' || r.planned);
  const inPlan = rows.filter((r) => r.planned);
  return {
    open: rows.filter((r) => r.task.status !== 'done').length,
    total: rows.length,
    suggestedToday: inPlan.filter((r) => r.suggestion).length,
    additionalToday: inPlan.filter((r) => !r.suggestion).length,
    pickable: pickable.length,
    doneToday: inPlan.filter((r) => r.task.status === 'done').length,
    planned: inPlan.length,
  };
}
