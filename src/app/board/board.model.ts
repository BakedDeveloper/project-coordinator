import type { BoardTask } from '../data/board.service';
import {
  GROUP_LEVELS,
  type BoardColumnKey,
  type ColumnGrouping,
  type GroupLevel,
} from '../data/preferences.service';
import type { ProjectDetail } from '../data/project.service';
import type { SourceChannel } from '../data/request-source';
import type { ScopeFilter } from '../all-projects/all-projects.model';
import { CHANNEL_LABELS, specificSourceLabel } from '../shared/source-labels';
import { labels } from '../i18n/i18n';

export type ColumnKey = BoardColumnKey;

/** The board columns, always in this order (docs/viste.md, "Colonne"). */
export const BOARD_COLUMNS: readonly { key: ColumnKey; label: string }[] = [
  { key: 'todo', label: 'Da fare' },
  { key: 'in_progress', label: 'In corso' },
  { key: 'blocked', label: 'Bloccato' },
  { key: 'on_hold', label: 'Sospeso' },
  { key: 'done', label: 'Fatto' },
  { key: 'cancelled', label: 'Annullato' },
];

/** The columns shown until Simone chooses: all but Annullato. */
export const DEFAULT_VISIBLE_COLUMNS: readonly ColumnKey[] = BOARD_COLUMNS.map((c) => c.key).filter(
  (key) => key !== 'cancelled',
);

/** How the columns are grouped until Simone chooses: Fatto by project. */
export const DEFAULT_COLUMN_GROUPING: ColumnGrouping = { done: ['project'] };

/** The grouping levels as the interface names them. */
export const GROUP_LEVEL_LABELS: Readonly<Record<GroupLevel, string>> = labels({
  project: 'Progetto',
  channel: 'Canale',
  source: 'Fonte specifica',
});

/** Fatto shows the tasks completed today and in the 13 days before. */
export const DONE_DAYS = 14;

export interface BoardFilter {
  scope: ScopeFilter;
  /** One project, or null for all of them. */
  projectId: string | null;
}

export interface BoardColumn {
  key: ColumnKey;
  label: string;
  tasks: BoardTask[];
}

/**
 * A group inside a column (issue #67): the tasks sharing a project, a channel or a specific
 * source. With more levels, `children` holds the groups of the next level and `tasks` all the
 * tasks under this one; on the last level `children` is empty.
 */
export interface TaskGroup {
  /** Unique in the column: the keys of the groups above, then this one. */
  key: string;
  level: GroupLevel;
  /** 0 for the first level. */
  depth: number;
  label: string;
  /** Set on project groups. */
  project: { id: string; name: string; color: string | null } | null;
  /** Set on channel groups that have one. */
  channel: SourceChannel | null;
  /**
   * Set on specific-source groups of tasks with a request (issue #88): the group is the
   * request, shown with its title and its bar.
   */
  requestId: string | null;
  /** The group of the tasks without a project, channel or source: shown last. */
  empty: boolean;
  tasks: BoardTask[];
  children: TaskGroup[];
}

export interface ProjectOption {
  id: string;
  name: string;
}

/** The task was closed on the same local day as `now` ("Solo chiusi oggi", issue #68). */
export function closedToday(task: BoardTask, now: Date): boolean {
  if (task.completedAt === null) {
    return false;
  }
  const done = new Date(task.completedAt);
  return (
    done.getFullYear() === now.getFullYear() &&
    done.getMonth() === now.getMonth() &&
    done.getDate() === now.getDate()
  );
}

/** Start of the first day shown in Fatto, local time. */
export function doneSince(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (DONE_DAYS - 1));
}

/**
 * Done and cancelled tasks go to Fatto and Annullato. Any other blocked task goes to Bloccato,
 * also when it is on hold: it still waits for another task.
 */
export function columnOf(task: Pick<BoardTask, 'status' | 'isBlocked'>): ColumnKey {
  if (task.status === 'done' || task.status === 'cancelled') {
    return task.status;
  }
  return task.isBlocked ? 'blocked' : task.status;
}

/** The columns with a priority, where cards can be put in order by hand (issue #55). */
export const REORDERABLE_COLUMNS: readonly ColumnKey[] = ['todo', 'in_progress', 'blocked'];

/**
 * The columns with one column in the given order, while the database is being written. The
 * ids come from the column itself; a task missing from them keeps its place at the end.
 */
export function withOrder(
  columns: readonly BoardColumn[],
  key: ColumnKey,
  ids: readonly string[],
): BoardColumn[] {
  return columns.map((column) => {
    if (column.key !== key) {
      return column;
    }
    const place = new Map(ids.map((id, index) => [id, index]));
    const tasks = [...column.tasks].sort(
      (a, b) => (place.get(a.id) ?? ids.length) - (place.get(b.id) ?? ids.length),
    );
    return { ...column, tasks };
  });
}

/** The ids of a column after moving the task at index `from` to index `to`. */
export function moveInColumn(ids: readonly string[], from: number, to: number): string[] {
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, moved);
  return next;
}

/** The columns a card can be moved to: Bloccato never, it needs a reason (a block). */
export type TargetColumn = Exclude<ColumnKey, 'blocked'>;

/**
 * Where a task can be moved. GitHub tasks nowhere: GitHub decides their status. A blocked
 * task only to Fatto or Annullato: anywhere else it would stay blocked, so in Bloccato.
 */
export function moveTargets(
  task: Pick<BoardTask, 'fromGithub' | 'status' | 'isBlocked'>,
): TargetColumn[] {
  if (task.fromGithub) {
    return [];
  }
  const from = columnOf(task);
  if (from === 'blocked') {
    return ['done', 'cancelled'];
  }
  return TARGETS.filter((key) => key !== from);
}

const TARGETS: readonly TargetColumn[] = ['todo', 'in_progress', 'on_hold', 'done', 'cancelled'];

/**
 * The columns with one task moved, while the database is being written: the task goes at
 * the top of Fatto, Sospeso and Annullato (the most recent first) or at the bottom of an open
 * column. The next reload puts it back in `priority_rank` order.
 */
export function withMove(
  columns: readonly BoardColumn[],
  taskId: string,
  to: TargetColumn,
  now: Date,
): BoardColumn[] {
  const task = columns.flatMap((c) => c.tasks).find((t) => t.id === taskId);
  if (!task) {
    return [...columns];
  }
  const moved: BoardTask =
    to === 'done'
      ? { ...task, status: 'done', completedAt: now.toISOString() }
      : { ...task, status: to, completedAt: null };
  return columns.map((column) => {
    const tasks = column.tasks.filter((t) => t.id !== taskId);
    if (column.key === to) {
      if (to === 'todo' || to === 'in_progress') {
        tasks.push(moved);
      } else {
        tasks.unshift(moved);
      }
    }
    return { ...column, tasks };
  });
}

/**
 * Splits the tasks into the board columns. Open columns follow `priority_rank` from the
 * database; Fatto shows the tasks completed since `since`, the most recent first; Sospeso and
 * Annullato keep the order of the database (latest change first).
 */
export function buildColumns(
  tasks: readonly BoardTask[],
  filter: BoardFilter,
  since: Date,
): BoardColumn[] {
  const visible = tasks.filter(
    (t) =>
      (filter.scope === 'all' || t.projectScope === filter.scope) &&
      (filter.projectId === null || t.projectId === filter.projectId) &&
      (t.status !== 'done' || (t.completedAt !== null && new Date(t.completedAt) >= since)),
  );

  return BOARD_COLUMNS.map(({ key, label }) => {
    const columnTasks = visible.filter((t) => columnOf(t) === key);
    if (key === 'done') {
      columnTasks.sort(byCompletedAtDesc);
    } else if (key !== 'on_hold' && key !== 'cancelled') {
      columnTasks.sort(byPriorityRank);
    }
    return { key, label, tasks: columnTasks };
  });
}

/**
 * The tasks of a column grouped by the given levels, one inside the other (issue #67). By
 * specific source, the tasks with a request are grouped by the request (issue #88). A group
 * comes where its first task is, so the groups keep the order of the column (latest
 * completion in Fatto, best rank in the open columns), and so do the tasks inside a group.
 * The tasks without a channel or a source go to a last group of their own.
 */
export function groupTasks(
  tasks: readonly BoardTask[],
  levels: readonly GroupLevel[],
  depth = 0,
  parentKey = '',
): TaskGroup[] {
  const [level, ...rest] = levels;
  if (level === undefined) {
    return [];
  }
  const groups = new Map<string, TaskGroup>();
  for (const task of tasks) {
    const id = groupId(task, level);
    let group = groups.get(id.key);
    if (!group) {
      group = {
        key: `${parentKey}/${level}:${id.key}`,
        level,
        depth,
        label: id.label,
        project:
          level === 'project'
            ? { id: task.projectId, name: task.projectName, color: task.projectColor }
            : null,
        channel: level === 'channel' ? task.source.channel : null,
        requestId: id.requestId ?? null,
        empty: id.empty,
        tasks: [],
        children: [],
      };
      groups.set(id.key, group);
    }
    group.tasks.push(task);
  }
  const ordered = [...groups.values()].sort((a, b) => Number(a.empty) - Number(b.empty));
  for (const group of ordered) {
    group.children = groupTasks(group.tasks, rest, depth + 1, group.key);
  }
  return ordered;
}

/** What puts a task in a group of the level, and the group's name. */
function groupId(
  task: BoardTask,
  level: GroupLevel,
): { key: string; label: string; empty: boolean; requestId?: string } {
  if (level === 'project') {
    return { key: task.projectId, label: task.projectName, empty: false };
  }
  const { channel } = task.source;
  if (level === 'channel') {
    return channel === null
      ? { key: '', label: 'Senza canale', empty: true }
      : { key: channel, label: CHANNEL_LABELS[channel], empty: false };
  }
  // A task with a request goes with the other tasks of that request (issue #88).
  if (task.requestId !== null) {
    return {
      key: `request:${task.requestId}`,
      label: specificSourceLabel(task.source) ?? 'Richiesta',
      empty: false,
      requestId: task.requestId,
    };
  }
  const label = specificSourceLabel(task.source);
  if (label === null) {
    return { key: '', label: 'Senza fonte', empty: true };
  }
  // Same channel, day and person (ignoring case and spaces around): the same request.
  const person = task.source.person?.trim().toLocaleLowerCase('it') ?? '';
  return { key: `${channel ?? ''}|${task.source.date ?? ''}|${person}`, label, empty: false };
}

/** The levels a column can be grouped by: by project only where cards of several projects meet. */
export function availableLevels(showProject: boolean): GroupLevel[] {
  return GROUP_LEVELS.filter((level) => showProject || level !== 'project');
}

/** The projects that have tasks on the board within the scope, by name. */
export function projectOptions(tasks: readonly BoardTask[], scope: ScopeFilter): ProjectOption[] {
  const byId = new Map<string, string>();
  for (const t of tasks) {
    if (scope === 'all' || t.projectScope === scope) {
      byId.set(t.projectId, t.projectName);
    }
  }
  return [...byId]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'it'));
}

/**
 * The tasks of one project as board tasks. A paused or closed project has no priorities:
 * its open tasks come in order of creation (the board keeps that order for equal ranks).
 */
export function projectBoardTasks(detail: ProjectDetail): BoardTask[] {
  const { project } = detail;
  const open = [...detail.tasks]
    .sort(
      (a, b) =>
        (a.priorityRank ?? Number.MAX_SAFE_INTEGER) - (b.priorityRank ?? Number.MAX_SAFE_INTEGER) ||
        a.createdAt.localeCompare(b.createdAt),
    )
    .map((task) => ({ ...task, projectScope: project.scope, completedAt: null }));
  const done = detail.doneTasks.map((task) => ({
    ...task,
    projectScope: project.scope,
    priorityRank: null,
  }));
  const parked = detail.parkedTasks.map((task) => ({
    ...task,
    projectScope: project.scope,
    priorityRank: null,
    completedAt: null,
  }));
  return [...open, ...done, ...parked];
}

function byPriorityRank(a: BoardTask, b: BoardTask): number {
  return (a.priorityRank ?? Number.MAX_SAFE_INTEGER) - (b.priorityRank ?? Number.MAX_SAFE_INTEGER);
}

function byCompletedAtDesc(a: BoardTask, b: BoardTask): number {
  return Date.parse(b.completedAt ?? '') - Date.parse(a.completedAt ?? '');
}
