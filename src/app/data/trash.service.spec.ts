import { TestBed } from '@angular/core/testing';

import { SUPABASE } from './supabase.client';
import { TrashError, TrashHasHoursError, TrashService } from './trash.service';

interface Result {
  data?: unknown;
  error: unknown;
  count?: number | null;
}

/**
 * A fake supabase-js client: every query of a table resolves to the next result given for
 * that table; rpc resolves to the next rpc result. Every call is recorded.
 */
function setup(results: Record<string, (Result | Promise<never>)[]>) {
  const calls: [string, ...unknown[]][] = [];
  const next = (key: string) => {
    const queue = results[key] ?? [];
    if (queue.length === 0) {
      throw new Error(`No result for ${key}`);
    }
    return queue.shift()!;
  };
  const builder = (table: string) => {
    const b: Record<string, unknown> = {};
    for (const method of ['select', 'delete', 'in', 'not', 'neq', 'eq', 'order']) {
      b[method] = (...args: unknown[]) => {
        calls.push([method, ...args]);
        return b;
      };
    }
    let result: Result | Promise<never> | null = null;
    b['then'] = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) => {
      result ??= next(table);
      return Promise.resolve(result).then(resolve, reject);
    };
    return b;
  };
  const from = vi.fn((table: string) => {
    calls.push(['from', table]);
    return builder(table);
  });
  const rpc = vi.fn((fn: string, args: unknown) => {
    calls.push(['rpc', fn, args]);
    const result = next('rpc');
    return {
      then: (ok: (r: Result) => unknown, ko: (e: unknown) => unknown) =>
        Promise.resolve(result).then(ok, ko),
    };
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: TrashService, useClass: TrashService },
      { provide: SUPABASE, useValue: { from, rpc } },
    ],
  });
  return { service: TestBed.inject(TrashService), calls, rpc };
}

describe('TrashService', () => {
  it('lists the tasks in the trash, the most recent first, with their project', async () => {
    const { service, calls } = setup({
      tasks: [
        {
          data: [
            {
              id: 't1',
              title: 'Logo vecchio',
              status: 'todo',
              project_id: 'p1',
              trashed_at: '2026-11-30T10:00:00Z',
              projects: { name: 'Sito personale', color: '#C2410C' },
            },
          ],
          error: null,
        },
      ],
    });

    await expect(service.list()).resolves.toEqual([
      {
        id: 't1',
        title: 'Logo vecchio',
        status: 'todo',
        projectId: 'p1',
        projectName: 'Sito personale',
        projectColor: '#C2410C',
        trashedAt: '2026-11-30T10:00:00Z',
      },
    ]);
    expect(calls).toContainEqual(['not', 'trashed_at', 'is', null]);
    expect(calls).toContainEqual(['order', 'trashed_at', { ascending: false }]);
  });

  it('fails to list without database details', async () => {
    const { service } = setup({ tasks: [{ data: null, error: { message: 'secret detail' } }] });

    const error = await service.list().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TrashError);
    expect(String(error)).not.toContain('secret detail');
  });

  it('counts the tasks in the trash, and forgets the number when the read fails', async () => {
    const { service } = setup({
      tasks: [
        { error: null, count: 5 },
        { error: { message: 'down' }, count: null },
      ],
    });

    await service.refreshCount();
    expect(service.count()).toBe(5);
    await service.refreshCount();
    expect(service.count()).toBeNull();
  });

  it('sends tasks to the trash through the database function, then counts again', async () => {
    const { service, rpc } = setup({
      rpc: [{ data: ['t1', 't2'], error: null }],
      tasks: [{ error: null, count: 2 }],
    });

    await expect(service.trash(['t1', 't2', 'gh'])).resolves.toEqual(['t1', 't2']);
    expect(rpc).toHaveBeenCalledWith('trash_tasks', { task_ids: ['t1', 't2', 'gh'] });
    await vi.waitFor(() => expect(service.count()).toBe(2));
  });

  it('asks nothing for no tasks', async () => {
    const { service, rpc } = setup({});

    await expect(service.trash([])).resolves.toEqual([]);
    await expect(service.restore([])).resolves.toEqual([]);
    await expect(service.deleteForever([])).resolves.toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  describe('trashOne', () => {
    it('says when the task stayed because it has logged hours', async () => {
      const { service, calls } = setup({
        rpc: [{ data: [], error: null }],
        tasks: [{ error: null, count: 0 }],
        time_entries: [{ error: null, count: 3 }],
      });

      await expect(service.trashOne('t1')).rejects.toBeInstanceOf(TrashHasHoursError);
      expect(calls).toContainEqual(['eq', 'task_id', 't1']);
    });

    it('fails plainly when nothing moved for another reason, or on a network failure', async () => {
      const stayed = setup({
        rpc: [{ data: [], error: null }],
        tasks: [{ error: null, count: 0 }],
        time_entries: [{ error: null, count: 0 }],
      });
      const error = await stayed.service.trashOne('gh').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TrashError);
      expect(error).not.toBeInstanceOf(TrashHasHoursError);

      TestBed.resetTestingModule();
      const offline = setup({ rpc: [Promise.reject(new Error('offline'))] });
      await expect(offline.service.trashOne('t1')).rejects.toBeInstanceOf(TrashError);
    });
  });

  it('restores tasks through the database function', async () => {
    const { service, rpc } = setup({
      rpc: [{ data: ['t1'], error: null }],
      tasks: [{ error: null, count: 0 }],
    });

    await expect(service.restore(['t1'])).resolves.toEqual(['t1']);
    expect(rpc).toHaveBeenCalledWith('restore_tasks', { task_ids: ['t1'] });
  });

  it('tells which tasks have logged hours', async () => {
    const { service, calls } = setup({
      time_entries: [{ data: [{ task_id: 't2' }, { task_id: 't2' }], error: null }],
    });

    await expect(service.withHours(['t1', 't2'])).resolves.toEqual(new Set(['t2']));
    expect(calls).toContainEqual(['in', 'task_id', ['t1', 't2']]);

    TestBed.resetTestingModule();
    const failing = setup({ time_entries: [{ data: null, error: { message: 'x' } }] });
    await expect(failing.service.withHours(['t1'])).rejects.toBeInstanceOf(TrashError);
  });

  describe('deleteForever', () => {
    it('deletes only tasks in the trash, never a GitHub one', async () => {
      const { service, calls } = setup({
        tasks: [
          { data: [{ id: 't1' }, { id: 't2' }], error: null },
          { error: null, count: 0 },
        ],
      });

      await expect(service.deleteForever(['t1', 't2'])).resolves.toEqual(['t1', 't2']);
      expect(calls).toContainEqual(['delete']);
      expect(calls).toContainEqual(['in', 'id', ['t1', 't2']]);
      expect(calls).toContainEqual(['not', 'trashed_at', 'is', null]);
      expect(calls).toContainEqual(['neq', 'origin', 'github']);
    });

    it('says when a task got hours while in the trash', async () => {
      const { service } = setup({
        tasks: [{ data: null, error: { code: '23503', message: 'secret detail' } }],
      });

      const error = await service.deleteForever(['t1']).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TrashHasHoursError);
      expect(String(error)).not.toContain('secret detail');
    });

    it('fails without database details on an error', async () => {
      const { service } = setup({ tasks: [{ data: null, error: { message: 'secret detail' } }] });

      await expect(service.deleteForever(['t1'])).rejects.toBeInstanceOf(TrashError);
    });
  });
});
