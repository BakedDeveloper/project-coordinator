import { TestBed } from '@angular/core/testing';

import { CalendarError, CalendarService } from './calendar.service';
import { SUPABASE } from './supabase.client';

interface Result {
  data: unknown;
  error: unknown;
}

/** A fake supabase-js client: one result per table (v_tasks answers twice), calls recorded. */
function setup(results: Record<string, Result | Result[] | 'reject'>) {
  const calls: [string, string, ...unknown[]][] = [];
  const seen: Record<string, number> = {};
  const from = vi.fn((table: string) => {
    const n = (seen[table] = (seen[table] ?? 0) + 1);
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'in', 'is', 'gte', 'lte']) {
      builder[method] = (...args: unknown[]) => {
        calls.push([table, method, ...args]);
        return builder;
      };
    }
    const result = results[table];
    const answer = Array.isArray(result) ? result[n - 1] : result;
    builder['then'] = (ok: (r: unknown) => unknown, ko: (e: unknown) => unknown) =>
      (answer === 'reject' ? Promise.reject(new Error('net')) : Promise.resolve(answer)).then(
        ok,
        ko,
      );
    return builder;
  });
  TestBed.configureTestingModule({
    providers: [CalendarService, { provide: SUPABASE, useValue: { from } }],
  });
  return { service: TestBed.inject(CalendarService), calls };
}

const ok = (data: unknown): Result => ({ data, error: null });

describe('CalendarService (issue #71)', () => {
  it('reads open tasks, checkpoints and questions to ask in the range, with their project', async () => {
    const { service, calls } = setup({
      projects: ok([{ id: 'p1', name: 'Reply · Fleet', short_name: 'Fleet', color: '#2f5f93' }]),
      v_tasks: [
        ok([{ id: 't1', title: 'Export', project_id: 'p1', effective_due_date: '2026-12-04' }]),
        ok([{ id: 't1', title: 'Export', project_id: 'p1' }]),
      ],
      checkpoints: ok([
        { id: 'c1', name: 'Collaudo', due_date: '2026-12-12', project_id: 'p1' },
        { id: 'c2', name: 'Altro progetto', due_date: '2026-12-12', project_id: 'paused' },
      ]),
      waiting_items: ok([
        {
          id: 'w1',
          description: 'Quante righe?',
          ask_by: '2026-12-03',
          task_id: 't1',
          people: { name: 'Alfredo' },
        },
      ]),
    });

    const items = await service.load('2026-11-30', '2027-01-03');

    expect(calls).toContainEqual(['v_tasks', 'in', 'status', ['todo', 'in_progress', 'on_hold']]);
    expect(calls).toContainEqual(['v_tasks', 'gte', 'effective_due_date', '2026-11-30']);
    expect(calls).toContainEqual(['checkpoints', 'is', 'completed_at', null]);
    expect(calls).toContainEqual(['waiting_items', 'is', 'asked_at', null]);
    expect(items.map((i) => [i.kind, i.title, i.date, i.projectShort, i.taskId])).toEqual([
      ['checkpoint', 'Collaudo', '2026-12-12', 'Fleet', null],
      ['task', 'Export', '2026-12-04', 'Fleet', 't1'],
      ['waiting', 'Chiedere a Alfredo: Quante righe?', '2026-12-03', 'Fleet', 't1'],
    ]);
  });

  it('reads everything up to a day when there is no start, and fails without details', async () => {
    const { service, calls } = setup({
      projects: ok([]),
      v_tasks: ok([]),
      checkpoints: ok([]),
      waiting_items: ok([]),
    });
    await expect(service.load(null, '2026-12-01')).resolves.toEqual([]);
    expect(calls.some(([, m]) => m === 'gte')).toBe(false);

    TestBed.resetTestingModule();
    const failing = setup({
      projects: { data: null, error: { message: 'secret' } },
      v_tasks: ok([]),
      checkpoints: ok([]),
      waiting_items: ok([]),
    });
    await expect(failing.service.load(null, '2026-12-01')).rejects.toBeInstanceOf(CalendarError);
  });
});
