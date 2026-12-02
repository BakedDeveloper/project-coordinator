import { agoText, isRecent, summarize, type ActivityRow } from './project-updates.model';

let id = 0;
const row = (r: Partial<ActivityRow>): ActivityRow => ({
  id: ++id,
  changedAt: '2026-12-02T15:00:00Z',
  tableName: 'tasks',
  operation: 'UPDATE',
  recordId: 't1',
  taskId: 't1',
  oldRow: null,
  newRow: null,
  ...r,
});

describe('project updates model (issue #115)', () => {
  it('lists the new requests, then each task once: new, moved or changed', () => {
    const summary = summarize([
      row({
        tableName: 'requests',
        operation: 'INSERT',
        recordId: 'r15',
        taskId: null,
        newRow: { title: 'Mail sul report' },
      }),
      row({
        operation: 'INSERT',
        recordId: 'n1',
        taskId: 'n1',
        newRow: { title: 'Nuovo task', status: 'todo' },
      }),
      row({
        recordId: 'n1',
        taskId: 'n1',
        oldRow: { title: 'Nuovo task', due_date: null },
        newRow: { title: 'Nuovo task', due_date: '2026-12-04' },
      }),
      row({
        changedAt: '2026-12-02T15:01:00Z',
        oldRow: { title: 'Export', status: 'todo', updated_at: 'a' },
        newRow: { title: 'Export', status: 'in_progress', updated_at: 'b' },
      }),
      row({
        changedAt: '2026-12-02T15:02:00Z',
        oldRow: { title: 'Export', status: 'in_progress', due_date: null },
        newRow: { title: 'Export', status: 'done', due_date: '2026-12-04' },
      }),
    ]);

    expect(summary.requests).toEqual([{ id: 'r15', title: 'Mail sul report' }]);
    expect(summary.tasks).toEqual([
      { taskId: 'n1', title: 'Nuovo task', created: true, move: null, notes: [] },
      {
        taskId: 't1',
        title: 'Export',
        created: false,
        move: { from: 'todo', to: 'done' },
        notes: ['ha cambiato la scadenza: 4 dic'],
      },
    ]);
  });

  it('says what happened to waits and blocks, and to the rest of the project', () => {
    const summary = summarize([
      row({
        tableName: 'waiting_items',
        operation: 'INSERT',
        recordId: 'w1',
        taskId: 't2',
        newRow: { description: 'Chiedere a Marco il formato' },
      }),
      row({
        tableName: 'waiting_items',
        recordId: 'w2',
        taskId: 't3',
        oldRow: { asked_at: null },
        newRow: { asked_at: '2026-12-02' },
      }),
      row({ tableName: 'blocks', operation: 'DELETE', recordId: 'b1', taskId: 't3', oldRow: {} }),
      row({
        tableName: 'features',
        operation: 'INSERT',
        recordId: 'f1',
        taskId: null,
        newRow: { name: 'Report' },
      }),
    ]);

    expect(summary.tasks.map((t) => [t.taskId, t.title, t.notes])).toEqual([
      ['t2', null, ['attesa nuova: Chiedere a Marco il formato']],
      ['t3', null, ['domanda fatta', 'sbloccato']],
    ]);
    expect(summary.other).toEqual(['ha aggiunto la sezione «Report»']);
  });

  it('says how long ago, short', () => {
    const now = new Date('2026-12-02T18:00:00Z');
    expect(agoText('2026-12-02T17:59:40Z', now)).toBe('adesso');
    expect(agoText('2026-12-02T17:35:00Z', now)).toBe('25 min fa');
    expect(agoText('2026-12-02T16:00:00Z', now)).toBe('2 ore fa');
    expect(agoText('2026-12-01T16:00:00Z', now)).toBe('ieri');
    expect(agoText('2026-11-28T18:00:00Z', now)).toBe('4 giorni fa');
    expect(isRecent('2026-12-02T08:00:00Z', now)).toBe(true);
    expect(isRecent('2026-11-30T08:00:00Z', now)).toBe(false);
  });
});
