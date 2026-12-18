import type { CalendarItem } from '../data/calendar.service';
import {
  addMonths,
  byDay,
  calendarMatches,
  dayLong,
  monday,
  monthWeeks,
  projectsInView,
  viewRange,
  viewTitle,
  weekDays,
} from './calendar.model';

const item = (i: Partial<CalendarItem>): CalendarItem => ({
  key: 'task:x',
  kind: 'task',
  taskId: 'x',
  title: 'Task',
  date: '2026-12-02',
  projectId: 'p1',
  projectName: 'Reply · Fleet',
  projectShort: 'Fleet',
  color: null,
  projectScope: 'work',
  task: null,
  ...i,
});

describe('calendar model (issue #71)', () => {
  it('lays out a month from Monday to Sunday, with the days around it', () => {
    const weeks = monthWeeks('2026-12-15');
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toBe('2026-11-30');
    expect(weeks[4][6]).toBe('2027-01-03');
    expect(viewRange('mese', '2026-12-15')).toEqual({ from: '2026-11-30', to: '2027-01-03' });
  });

  it('lays out a week from Monday, and moves by months keeping the day when it can', () => {
    expect(monday('2026-12-06')).toBe('2026-11-30');
    expect(weekDays('2026-12-02')).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });

  it('names the period and the days', () => {
    expect(viewTitle('mese', '2026-12-02')).toBe('Dicembre 2026');
    expect(viewTitle('settimana', '2026-12-02')).toBe('30 nov – 6 dic 2026');
    expect(dayLong('2026-12-02')).toBe('Mercoledì 2 dicembre');
  });

  it('puts the items on their days, checkpoints first, then tasks, then questions', () => {
    const days = byDay([
      item({ key: 'waiting:1', kind: 'waiting', title: 'Chiedere' }),
      item({ key: 'task:1', title: 'Export' }),
      item({ key: 'checkpoint:1', kind: 'checkpoint', taskId: null, title: 'Collaudo' }),
      item({ key: 'task:2', date: '2026-12-03' }),
    ]);
    expect(days.get('2026-12-02')!.map((i) => i.kind)).toEqual(['checkpoint', 'task', 'waiting']);
    expect(days.get('2026-12-03')).toHaveLength(1);
  });

  it('lists the projects in view with how many due dates', () => {
    expect(
      projectsInView([
        item({ projectId: 'p2', projectShort: 'Nutrirea' }),
        item({}),
        item({ key: 'task:y' }),
      ]),
    ).toEqual([
      { id: 'p1', short: 'Fleet', color: null, count: 2 },
      { id: 'p2', short: 'Nutrirea', color: null, count: 1 },
    ]);
  });
});

describe('calendarMatches (issue #134)', () => {
  const now = new Date(2026, 11, 2, 9, 0);
  const task = item({
    projectId: 'p1',
    task: {
      status: 'todo',
      effectiveDueDate: '2026-12-04',
      source: { channel: 'teams', person: 'Marco', date: null, note: null },
      isBlocked: false,
      isWaiting: false,
      hasQuestionToAsk: false,
      hasOpenQuestions: false,
      changedByProjectAt: null,
      requestId: 'r1',
      requestNumber: 13,
      requestPosition: 3,
      requested: true,
      kind: null,
    },
  });
  const checkpoint = item({ kind: 'checkpoint', taskId: null, projectId: 'p1' });

  it('judges a task by its task, the request filter included', () => {
    expect(calendarMatches(task, {}, null, now)).toBe(true);
    expect(calendarMatches(task, { people: ['marco'] }, null, now)).toBe(true);
    expect(calendarMatches(task, { people: ['Laura'] }, null, now)).toBe(false);
    expect(calendarMatches(task, {}, 'r1', now)).toBe(true);
    expect(calendarMatches(task, {}, 'r2', now)).toBe(false);
    expect(calendarMatches(task, { scope: 'personal' }, null, now)).toBe(false);
  });

  it('shows a checkpoint with the project filters only', () => {
    expect(calendarMatches(checkpoint, { projects: ['p1'], scope: 'work' }, null, now)).toBe(true);
    expect(calendarMatches(checkpoint, { projects: ['p2'] }, null, now)).toBe(false);
    expect(calendarMatches(checkpoint, { signals: ['blocked'] }, null, now)).toBe(false);
    expect(calendarMatches(checkpoint, {}, 'r1', now)).toBe(false);
  });
});
