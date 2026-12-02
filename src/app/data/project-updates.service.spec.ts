import { TestBed } from '@angular/core/testing';

import {
  ProjectUpdatesError,
  ProjectUpdatesService,
  type ProjectUpdate,
} from './project-updates.service';
import { SUPABASE } from './supabase.client';

interface Result {
  data: unknown;
  error: unknown;
}

/** A fake supabase-js client: one result per table, calls recorded. */
function setup(results: Record<string, Result>) {
  const calls: [string, string, ...unknown[]][] = [];
  const from = vi.fn((table: string) => {
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'in', 'gte', 'lte', 'order', 'limit']) {
      builder[method] = (...args: unknown[]) => {
        calls.push([table, method, ...args]);
        return builder;
      };
    }
    builder['then'] = (ok: (r: unknown) => unknown, ko: (e: unknown) => unknown) =>
      Promise.resolve(results[table]).then(ok, ko);
    return builder;
  });
  TestBed.configureTestingModule({
    providers: [ProjectUpdatesService, { provide: SUPABASE, useValue: { from } }],
  });
  return { service: TestBed.inject(ProjectUpdatesService), calls };
}

const ok = (data: unknown): Result => ({ data, error: null });

const update = (o: Record<string, unknown>) => ({
  project_id: 'p1',
  source: 'work',
  update_number: 1,
  started_at: '2026-12-02T15:00:00Z',
  ended_at: '2026-12-02T15:20:00Z',
  changes: 4,
  tasks_created: 1,
  status_changes: 1,
  tasks_updated: 2,
  requests_created: 0,
  waits_and_blocks: 0,
  ...o,
});

describe('ProjectUpdatesService (issue #115)', () => {
  it('keeps the last update of each project', async () => {
    const { service, calls } = setup({
      v_project_updates: ok([
        update({ project_id: 'p1', update_number: 9, ended_at: '2026-12-02T21:00:00Z' }),
        update({ project_id: 'p2', update_number: 2 }),
        update({ project_id: 'p1', update_number: 8 }),
        update({ project_id: 'p3', source: 'manual' }),
      ]),
    });

    const latest = await service.latest();

    expect(calls).toContainEqual(['v_project_updates', 'order', 'ended_at', { ascending: false }]);
    expect([...latest].map(([id, u]) => [id, u.number])).toEqual([
      ['p1', 9],
      ['p2', 2],
    ]);
  });

  it('reads the rows of one update with the titles and references of its tasks', async () => {
    const { service, calls } = setup({
      v_project_activity: ok([
        {
          id: 5,
          changed_at: '2026-12-02T15:10:00Z',
          table_name: 'tasks',
          operation: 'UPDATE',
          record_id: 't1',
          task_id: 't1',
          old_row: { status: 'todo' },
          new_row: { status: 'in_progress' },
        },
      ]),
      v_tasks: ok([
        { id: 't1', title: 'Export', request_id: 'r1', request_number: 13, request_position: 9 },
      ]),
      v_request_progress: ok([{ request_id: 'r1', number: 13, last_position: 10 }]),
    });

    const u: ProjectUpdate = {
      projectId: 'p1',
      source: 'work',
      number: 1,
      startedAt: '2026-12-02T15:00:00Z',
      endedAt: '2026-12-02T15:20:00Z',
      changes: 1,
      tasksCreated: 0,
      statusChanges: 1,
      tasksUpdated: 1,
      requestsCreated: 0,
      waitsAndBlocks: 0,
    };
    const { rows, refs } = await service.detail(u);

    expect(calls).toContainEqual(['v_project_activity', 'gte', 'changed_at', u.startedAt]);
    expect(calls).toContainEqual(['v_project_activity', 'eq', 'source', 'work']);
    expect(rows[0]).toMatchObject({ tableName: 'tasks', operation: 'UPDATE', taskId: 't1' });
    expect(refs.tasks.get('t1')).toEqual({
      title: 'Export',
      requestNumber: 13,
      position: 9,
      last: 10,
    });
  });

  it('fails without details', async () => {
    const { service } = setup({ v_project_updates: { data: null, error: { message: 'secret' } } });
    await expect(service.latest()).rejects.toBeInstanceOf(ProjectUpdatesError);
  });
});
