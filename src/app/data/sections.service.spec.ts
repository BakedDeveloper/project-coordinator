import { TestBed } from '@angular/core/testing';

import { SectionsError, SectionsService } from './sections.service';
import { SUPABASE } from './supabase.client';

interface Result {
  data: unknown;
  error: unknown;
}

/** A fake supabase-js client: one result per table, every call recorded. */
function setup(results: Record<string, Result | Promise<never>>) {
  const calls: [string, string, ...unknown[]][] = [];
  const from = vi.fn((table: string) => {
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'order', 'maybeSingle']) {
      builder[method] = (...args: unknown[]) => {
        calls.push([table, method, ...args]);
        return builder;
      };
    }
    builder['then'] = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(results[table]).then(resolve, reject);
    return builder;
  });
  TestBed.configureTestingModule({
    providers: [SectionsService, { provide: SUPABASE, useValue: { from } }],
  });
  return { service: TestBed.inject(SectionsService), calls };
}

const COUNTS = {
  total: 4,
  done: 1,
  on_hold: 1,
  blocked: 0,
  needs_answer: 0,
  ready: 2,
  done_with_questions: 0,
  done_percent: 25,
};

describe('SectionsService (issue #88, idea 1)', () => {
  it('reads the progress of the project and of its sections, "no section" last', async () => {
    const { service, calls } = setup({
      v_project_progress: { data: { project_id: 'p1', ...COUNTS }, error: null },
      v_section_progress: {
        data: [
          { feature_id: null, feature_name: null, feature_color: null, requests: 0, ...COUNTS },
          {
            feature_id: 'f1',
            feature_name: 'Export',
            feature_color: '#ddeeff',
            requests: 2,
            ...COUNTS,
          },
        ],
        error: null,
      },
    });

    const progress = await service.progress('p1');

    expect(calls).toContainEqual(['v_project_progress', 'eq', 'project_id', 'p1']);
    expect(calls).toContainEqual(['v_section_progress', 'eq', 'project_id', 'p1']);
    expect(progress.project.donePercent).toBe(25);
    expect(progress.sections.map((s) => [s.featureId, s.name, s.color, s.requests])).toEqual([
      ['f1', 'Export', '#ddeeff', 2],
      [null, null, null, 0],
    ]);
  });

  it('reads the tasks of the project with their group, section and request', async () => {
    const { service } = setup({
      v_task_groups: {
        data: [{ id: 't1', progress_group: 'needs_answer', has_open_questions: false }],
        error: null,
      },
      v_tasks: {
        data: [
          {
            id: 't1',
            title: 'Limite',
            feature_id: 'f1',
            request_id: 'r1',
            request_position: 4,
            waiting_on: 'Alfredo',
          },
          // Cancelled: no group, left out.
          { id: 't2', title: 'Annullato', feature_id: null, request_id: null },
        ],
        error: null,
      },
      requests: { data: [{ id: 'r1', title: 'Mail di Alfredo' }], error: null },
    });

    const tasks = await service.tasks('p1');

    expect(tasks.map((t) => [t.id, t.group, t.featureId, t.requestTitle, t.position])).toEqual([
      ['t1', 'needs_answer', 'f1', 'Mail di Alfredo', 4],
    ]);
  });

  it('fails without database details', async () => {
    const { service } = setup({
      v_project_progress: { data: null, error: { message: 'secret detail' } },
      v_section_progress: { data: [], error: null },
      v_task_groups: Promise.reject(new Error('offline')),
      v_tasks: { data: [], error: null },
      requests: { data: [], error: null },
    });

    await expect(service.progress('p1')).rejects.toBeInstanceOf(SectionsError);
    await expect(service.tasks('p1')).rejects.toThrow('Sections read failed');
  });
});
