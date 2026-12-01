import { taskFiltersColumn, toTaskFilters } from './task-filters';
import { readSignals } from './task-signals';

const ID = '0b6c8f3e-1a2b-4c3d-8e9f-0123456789ab';

describe('toTaskFilters', () => {
  it('reads the stored form', () => {
    expect(
      toTaskFilters({
        projects: [ID],
        scope: 'personal',
        due: 'overdue',
        people: [' Alfredo '],
        channels: ['teams'],
        no_source: true,
        signals: ['waiting', 'changed_by_projects'],
      }),
    ).toEqual({
      projects: [ID],
      scope: 'personal',
      due: 'overdue',
      people: ['Alfredo'],
      channels: ['teams'],
      noSource: true,
      signals: ['waiting', 'changed_by_projects'],
    });
  });

  it('keeps only what the database accepts', () => {
    expect(
      toTaskFilters({
        projects: ['abc', ID, ID],
        scope: 'all',
        due: 'tomorrow',
        people: ['  ', 3],
        channels: ['fax'],
        no_source: false,
        signals: ['late'],
        extra: 1,
      }),
    ).toEqual({ projects: [ID] });
    expect(toTaskFilters(null)).toEqual({});
    expect(toTaskFilters([])).toEqual({});
  });
});

describe('taskFiltersColumn', () => {
  it('writes snake_case keys, null when nothing is on', () => {
    expect(taskFiltersColumn({ noSource: true, due: 'today' })).toEqual({
      due: 'today',
      no_source: true,
    });
    expect(taskFiltersColumn({})).toBeNull();
    expect(taskFiltersColumn({ people: [' '] })).toBeNull();
  });
});

describe('readSignals', () => {
  it('reads open questions and the changes of the Claude accounts only', () => {
    const at = '2026-11-24T10:00:00Z';
    expect(
      readSignals({
        close_open_questions: '\nChi paga?\n',
        last_changed_by: 'work',
        updated_at: at,
        request_id: 'r1',
        request_position: 2,
      }),
    ).toEqual({
      hasOpenQuestions: true,
      changedByProjectAt: at,
      requestId: 'r1',
      requestPosition: 2,
    });
    expect(
      readSignals({
        close_open_questions: '  ',
        last_changed_by: 'manual',
        updated_at: at,
        request_id: null,
        request_position: null,
      }),
    ).toEqual({
      hasOpenQuestions: false,
      changedByProjectAt: null,
      requestId: null,
      requestPosition: null,
    });
    expect(
      readSignals({
        close_open_questions: null,
        last_changed_by: 'github',
        updated_at: at,
        request_id: null,
        request_position: null,
      }).changedByProjectAt,
    ).toBeNull();
    expect(
      readSignals({
        close_open_questions: null,
        last_changed_by: 'personal',
        updated_at: at,
        request_id: null,
        request_position: null,
      }).changedByProjectAt,
    ).toBe(at);
  });
});
