import type { TaskChange, TaskDetail } from '../data/task-detail.service';
import {
  changeText,
  statusMove,
  changedBy,
  dueIn,
  hoursText,
  priorityReason,
  whenText,
} from './task-detail.model';

const detail = (d: Partial<TaskDetail>): TaskDetail =>
  ({
    priorityRank: 2,
    priorityLevel: 3,
    manualRank: null,
    blocksOthers: false,
    effectiveDueDate: null,
    impact: 'high',
    ...d,
  }) as TaskDetail;

const update = (changes: TaskChange['changes']): TaskChange => ({
  at: '2026-12-02T08:14:00Z',
  source: 'work',
  operation: 'UPDATE',
  changes,
});

describe('task detail model (issue #106)', () => {
  it('says when a date falls', () => {
    expect(dueIn('2026-12-02', '2026-12-02')).toBe('scade oggi');
    expect(dueIn('2026-12-03', '2026-12-02')).toBe('scade domani');
    expect(dueIn('2026-12-04', '2026-12-02')).toBe('scade tra 2 giorni');
    expect(dueIn('2026-11-30', '2026-12-02')).toBe('scaduto da 2 giorni');
  });

  it('names why the task has its place, from the level of the database', () => {
    expect(priorityReason(detail({ priorityRank: null }), '2026-12-02')).toBeNull();
    expect(priorityReason(detail({ manualRank: 1 }), '2026-12-02')).toBe('ordinato a mano');
    expect(priorityReason(detail({ priorityLevel: 1, blocksOthers: true }), '2026-12-02')).toBe(
      'sblocca altri task',
    );
    expect(
      priorityReason(detail({ priorityLevel: 1, effectiveDueDate: '2026-12-04' }), '2026-12-02'),
    ).toBe('scade tra 2 giorni');
    expect(priorityReason(detail({ priorityLevel: 2 }), '2026-12-02')).toBe(
      'ha una domanda da fare',
    );
    expect(priorityReason(detail({ priorityLevel: 3 }), '2026-12-02')).toBe('importanza alta');
  });

  it('tells the history in words, with who made each change', () => {
    expect(changedBy('work')).toBe('Claude lavoro');
    expect(changedBy('personal')).toBe('Claude personale');
    expect(changedBy('manual')).toBe('Tu');
    expect(changeText({ ...update([]), operation: 'INSERT' })).toBe('ha creato il task');
    expect(changeText(update([{ column: 'status', before: 'in_progress', after: 'todo' }]))).toBe(
      "l'ha spostato da In corso a Da fare",
    );
    expect(changeText(update([{ column: 'trashed_at', before: null, after: 'x' }]))).toBe(
      "l'ha messo nel cestino",
    );
    expect(
      changeText(
        update([
          { column: 'next_action', before: 'a', after: 'b' },
          { column: 'source_person', before: null, after: 'Alfredo' },
        ]),
      ),
    ).toBe('ha aggiornato la prossima azione, ha cambiato la fonte');
    expect(changeText(update([{ column: 'due_date', before: null, after: '2026-12-04' }]))).toBe(
      'ha cambiato la scadenza: 4 dic',
    );
    expect(changeText(update([{ column: 'boh', before: 1, after: 2 }]))).toBe(
      'ha modificato il task',
    );
  });

  it('writes when and how many hours, short', () => {
    const now = new Date(2026, 11, 2, 12, 0);
    expect(whenText(new Date(2026, 11, 2, 9, 14).toISOString(), now)).toBe('oggi 09:14');
    expect(whenText(new Date(2026, 11, 1, 18, 2).toISOString(), now)).toBe('ieri 18:02');
    expect(whenText(new Date(2026, 10, 28, 10, 0).toISOString(), now)).toBe('28 nov');
    expect(hoursText(1.5, 4)).toBe('1,5 di 4 stimate');
    expect(hoursText(0, null)).toBe('nessuna');
    expect(hoursText(1, null)).toBe('1 ora');
  });

  it('takes the status move apart, for the status labels (issue #116)', () => {
    const moved = update([
      { column: 'status', before: 'todo', after: 'in_progress' },
      { column: 'due_date', before: null, after: '2026-12-04' },
    ]);
    expect(statusMove(moved)).toEqual({ from: 'todo', to: 'in_progress' });
    expect(changeText(moved, true)).toBe('ha cambiato la scadenza: 4 dic');
    expect(changeText(update([{ column: 'status', before: 'todo', after: 'done' }]), true)).toBe(
      '',
    );
    expect(statusMove(update([{ column: 'title', before: 'a', after: 'b' }]))).toBeNull();
  });
});
