import { boardTask } from '../../testing/board-task.fixture';
import { doneProjectTask, projectTask } from '../../testing/project-task.fixture';
import { NO_SOURCE, type SourceChannel } from '../data/request-source';
import {
  DEFAULT_VISIBLE_COLUMNS,
  availableLevels,
  buildColumns,
  closedToday,
  columnOf,
  doneSince,
  groupTasks,
  type TaskGroup,
  moveInColumn,
  withOrder,
  moveTargets,
  projectBoardTasks,
  projectOptions,
  withMove,
  type BoardColumn,
  type BoardFilter,
  type ColumnKey,
} from './board.model';

const ALL: BoardFilter = { scope: 'all', projectId: null };
// 25 November 2026, 9:00 local time.
const NOW = new Date(2026, 10, 25, 9, 0);
const SINCE = doneSince(NOW);

const ids = (filter: BoardFilter, tasks = TASKS) =>
  Object.fromEntries(
    buildColumns(tasks, filter, SINCE).map((c) => [c.key, c.tasks.map((t) => t.id)]),
  ) as Record<ColumnKey, string[]>;

const columnIds = (columns: BoardColumn[]) =>
  Object.fromEntries(columns.map((c) => [c.key, c.tasks.map((t) => t.id)])) as Record<
    ColumnKey,
    string[]
  >;

const TASKS = [
  boardTask({ id: 'todo-2', status: 'todo', priorityRank: 2 }),
  boardTask({ id: 'todo-1', status: 'todo', priorityRank: 1 }),
  boardTask({ id: 'doing', status: 'in_progress', priorityRank: 3 }),
  boardTask({ id: 'blocked-doing', status: 'in_progress', isBlocked: true, priorityRank: 5 }),
  boardTask({ id: 'blocked-todo', status: 'todo', isBlocked: true, priorityRank: 4 }),
  boardTask({
    id: 'done-old',
    status: 'done',
    priorityRank: null,
    // Half an hour before the first day of Fatto.
    completedAt: new Date(2026, 10, 11, 23, 30).toISOString(),
  }),
  boardTask({
    id: 'done-recent',
    status: 'done',
    priorityRank: null,
    completedAt: '2026-11-24T16:00:00+00:00',
  }),
  boardTask({
    id: 'done-first-day',
    status: 'done',
    priorityRank: null,
    completedAt: new Date(2026, 10, 12, 0, 30).toISOString(),
  }),
];

describe('board model', () => {
  it('starts Fatto 13 days before today, at local midnight', () => {
    expect(doneSince(NOW)).toEqual(new Date(2026, 10, 12, 0, 0));
  });

  it('puts a blocked open task in Bloccato whatever its status', () => {
    expect(columnOf(boardTask({ status: 'in_progress', isBlocked: true }))).toBe('blocked');
    expect(columnOf(boardTask({ status: 'todo', isBlocked: true }))).toBe('blocked');
    expect(columnOf(boardTask({ status: 'in_progress' }))).toBe('in_progress');
    expect(columnOf(boardTask({ status: 'done', isBlocked: true }))).toBe('done');
  });

  it('puts on hold tasks in Sospeso, unless blocked, and cancelled ones in Annullato', () => {
    expect(columnOf(boardTask({ status: 'on_hold' }))).toBe('on_hold');
    expect(columnOf(boardTask({ status: 'on_hold', isBlocked: true }))).toBe('blocked');
    expect(columnOf(boardTask({ status: 'cancelled', isBlocked: true }))).toBe('cancelled');
    // Waiting for someone is a label, not a column.
    expect(columnOf(boardTask({ status: 'todo', isWaiting: true }))).toBe('todo');
  });

  it('groups the tasks of a column by project, keeping the column order', () => {
    const groups = groupTasks(
      [
        boardTask({ id: 'b1', projectId: 'pb', projectName: 'Beta' }),
        boardTask({ id: 'a1', projectId: 'pa', projectName: 'Alfa' }),
        boardTask({ id: 'b2', projectId: 'pb', projectName: 'Beta' }),
      ],
      ['project'],
    );
    expect(groups.map((g) => [g.label, g.tasks.map((t) => t.id)])).toEqual([
      ['Beta', ['b1', 'b2']],
      ['Alfa', ['a1']],
    ]);
    expect(groups[0].project).toEqual({ id: 'pb', name: 'Beta', color: '#2f5f93' });
    expect(groups.every((g) => g.children.length === 0)).toBe(true);
  });

  describe('grouping by source (issue #67)', () => {
    const src = (
      channel: SourceChannel | null,
      date: string | null = null,
      person: string | null = null,
    ) => ({ ...NO_SOURCE, channel, date, person });

    const TASKS_BY_SOURCE = [
      boardTask({ id: 'none', projectId: 'pa', projectName: 'Alfa', source: NO_SOURCE }),
      boardTask({
        id: 'mail-1',
        projectId: 'pa',
        projectName: 'Alfa',
        source: src('email', '2026-04-11', 'Alfredo'),
      }),
      boardTask({
        id: 'teams',
        projectId: 'pb',
        projectName: 'Beta',
        source: src('teams', '2026-11-12', 'Alfredo'),
      }),
      boardTask({
        id: 'mail-2',
        projectId: 'pa',
        projectName: 'Alfa',
        source: src('email', '2026-04-11', ' alfredo '),
      }),
      boardTask({
        id: 'mail-3',
        projectId: 'pa',
        projectName: 'Alfa',
        source: src('email', '2026-04-11', 'Andrea'),
      }),
    ];

    it('groups by channel, the tasks without one last', () => {
      const groups = groupTasks(TASKS_BY_SOURCE, ['channel']);
      expect(groups.map((g) => [g.label, g.channel, g.empty, g.tasks.map((t) => t.id)])).toEqual([
        ['Email', 'email', false, ['mail-1', 'mail-2', 'mail-3']],
        ['Teams', 'teams', false, ['teams']],
        ['Senza canale', null, true, ['none']],
      ]);
    });

    it('tells specific sources apart by channel, day and person, ignoring case and spaces', () => {
      const groups = groupTasks(TASKS_BY_SOURCE, ['source']);
      expect(groups.map((g) => [g.label, g.tasks.map((t) => t.id)])).toEqual([
        ['Email del 11/04 · Alfredo', ['mail-1', 'mail-2']],
        ['Teams del 12/11 · Alfredo', ['teams']],
        ['Email del 11/04 · Andrea', ['mail-3']],
        ['Senza fonte', ['none']],
      ]);
    });

    it('groups the tasks of a request by the request, whatever their own source (issue #88)', () => {
      const tasks = [
        ...TASKS_BY_SOURCE,
        boardTask({ id: 'req-1', requestId: 'r1', source: src('call', '2026-11-30', 'Alfredo') }),
        boardTask({ id: 'req-2', requestId: 'r1', source: src('teams', '2026-11-30', 'Alfredo') }),
      ];
      const groups = groupTasks(tasks, ['source']);
      const request = groups.find((g) => g.requestId === 'r1')!;
      expect(request.tasks.map((t) => t.id)).toEqual(['req-1', 'req-2']);
      expect(request.empty).toBe(false);
      expect(groups.filter((g) => g.requestId === null).map((g) => g.label)).toEqual([
        'Email del 11/04 · Alfredo',
        'Teams del 12/11 · Alfredo',
        'Email del 11/04 · Andrea',
        'Senza fonte',
      ]);
      expect(groups.at(-1)!.label).toBe('Senza fonte');
    });

    it('stacks the levels in the order given', () => {
      const groups = groupTasks(TASKS_BY_SOURCE, ['project', 'channel', 'source']);
      const tree = (list: TaskGroup[]): unknown =>
        list.map((g) =>
          g.children.length > 0
            ? [g.label, g.depth, tree(g.children)]
            : [g.label, g.depth, g.tasks.map((t) => t.id)],
        );
      expect(tree(groups)).toEqual([
        [
          'Alfa',
          0,
          [
            [
              'Email',
              1,
              [
                ['Email del 11/04 · Alfredo', 2, ['mail-1', 'mail-2']],
                ['Email del 11/04 · Andrea', 2, ['mail-3']],
              ],
            ],
            // Its first task has no channel, but the empty group still goes last.
            ['Senza canale', 1, [['Senza fonte', 2, ['none']]]],
          ],
        ],
        ['Beta', 0, [['Teams', 1, [['Teams del 12/11 · Alfredo', 2, ['teams']]]]]],
      ]);
    });

    it('gives every group a key unique in the column, built from the groups above', () => {
      const keys: string[] = [];
      const walk = (list: TaskGroup[]) =>
        list.forEach((g) => {
          keys.push(g.key);
          walk(g.children);
        });
      walk(groupTasks(TASKS_BY_SOURCE, ['channel', 'project']));
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys).toContain('/channel:email/project:pa');
    });

    it('offers the project level only where cards of several projects meet', () => {
      expect(availableLevels(true)).toEqual(['project', 'channel', 'source']);
      expect(availableLevels(false)).toEqual(['channel', 'source']);
    });
  });

  it('shows every column but Annullato until Simone chooses', () => {
    expect(DEFAULT_VISIBLE_COLUMNS).toEqual(['todo', 'in_progress', 'blocked', 'on_hold', 'done']);
  });

  it('returns the six columns in order, open ones by priority_rank', () => {
    const columns = buildColumns(TASKS, ALL, SINCE);

    expect(columns.map((c) => c.label)).toEqual([
      'Da fare',
      'In corso',
      'Bloccato',
      'Sospeso',
      'Fatto',
      'Annullato',
    ]);
    expect(ids(ALL)).toMatchObject({
      todo: ['todo-1', 'todo-2'],
      in_progress: ['doing'],
      blocked: ['blocked-todo', 'blocked-doing'],
    });
  });

  it('shows in Fatto only the last 14 days, the most recent first', () => {
    expect(ids(ALL).done).toEqual(['done-recent', 'done-first-day']);
  });

  it('filters by scope and by project', () => {
    const tasks = [
      boardTask({ id: 'w1', projectId: 'p1', projectScope: 'work', priorityRank: 1 }),
      boardTask({ id: 'w2', projectId: 'p2', projectScope: 'work', priorityRank: 2 }),
      boardTask({ id: 'p', projectId: 'p3', projectScope: 'personal', priorityRank: 3 }),
    ];

    expect(ids({ scope: 'work', projectId: null }, tasks).todo).toEqual(['w1', 'w2']);
    expect(ids({ scope: 'personal', projectId: null }, tasks).todo).toEqual(['p']);
    expect(ids({ scope: 'all', projectId: 'p2' }, tasks).todo).toEqual(['w2']);
    expect(ids({ scope: 'personal', projectId: 'p2' }, tasks).todo).toEqual([]);
  });

  it('lists the projects of the scope once each, by name', () => {
    const tasks = [
      boardTask({ projectId: 'p2', projectName: 'Reply - Fleet', projectScope: 'work' }),
      boardTask({ projectId: 'p1', projectName: 'Acquisto notebook', projectScope: 'personal' }),
      boardTask({ projectId: 'p2', projectName: 'Reply - Fleet', projectScope: 'work' }),
    ];

    expect(projectOptions(tasks, 'all')).toEqual([
      { id: 'p1', name: 'Acquisto notebook' },
      { id: 'p2', name: 'Reply - Fleet' },
    ]);
    expect(projectOptions(tasks, 'work')).toEqual([{ id: 'p2', name: 'Reply - Fleet' }]);
  });

  it('turns a project into board tasks: by rank, then by creation, with the done ones', () => {
    const project = {
      id: 'p1',
      name: 'Casa',
      scope: 'personal' as const,
      status: 'paused' as const,
      color: null,
      weeklyHours: null,
    };
    const tasks = projectBoardTasks({
      project,
      checkpoints: [],
      tasks: [
        projectTask({ id: 'late', priorityRank: null, createdAt: '2026-11-20T09:00:00Z' }),
        projectTask({ id: 'early', priorityRank: null, createdAt: '2026-11-02T09:00:00Z' }),
        projectTask({ id: 'ranked', priorityRank: 7 }),
      ],
      doneTasks: [doneProjectTask({ id: 'done', completedAt: '2026-11-24T16:00:00Z' })],
      parkedTasks: [{ ...projectTask({ id: 'held' }), status: 'on_hold' }],
    });

    expect(tasks.map((t) => t.id)).toEqual(['ranked', 'early', 'late', 'done', 'held']);
    expect(tasks[4]).toMatchObject({ status: 'on_hold', priorityRank: null, completedAt: null });
    expect(tasks.every((t) => t.projectScope === 'personal')).toBe(true);
    expect(tasks[3]).toMatchObject({
      status: 'done',
      priorityRank: null,
      completedAt: '2026-11-24T16:00:00Z',
    });
    expect(tasks[0].completedAt).toBeNull();
  });

  it('moves a task to the other columns, never to Bloccato', () => {
    expect(moveTargets(boardTask({ status: 'todo' }))).toEqual([
      'in_progress',
      'on_hold',
      'done',
      'cancelled',
    ]);
    expect(moveTargets(boardTask({ status: 'on_hold' }))).toEqual([
      'todo',
      'in_progress',
      'done',
      'cancelled',
    ]);
    expect(moveTargets(boardTask({ status: 'cancelled' }))).toEqual([
      'todo',
      'in_progress',
      'on_hold',
      'done',
    ]);
  });

  it('moves a blocked task only to Fatto or Annullato: elsewhere it would stay blocked', () => {
    expect(moveTargets(boardTask({ status: 'in_progress', isBlocked: true }))).toEqual([
      'done',
      'cancelled',
    ]);
  });

  it('keeps Sospeso and Annullato in the database order, the latest change first', () => {
    const columns = buildColumns(
      [
        boardTask({ id: 'h2', status: 'on_hold', priorityRank: null }),
        boardTask({ id: 'h1', status: 'on_hold', priorityRank: null }),
        boardTask({ id: 'c1', status: 'cancelled', priorityRank: null }),
      ],
      ALL,
      SINCE,
    );
    expect(columnIds(columns)).toMatchObject({ on_hold: ['h2', 'h1'], cancelled: ['c1'] });
  });

  it('never moves a GitHub task', () => {
    expect(moveTargets(boardTask({ fromGithub: true }))).toEqual([]);
    expect(moveTargets(boardTask({ fromGithub: true, isBlocked: true }))).toEqual([]);
  });

  it('shows a moving task at the bottom of an open column, or at the top of Fatto', () => {
    const columns = buildColumns(
      [
        boardTask({ id: 'a', priorityRank: 1 }),
        boardTask({ id: 'b', priorityRank: 2, status: 'in_progress' }),
        boardTask({
          id: 'd',
          status: 'done',
          priorityRank: null,
          completedAt: '2026-11-24T16:00:00Z',
        }),
      ],
      ALL,
      doneSince(NOW),
    );

    const toProgress = withMove(columns, 'a', 'in_progress', NOW);
    expect(columnIds(toProgress)).toEqual({
      todo: [],
      in_progress: ['b', 'a'],
      blocked: [],
      on_hold: [],
      done: ['d'],
      cancelled: [],
    });
    expect(toProgress[1].tasks[1]).toMatchObject({ status: 'in_progress', completedAt: null });

    const toDone = withMove(columns, 'b', 'done', NOW);
    expect(columnIds(toDone).done).toEqual(['b', 'd']);
    expect(toDone[4].tasks[0]).toMatchObject({ status: 'done', completedAt: NOW.toISOString() });

    const toHold = withMove(columns, 'a', 'on_hold', NOW);
    expect(columnIds(toHold).on_hold).toEqual(['a']);
    expect(toHold[3].tasks[0]).toMatchObject({ status: 'on_hold', completedAt: null });

    expect(withMove(columns, 'missing', 'done', NOW)).toEqual(columns);
  });

  it('moves an id inside a column, clamped to its ends', () => {
    expect(moveInColumn(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveInColumn(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveInColumn(['a', 'b', 'c'], 0, 9)).toEqual(['b', 'c', 'a']);
  });

  it('shows a column in the order given by hand, others untouched', () => {
    const columns = buildColumns(
      [
        boardTask({ id: 'a', priorityRank: 1 }),
        boardTask({ id: 'b', priorityRank: 2 }),
        boardTask({ id: 'p', priorityRank: 3, status: 'in_progress' }),
      ],
      ALL,
      SINCE,
    );
    const ordered = withOrder(columns, 'todo', ['b', 'a']);
    expect(columnIds(ordered)).toMatchObject({ todo: ['b', 'a'], in_progress: ['p'] });
  });
});

describe('closedToday (issue #68)', () => {
  const now = new Date(2026, 10, 25, 9, 0);
  it('is true only for a task closed on the same local day', () => {
    expect(
      closedToday(boardTask({ completedAt: new Date(2026, 10, 25, 0, 5).toISOString() }), now),
    ).toBe(true);
    expect(
      closedToday(boardTask({ completedAt: new Date(2026, 10, 24, 23, 55).toISOString() }), now),
    ).toBe(false);
    expect(closedToday(boardTask({ completedAt: null }), now)).toBe(false);
  });
});
