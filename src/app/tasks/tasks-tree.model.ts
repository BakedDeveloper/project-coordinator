import type {
  TasksTree,
  TreeProject,
  TreeRequest,
  TreeSection,
  TreeTask,
} from '../data/tasks-tree.service';
import { samePerson } from '../filters/filter.model';
import { sourceSummary } from '../shared/source-labels';
import { labels } from '../i18n/i18n';

/**
 * How a project is divided under its node: by section or by request (issue #72), or by the
 * person who asked (issue #134).
 */
export type TreeMode = 'sezioni' | 'richieste' | 'persone';

/** A branch under a project: one section, one request, or the tasks with neither. */
export interface TreeGroup {
  /** Unique in the tree: `<project id>/<section or request id>`, or `<project id>/-` for none. */
  key: string;
  /** Null for "Senza sezione" / "Senza richiesta". */
  id: string | null;
  name: string;
  /** The section colour; null for requests and for "none". */
  color: string | null;
  /** Who asked, how and when, for a request: "Alfredo via Teams · 20 nov". */
  detail: string | null;
  /** The number of the request in its project (issue #110); null for sections and «none». */
  number: number | null;
  /** The highest number among the tasks of the request: the 10 of «8/10». */
  lastPosition: number | null;
  tasks: TreeTask[];
}

export interface TreeNode {
  project: TreeProject;
  /** Every task of the project within the filters. */
  count: number;
  groups: TreeGroup[];
}

/** A row of the tree as it shows: for the keyboard (issue #72, `role="tree"`). */
export interface VisibleRow {
  key: string;
  level: 1 | 2;
  /** The project row of a group; null for a project. */
  parent: string | null;
}

export const NONE_LABELS: Readonly<Record<TreeMode, string>> = labels({
  sezioni: 'Senza sezione',
  richieste: 'Senza richiesta',
  persone: 'Senza persona',
});

/**
 * Builds the tree from the tasks that pass the filters: the projects in the order Simone gave
 * them, under each one its sections (in their position) or its requests (most recent first),
 * then the tasks with none. Projects and branches without tasks are left out. Within a request
 * the tasks follow their number (`request_position`); otherwise the plan order of the read.
 */
export function buildTree(data: TasksTree, tasks: readonly TreeTask[], mode: TreeMode): TreeNode[] {
  const byProject = new Map<string, TreeTask[]>();
  for (const task of tasks) {
    const list = byProject.get(task.projectId) ?? [];
    list.push(task);
    byProject.set(task.projectId, list);
  }
  return data.projects.flatMap((project) => {
    const own = byProject.get(project.id);
    if (!own) {
      return [];
    }
    const groups =
      mode === 'sezioni'
        ? sectionGroups(project.id, data.sections, own)
        : mode === 'persone'
          ? personGroups(project.id, own)
          : requestGroups(project.id, data.requests, own);
    return [{ project, count: own.length, groups }];
  });
}

function sectionGroups(
  projectId: string,
  sections: readonly TreeSection[],
  tasks: readonly TreeTask[],
): TreeGroup[] {
  const own = sections.filter((s) => s.projectId === projectId);
  const known = new Set(own.map((s) => s.id));
  const groups: TreeGroup[] = own.map((s) => ({
    key: `${projectId}/${s.id}`,
    id: s.id,
    name: s.name,
    color: s.color,
    detail: null,
    number: null,
    lastPosition: null,
    tasks: tasks.filter((t) => t.featureId === s.id),
  }));
  groups.push(
    none(
      projectId,
      'sezioni',
      tasks.filter((t) => !t.featureId || !known.has(t.featureId)),
    ),
  );
  return groups.filter((g) => g.tasks.length > 0);
}

function requestGroups(
  projectId: string,
  requests: readonly TreeRequest[],
  tasks: readonly TreeTask[],
): TreeGroup[] {
  const own = requests.filter((r) => r.projectId === projectId);
  const known = new Set(own.map((r) => r.id));
  const groups: TreeGroup[] = own.map((r) => ({
    key: `${projectId}/${r.id}`,
    id: r.id,
    name: r.title,
    color: null,
    detail: sourceSummary({ channel: r.channel, person: r.person, date: r.date, note: null }),
    number: r.number,
    lastPosition: r.lastPosition,
    tasks: byPosition(tasks.filter((t) => t.requestId === r.id)),
  }));
  groups.push(
    none(
      projectId,
      'richieste',
      tasks.filter((t) => !t.requestId || !known.has(t.requestId)),
    ),
  );
  return groups.filter((g) => g.tasks.length > 0);
}

/** One group per person of the source (first spelling wins), by name; then the tasks without. */
function personGroups(projectId: string, tasks: readonly TreeTask[]): TreeGroup[] {
  const byPerson = new Map<string, { name: string; tasks: TreeTask[] }>();
  const without: TreeTask[] = [];
  for (const task of tasks) {
    const key = samePerson(task.source.person);
    if (key === '') {
      without.push(task);
      continue;
    }
    const group = byPerson.get(key) ?? { name: task.source.person!.trim(), tasks: [] };
    group.tasks.push(task);
    byPerson.set(key, group);
  }
  const groups: TreeGroup[] = [...byPerson.entries()]
    .sort(([, a], [, b]) => a.name.localeCompare(b.name, 'it'))
    .map(([key, g]) => ({
      key: `${projectId}/p:${key}`,
      id: null,
      name: g.name,
      color: null,
      detail: null,
      number: null,
      lastPosition: null,
      tasks: g.tasks,
    }));
  groups.push(none(projectId, 'persone', without));
  return groups.filter((g) => g.tasks.length > 0);
}

function none(projectId: string, mode: TreeMode, tasks: TreeTask[]): TreeGroup {
  return {
    key: `${projectId}/-`,
    id: null,
    name: NONE_LABELS[mode],
    color: null,
    detail: null,
    number: null,
    lastPosition: null,
    tasks,
  };
}

/** By number within the request; tasks without one keep their order, after the others. */
function byPosition(tasks: TreeTask[]): TreeTask[] {
  return tasks
    .map((task, index) => ({ task, index }))
    .sort(
      (a, b) =>
        (a.task.requestPosition ?? Infinity) - (b.task.requestPosition ?? Infinity) ||
        a.index - b.index,
    )
    .map(({ task }) => task);
}

/** The rows that show: every project, and the groups of the open ones. */
export function visibleRows(
  nodes: readonly TreeNode[],
  expanded: ReadonlySet<string>,
): VisibleRow[] {
  return nodes.flatMap((node) => {
    const key = node.project.id;
    const row: VisibleRow = { key, level: 1, parent: null };
    return expanded.has(key)
      ? [row, ...node.groups.map((g): VisibleRow => ({ key: g.key, level: 2, parent: key }))]
      : [row];
  });
}

/** What a key on a tree row does (WAI-ARIA tree pattern). */
export type TreeMove =
  | { kind: 'focus'; key: string }
  | { kind: 'expand'; key: string }
  | { kind: 'collapse'; key: string }
  | { kind: 'select'; key: string }
  | null;

export function treeKey(
  key: string,
  rows: readonly VisibleRow[],
  expanded: ReadonlySet<string>,
  current: string,
): TreeMove {
  const index = rows.findIndex((r) => r.key === current);
  if (index < 0) {
    return null;
  }
  const row = rows[index];
  switch (key) {
    case 'ArrowDown':
      return index + 1 < rows.length ? { kind: 'focus', key: rows[index + 1].key } : null;
    case 'ArrowUp':
      return index > 0 ? { kind: 'focus', key: rows[index - 1].key } : null;
    case 'Home':
      return { kind: 'focus', key: rows[0].key };
    case 'End':
      return { kind: 'focus', key: rows[rows.length - 1].key };
    case 'ArrowRight':
      if (row.level === 2) {
        return null;
      }
      if (!expanded.has(row.key)) {
        return { kind: 'expand', key: row.key };
      }
      return rows[index + 1]?.parent === row.key
        ? { kind: 'focus', key: rows[index + 1].key }
        : null;
    case 'ArrowLeft':
      if (row.level === 2 && row.parent) {
        return { kind: 'focus', key: row.parent };
      }
      return expanded.has(row.key) ? { kind: 'collapse', key: row.key } : null;
    case 'Enter':
    case ' ':
      return { kind: 'select', key: row.key };
    default:
      return null;
  }
}

/** The project id of a key, project or group. */
export function projectOf(key: string): string {
  const slash = key.indexOf('/');
  return slash < 0 ? key : key.slice(0, slash);
}
