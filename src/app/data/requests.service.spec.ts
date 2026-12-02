import { TestBed } from '@angular/core/testing';

import { RequestsError, RequestsService } from './requests.service';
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
    for (const method of ['select', 'eq', 'in', 'order', 'maybeSingle']) {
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
    providers: [RequestsService, { provide: SUPABASE, useValue: { from } }],
  });
  return { service: TestBed.inject(RequestsService), calls };
}

const COUNTS = {
  total: 6,
  done: 3,
  on_hold: 0,
  blocked: 1,
  needs_answer: 1,
  ready: 1,
  done_with_questions: 1,
  done_percent: 50,
};

describe('RequestsService (issue #88)', () => {
  it('reads the requests of a project with the counts of the database, newest first', async () => {
    const { service, calls } = setup({
      v_request_progress: {
        data: [
          {
            request_id: 'r1',
            project_id: 'p1',
            number: 4,
            last_position: 7,
            title: 'Mail di Alfredo',
            channel: 'email',
            person: 'Alfredo',
            request_date: '2026-11-12',
            ...COUNTS,
          },
          { request_id: null, title: null, channel: 'fax', person: null, request_date: null },
        ],
        error: null,
      },
    });

    const list = await service.listForProject('p1');

    expect(calls).toContainEqual(['v_request_progress', 'eq', 'project_id', 'p1']);
    expect(calls).toContainEqual([
      'v_request_progress',
      'order',
      'request_date',
      { ascending: false, nullsFirst: false },
    ]);
    expect(list).toEqual([
      {
        id: 'r1',
        title: 'Mail di Alfredo',
        channel: 'email',
        person: 'Alfredo',
        date: '2026-11-12',
        lastPosition: 7,
        projectId: 'p1',
        number: 4,
        counts: {
          total: 6,
          done: 3,
          onHold: 0,
          blocked: 1,
          needsAnswer: 1,
          ready: 1,
          doneWithQuestions: 1,
          donePercent: 50,
        },
      },
    ]);
  });

  it('reads one request: its source and every task with its group and section', async () => {
    const { service, calls } = setup({
      requests: { data: { id: 'r1', note: 'link', source_text: 'Ciao Simone…' }, error: null },
      v_task_groups: {
        data: [
          { id: 't1', progress_group: 'done', has_open_questions: true },
          { id: 't2', progress_group: 'ready', has_open_questions: false },
        ],
        error: null,
      },
      v_tasks: {
        data: [
          {
            id: 't1',
            title: 'Export CSV',
            feature_id: 'f1',
            next_action: null,
            waiting_on: null,
            close_solution: 'Rilasciato',
            close_open_questions: 'Fuso orario?',
            source_quote: 'l’export va benissimo',
            completed_at: '2026-11-20T10:00:00Z',
            request_position: 1,
          },
          { id: 't2', title: 'Excel', feature_id: null, next_action: 'Libreria' },
          // Cancelled: no group, left out.
          { id: 't3', title: 'Annullato', feature_id: null },
        ],
        error: null,
      },
      features: { data: [{ id: 'f1', name: 'Export' }], error: null },
    });

    const detail = await service.detail('r1');

    expect(calls).toContainEqual(['v_task_groups', 'eq', 'request_id', 'r1']);
    expect(calls).toContainEqual(['features', 'in', 'id', ['f1']]);
    expect(detail.sourceText).toBe('Ciao Simone…');
    expect(detail.note).toBe('link');
    expect(detail.tasks.map((t) => [t.id, t.group, t.sectionName, t.hasOpenQuestions])).toEqual([
      ['t1', 'done', 'Export', true],
      ['t2', 'ready', null, false],
    ]);
    expect(detail.tasks[0].sourceQuote).toBe('l’export va benissimo');
    expect(detail.tasks.map((t) => t.position)).toEqual([1, null]);
  });

  it('reads the requests of the board cards in one go, by id', async () => {
    const { service, calls } = setup({
      v_request_progress: {
        data: [
          {
            request_id: 'r1',
            project_id: 'p1',
            title: 'Mail',
            channel: null,
            person: null,
            request_date: null,
            ...COUNTS,
          },
        ],
        error: null,
      },
    });

    const summaries = await service.summaries(['r1', 'r1', 'r2']);

    expect(calls).toContainEqual(['v_request_progress', 'in', 'request_id', ['r1', 'r2']]);
    expect(summaries.get('r1')?.counts.done).toBe(3);
    expect(summaries.has('r2')).toBe(false);
    await expect(service.summaries([])).resolves.toEqual(new Map());
  });

  it('fails without database details', async () => {
    const { service } = setup({
      v_request_progress: { data: null, error: { message: 'secret detail' } },
      requests: Promise.reject(new Error('offline')),
      v_task_groups: { data: [], error: null },
      v_tasks: { data: [], error: null },
    });

    await expect(service.listForProject('p1')).rejects.toBeInstanceOf(RequestsError);
    await expect(service.detail('r1')).rejects.toThrow('Requests read failed');
  });
});
