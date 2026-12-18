import { NO_SOURCE } from '../data/request-source';
import type { TasksTree, TreeTask } from '../data/tasks-tree.service';
import { buildTree, treeKey, visibleRows } from './tasks-tree.model';

const task = (t: Partial<TreeTask>): TreeTask => ({
  id: 'x',
  title: 'Task',
  status: 'todo',
  projectId: 'p1',
  projectScope: 'work',
  featureId: null,
  effectiveDueDate: null,
  isBlocked: false,
  isWaiting: false,
  hasQuestionToAsk: false,
  source: NO_SOURCE,
  requestNumber: null,
  hasOpenQuestions: false,
  changedByProjectAt: null,
  requestId: null,
  requestPosition: null,
  projectFocus: false,
  requested: false,
  kind: null,
  ...t,
});

const DATA: TasksTree = {
  projects: [
    { id: 'p1', name: 'Reply · Fleet', shortName: 'Fleet', scope: 'work', color: '#2f5f93' },
    { id: 'p2', name: 'Casa', shortName: 'Casa', scope: 'personal', color: null },
    { id: 'p3', name: 'Vuoto', shortName: 'Vuoto', scope: 'personal', color: null },
  ],
  sections: [
    { id: 's1', projectId: 'p1', name: 'Export', color: '#a5c9ed' },
    { id: 's2', projectId: 'p1', name: 'Permessi', color: null },
    { id: 's3', projectId: 'p1', name: 'Senza task', color: null },
  ],
  requests: [
    {
      id: 'r1',
      projectId: 'p1',
      title: 'Export dei viaggi',
      channel: 'teams',
      person: 'Alfredo',
      date: '2026-11-20',
      number: 1,
      lastPosition: 2,
    },
  ],
  tasks: [],
};

const TASKS = [
  task({ id: 'a', featureId: 's2', requestId: 'r1', requestPosition: 2 }),
  task({ id: 'b', featureId: 's1', requestId: 'r1', requestPosition: 1 }),
  task({ id: 'c' }),
  task({ id: 'd', projectId: 'p2', featureId: 'gone' }),
];

describe('tasks tree model (issue #72)', () => {
  it('puts each task under its project and section, the tasks without one last', () => {
    const tree = buildTree(DATA, TASKS, 'sezioni');

    expect(tree.map((n) => [n.project.id, n.count])).toEqual([
      ['p1', 3],
      ['p2', 1],
    ]);
    expect(tree[0].groups.map((g) => [g.key, g.name, g.tasks.map((t) => t.id)])).toEqual([
      ['p1/s1', 'Export', ['b']],
      ['p1/s2', 'Permessi', ['a']],
      ['p1/-', 'Senza sezione', ['c']],
    ]);
    // A section that is not in the list counts as none.
    expect(tree[1].groups.map((g) => g.name)).toEqual(['Senza sezione']);
  });

  it('divides by request, in the order of the numbers, with who asked', () => {
    const tree = buildTree(DATA, TASKS, 'richieste');

    expect(tree[0].groups.map((g) => [g.name, g.detail, g.tasks.map((t) => t.id)])).toEqual([
      ['Export dei viaggi', 'Alfredo via Teams · 20 nov', ['b', 'a']],
      ['Senza richiesta', null, ['c']],
    ]);
  });

  it('moves through the tree with the keys of the tree pattern', () => {
    const tree = buildTree(DATA, TASKS, 'sezioni');
    const open = new Set(['p1']);
    const rows = visibleRows(tree, open);
    expect(rows.map((r) => r.key)).toEqual(['p1', 'p1/s1', 'p1/s2', 'p1/-', 'p2']);

    expect(treeKey('ArrowDown', rows, open, 'p1')).toEqual({ kind: 'focus', key: 'p1/s1' });
    expect(treeKey('ArrowUp', rows, open, 'p1')).toBeNull();
    expect(treeKey('ArrowRight', rows, open, 'p1')).toEqual({ kind: 'focus', key: 'p1/s1' });
    expect(treeKey('ArrowRight', rows, open, 'p2')).toEqual({ kind: 'expand', key: 'p2' });
    expect(treeKey('ArrowLeft', rows, open, 'p1/s2')).toEqual({ kind: 'focus', key: 'p1' });
    expect(treeKey('ArrowLeft', rows, open, 'p1')).toEqual({ kind: 'collapse', key: 'p1' });
    expect(treeKey('End', rows, open, 'p1')).toEqual({ kind: 'focus', key: 'p2' });
    expect(treeKey('Enter', rows, open, 'p1/-')).toEqual({ kind: 'select', key: 'p1/-' });
  });
});
