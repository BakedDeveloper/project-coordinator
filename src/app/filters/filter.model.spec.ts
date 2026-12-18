import type { TaskFilters } from '../data/task-filters';
import { boardTask } from '../../testing/board-task.fixture';
import { NO_SOURCE } from '../data/request-source';
import {
  endOfWeek,
  filterChips,
  matchesFilters,
  sourcePeople,
  toggled,
  withField,
  withoutChip,
  withoutProjectFilters,
} from './filter.model';

// Wednesday 25 November 2026, 9:00 local time: the week ends on Sunday 29.
const NOW = new Date(2026, 10, 25, 9, 0);

const TASKS = [
  boardTask({ id: 'a', projectId: 'p1', projectScope: 'work', effectiveDueDate: '2026-11-25' }),
  boardTask({
    id: 'b',
    projectId: 'p2',
    projectScope: 'personal',
    effectiveDueDate: '2026-11-29',
    source: { ...NO_SOURCE, person: 'Alfredo', channel: 'teams' },
  }),
  boardTask({
    id: 'c',
    projectId: 'p3',
    projectScope: 'work',
    effectiveDueDate: '2026-11-20',
    isBlocked: true,
    source: { ...NO_SOURCE, person: ' alfredo ', channel: 'email' },
  }),
  boardTask({
    id: 'd',
    projectId: 'p1',
    projectScope: 'work',
    status: 'done',
    effectiveDueDate: '2026-11-20',
    hasOpenQuestions: true,
    source: { ...NO_SOURCE, person: 'Marta' },
  }),
  boardTask({
    id: 'e',
    projectId: 'p2',
    projectScope: 'personal',
    effectiveDueDate: '2026-11-30',
    isWaiting: true,
    hasQuestionToAsk: true,
    changedByProjectAt: '2026-11-24T10:00:00Z',
  }),
];

const ids = (filters: TaskFilters, now = NOW) =>
  TASKS.filter((t) => matchesFilters(t, filters, now)).map((t) => t.id);

describe('matchesFilters', () => {
  it('lets every task through with no filter', () => {
    expect(ids({})).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('filters by several projects at once', () => {
    expect(ids({ projects: ['p1', 'p3'] })).toEqual(['a', 'c', 'd']);
  });

  it('filters by scope', () => {
    expect(ids({ scope: 'personal' })).toEqual(['b', 'e']);
    expect(ids({ scope: 'work' })).toEqual(['a', 'c', 'd']);
  });

  it('filters by due date: today, this week up to Sunday, overdue but not done', () => {
    expect(ids({ due: 'today' })).toEqual(['a']);
    expect(ids({ due: 'week' })).toEqual(['a', 'b']);
    expect(ids({ due: 'overdue' })).toEqual(['c']);
  });

  it('filters by source person, ignoring case and spaces, and by channel', () => {
    expect(ids({ people: ['Alfredo'] })).toEqual(['b', 'c']);
    expect(ids({ people: ['alfredo', 'Marta'] })).toEqual(['b', 'c', 'd']);
    expect(ids({ channels: ['email'] })).toEqual(['c']);
    expect(ids({ channels: ['email', 'teams'] })).toEqual(['b', 'c']);
  });

  it('filters the tasks without a source', () => {
    expect(ids({ noSource: true })).toEqual(['a', 'e']);
  });

  it('filters by each signal, and by any of several', () => {
    expect(ids({ signals: ['open_questions'] })).toEqual(['d']);
    expect(ids({ signals: ['waiting'] })).toEqual(['e']);
    expect(ids({ signals: ['blocked'] })).toEqual(['c']);
    expect(ids({ signals: ['question_to_ask'] })).toEqual(['e']);
    expect(ids({ signals: ['blocked', 'open_questions'] })).toEqual(['c', 'd']);
  });

  it('counts the changes of the projects within the last 24 hours only', () => {
    expect(ids({ signals: ['changed_by_projects'] })).toEqual(['e']);
    expect(ids({ signals: ['changed_by_projects'] }, new Date('2026-11-25T10:00:01Z'))).toEqual([]);
  });

  it('adds different filters up', () => {
    expect(ids({ scope: 'work', due: 'overdue' })).toEqual(['c']);
    expect(ids({ projects: ['p1', 'p2'], signals: ['waiting', 'open_questions'] })).toEqual([
      'd',
      'e',
    ]);
    expect(ids({ people: ['Alfredo'], channels: ['teams'], due: 'week' })).toEqual(['b']);
    expect(ids({ scope: 'personal', due: 'overdue' })).toEqual([]);
  });
});

describe('endOfWeek', () => {
  it('is the Sunday of the week, the same day on a Sunday', () => {
    expect(endOfWeek(new Date(2026, 10, 23))).toBe('2026-11-29');
    expect(endOfWeek(NOW)).toBe('2026-11-29');
    expect(endOfWeek(new Date(2026, 10, 29, 23, 0))).toBe('2026-11-29');
  });
});

describe('filterChips', () => {
  const names = new Map([
    ['p1', 'Reply · Fleet'],
    ['p2', 'Casa'],
  ]);

  it('lists the active filters in panel order, one chip per signal', () => {
    const chips = filterChips(
      {
        signals: ['blocked', 'open_questions'],
        projects: ['p1', 'p2', 'gone'],
        scope: 'work',
        due: 'week',
        people: ['Alfredo'],
        channels: ['email', 'in_person'],
        noSource: true,
      },
      names,
    );
    expect(chips.map((c) => c.label)).toEqual([
      'Progetti: Reply · Fleet · Casa · progetto non disponibile',
      'Ambito: Lavoro',
      'Scadenza: questa settimana',
      'Chi: Alfredo',
      'Canale: Email · Di persona',
      'Senza fonte',
      'Bloccato',
      'Con domande aperte',
    ]);
  });

  it('leaves out project and scope on a project board', () => {
    expect(
      filterChips({ projects: ['p1'], scope: 'work', due: 'today' }, names, false).map(
        (c) => c.label,
      ),
    ).toEqual(['Scadenza: oggi']);
  });
});

describe('editing the filters', () => {
  it('removes the filter of a chip, or one signal', () => {
    const filters: TaskFilters = { due: 'today', signals: ['blocked', 'waiting'] };
    expect(withoutChip(filters, 'due')).toEqual({ signals: ['blocked', 'waiting'] });
    expect(withoutChip(filters, 'signal:blocked')).toEqual({ due: 'today', signals: ['waiting'] });
    expect(withoutChip({ signals: ['waiting'] }, 'signal:waiting')).toEqual({});
  });

  it('toggles a value in a list, undefined when the list empties', () => {
    expect(toggled(undefined, 'a')).toEqual(['a']);
    expect(toggled(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggled(['a'], 'a')).toBeUndefined();
  });

  it('sets or removes one field', () => {
    expect(withField({ due: 'today' }, 'scope', 'work')).toEqual({ due: 'today', scope: 'work' });
    expect(withField({ due: 'today' }, 'due', undefined)).toEqual({});
  });

  it('drops project and scope for a project board', () => {
    expect(withoutProjectFilters({ projects: ['p1'], scope: 'work', due: 'today' })).toEqual({
      due: 'today',
    });
  });
});

describe('sourcePeople', () => {
  it('lists each person once, first spelling, by name', () => {
    expect(sourcePeople(TASKS)).toEqual(['Alfredo', 'Marta']);
  });
});

describe('matchesFilters, requested or ours (issue #142)', () => {
  const asked = boardTask({ id: 'asked', requested: true });
  const ours = boardTask({ id: 'ours', requested: false, kind: 'security' });

  it('keeps only the tasks someone asked for, or only ours', () => {
    const now = new Date(2026, 10, 25, 9, 0);
    const pick = (filters: TaskFilters) =>
      [asked, ours].filter((t) => matchesFilters(t, filters, now)).map((t) => t.id);

    expect(pick({})).toEqual(['asked', 'ours']);
    expect(pick({ origin: 'requested' })).toEqual(['asked']);
    expect(pick({ origin: 'ours' })).toEqual(['ours']);
  });
});
