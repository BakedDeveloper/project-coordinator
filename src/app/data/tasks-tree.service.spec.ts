import { TestBed } from '@angular/core/testing';

import { SUPABASE } from './supabase.client';
import { TasksTreeError, TasksTreeService } from './tasks-tree.service';

interface Result {
  data: unknown;
  error: unknown;
}

/** A fake supabase-js client: one result per table, calls recorded. */
function setup(results: Record<string, Result>) {
  const calls: [string, string, ...unknown[]][] = [];
  const from = vi.fn((table: string) => {
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'in', 'order']) {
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
    providers: [TasksTreeService, { provide: SUPABASE, useValue: { from } }],
  });
  return { service: TestBed.inject(TasksTreeService), calls };
}

const ok = (data: unknown): Result => ({ data, error: null });

describe('TasksTreeService (issue #72)', () => {
  it('reads the active projects, their sections, requests and open tasks', async () => {
    const { service, calls } = setup({
      projects: ok([
        { id: 'p1', name: 'Reply · Fleet', short_name: 'Fleet', scope: 'work', color: null },
        { id: 'p2', name: 'Casa', short_name: null, scope: 'personal', color: null },
      ]),
      features: ok([{ id: 's1', project_id: 'p1', name: 'Export', color: '#a5c9ed' }]),
      v_request_progress: ok([
        {
          request_id: 'r1',
          project_id: 'p1',
          number: 3,
          title: 'Export',
          channel: 'teams',
          person: 'Alfredo',
          request_date: '2026-11-20',
          last_position: 10,
        },
      ]),
      v_tasks: ok([
        {
          id: 't1',
          title: 'Export in Excel',
          status: 'in_progress',
          project_id: 'p1',
          project_scope: 'work',
          feature_id: 's1',
          effective_due_date: '2026-12-04',
          is_blocked: false,
          request_id: 'r1',
          request_position: 2,
          source_channel: 'teams',
          source_person: 'Alfredo',
        },
      ]),
    });

    const tree = await service.load(false);

    expect(calls).toContainEqual(['projects', 'eq', 'status', 'active']);
    expect(calls).toContainEqual(['v_tasks', 'in', 'status', ['todo', 'in_progress', 'on_hold']]);
    expect(tree.projects.map((p) => p.shortName)).toEqual(['Fleet', 'Casa']);
    expect(tree.requests[0]).toMatchObject({
      id: 'r1',
      title: 'Export',
      channel: 'teams',
      number: 3,
      lastPosition: 10,
    });
    expect(tree.tasks[0]).toMatchObject({
      id: 't1',
      status: 'in_progress',
      featureId: 's1',
      requestId: 'r1',
      requestPosition: 2,
      source: { channel: 'teams', person: 'Alfredo' },
    });
  });

  it('adds done and cancelled tasks on request, and fails without details', async () => {
    const { service, calls } = setup({
      projects: ok([]),
      features: ok([]),
      v_request_progress: ok([]),
      v_tasks: ok([]),
    });
    await service.load(true);
    expect(calls).toContainEqual([
      'v_tasks',
      'in',
      'status',
      ['todo', 'in_progress', 'on_hold', 'done', 'cancelled'],
    ]);

    TestBed.resetTestingModule();
    const failing = setup({
      projects: ok([]),
      features: { data: null, error: { message: 'secret' } },
      v_request_progress: ok([]),
      v_tasks: ok([]),
    });
    await expect(failing.service.load(false)).rejects.toBeInstanceOf(TasksTreeError);
  });
});
