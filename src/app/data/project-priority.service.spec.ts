import { TestBed } from '@angular/core/testing';

import { ProjectPriorityError, ProjectPriorityService } from './project-priority.service';
import { SUPABASE } from './supabase.client';

interface Result {
  data: unknown;
  error: unknown;
}

function setup(projects: Result, rpcResults: Record<string, Result | Promise<never>> = {}) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'order']) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder['then'] = (resolve: (r: Result) => unknown) => Promise.resolve(projects).then(resolve);
  const rpc = vi.fn((fn: string) => ({
    then: (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(rpcResults[fn] ?? { data: null, error: null }).then(resolve, reject),
  }));
  TestBed.configureTestingModule({
    providers: [
      ProjectPriorityService,
      { provide: SUPABASE, useValue: { from: () => builder, rpc } },
    ],
  });
  return { service: TestBed.inject(ProjectPriorityService), calls, rpc };
}

describe('ProjectPriorityService (issue #70)', () => {
  it('lists the active projects in their order, in focus only on today in Rome', async () => {
    const { service, calls } = setup(
      {
        data: [
          {
            id: 'a',
            name: 'Fleet',
            color: '#2f5f93',
            priority_position: 1,
            focus_on: '2026-12-02',
          },
          { id: 'b', name: 'Casa', color: null, priority_position: null, focus_on: '2026-12-01' },
        ],
        error: null,
      },
      { today_rome: { data: '2026-12-02', error: null } },
    );

    const list = await service.list();

    expect(calls).toContainEqual(['eq', 'status', 'active']);
    expect(calls).toContainEqual([
      'order',
      'priority_position',
      { ascending: true, nullsFirst: false },
    ]);
    expect(list).toEqual([
      { id: 'a', name: 'Fleet', color: '#2f5f93', position: 1, focusToday: true },
      { id: 'b', name: 'Casa', color: null, position: null, focusToday: false },
    ]);
  });

  it('saves the order and the focus through the database functions', async () => {
    const { service, rpc } = setup({ data: [], error: null });

    await service.setOrder(['b', 'a']);
    await service.setFocus('a', true);

    expect(rpc).toHaveBeenCalledWith('set_project_order', { project_ids: ['b', 'a'] });
    expect(rpc).toHaveBeenCalledWith('set_project_focus', { project_id: 'a', focused: true });
  });

  it('fails without database details', async () => {
    const { service } = setup(
      { data: null, error: { message: 'secret' } },
      {
        set_project_order: { data: null, error: { message: 'secret' } },
        set_project_focus: Promise.reject(new Error('offline')),
      },
    );

    await expect(service.list()).rejects.toBeInstanceOf(ProjectPriorityError);
    await expect(service.setOrder(['a'])).rejects.toThrow('Project priority failed');
    await expect(service.setFocus('a', false)).rejects.toBeInstanceOf(ProjectPriorityError);
  });
});
