import type { TodayData, TodayTask } from '../data/day-plan.service';
import {
  checkpointDays,
  movePlanGroup,
  notPlanned,
  planGroups,
  planTotals,
  reasonText,
  suggestionGroups,
} from './today.model';

function task(id: string, overrides: Partial<TodayTask> = {}): TodayTask {
  return {
    id,
    title: `Task ${id}`,
    status: 'todo',
    projectId: 'p1',
    projectName: 'Alfa',
    projectScope: 'work',
    projectColor: null,
    requestId: null,
    requestNumber: null,
    requestPosition: null,
    ...overrides,
  };
}

const inR13 = (position: number, overrides: Partial<TodayTask> = {}) =>
  task(`r${position}`, {
    requestId: 'r13',
    requestNumber: 13,
    requestPosition: position,
    ...overrides,
  });

function data(plan: string[] = []): TodayData {
  const tasks = [
    inR13(1),
    inR13(2),
    inR13(3, { status: 'done' }),
    inR13(4),
    task('f1', { projectId: 'p2', projectName: 'Ricette', projectScope: 'personal' }),
    task('f2'),
  ];
  const reason = {
    focus: false,
    dueDate: null,
    blocksOthers: false,
    isBlocked: false,
    askWho: null,
  };
  return {
    tasks: new Map(tasks.map((t) => [t.id, t])),
    // The database order: r4 before r1, and a task without a request first.
    suggestions: [
      { taskId: 'f1', rank: 1, reason },
      { taskId: 'r4', rank: 2, reason },
      { taskId: 'r1', rank: 3, reason },
    ],
    plan,
    requests: new Map([
      [
        'r13',
        {
          id: 'r13',
          number: 13,
          title: 'Lista di Marco',
          projectId: 'p1',
          taskIds: ['r1', 'r2', 'r3', 'r4'],
        },
      ],
    ]),
    checkpoints: [],
    toAsk: [],
    focus: [],
  };
}

const ALL = { scope: 'all', projectId: null } as const;

describe('suggestionGroups', () => {
  it('groups by request, requests first, tasks in the request order', () => {
    const groups = suggestionGroups(data(), ALL);

    expect(groups.map((g) => g.key)).toEqual(['r13', 'loose']);
    expect(groups[0].rows.map((r) => r.task.id)).toEqual(['r1', 'r4']);
    expect(groups[1].rows.map((r) => r.task.id)).toEqual(['f1']);
  });

  it('marks the suggestions already in the plan, and does not offer to add them again', () => {
    const [request] = suggestionGroups(data(['r4']), ALL);

    expect(request.rows.map((r) => r.planned)).toEqual([false, true]);
    expect(notPlanned(request.rows)).toEqual(['r1']);
  });

  it('applies the scope and the project to the suggestions only', () => {
    const personal = suggestionGroups(data(['r1']), { scope: 'personal', projectId: null });

    expect(personal.map((g) => g.key)).toEqual(['loose']);
    expect(planGroups(data(['r1'])).map((g) => g.key)).toEqual(['r13']);
  });

  it('counts the rings of a request: to do, to do today (suggested + additional)', () => {
    const [request] = suggestionGroups(data(['r1', 'r2']), ALL);

    expect(request.counts).toEqual({
      open: 3,
      total: 4,
      suggestedToday: 1,
      additionalToday: 1,
      // r3 is done and not picked: it cannot be picked any more.
      pickable: 3,
      doneToday: 0,
      planned: 2,
    });
  });
});

describe('planGroups', () => {
  it('puts a request where its first task is in the plan, with its tasks in request order', () => {
    const groups = planGroups(data(['f2', 'r4', 'f1', 'r1']));

    expect(groups.map((g) => g.key)).toEqual(['loose', 'r13']);
    expect(groups[0].rows.map((r) => r.task.id)).toEqual(['f2', 'f1']);
    expect(groups[1].rows.map((r) => r.task.id)).toEqual(['r1', 'r4']);
  });

  it('moves a whole group, and gives the order to save', () => {
    const groups = planGroups(data(['f2', 'r4', 'r1']));

    expect(movePlanGroup(groups, 1, 0)).toEqual(['r1', 'r4', 'f2']);
  });
});

describe('planTotals', () => {
  it('splits the plan in suggested and additional, and counts the done ones', () => {
    const d = data(['r1', 'r2', 'r3']);

    expect(planTotals(d)).toEqual({ total: 3, suggested: 1, additional: 2, done: 1 });
  });
});

describe('reasonText', () => {
  it('says why the database suggests the task', () => {
    const text = reasonText(
      {
        taskId: 'a',
        rank: 1,
        reason: {
          focus: true,
          dueDate: '2026-12-19',
          blocksOthers: true,
          isBlocked: false,
          askWho: 'Marco',
        },
      },
      '2026-12-21',
    );

    expect(text).toMatch(
      /^focus di oggi · scaduto il .+ · sblocca altri task · da chiedere a Marco$/,
    );
  });
});

describe('checkpointDays', () => {
  it('counts the days left and how near the checkpoint is', () => {
    const at = (dueDate: string) =>
      checkpointDays(
        {
          id: 'c',
          name: '',
          dueDate,
          projectId: 'p',
          projectName: '',
          projectColor: null,
          openTasks: 0,
        },
        '2026-12-21',
      );

    expect(at('2026-12-22')).toEqual({ days: 1, tone: 'near' });
    expect(at('2026-12-26')).toEqual({ days: 5, tone: 'soon' });
    expect(at('2027-01-08')).toEqual({ days: 18, tone: 'calm' });
  });
});
