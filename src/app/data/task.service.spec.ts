import { TestBed } from '@angular/core/testing';

import { SUPABASE } from './supabase.client';
import { TaskCreateError, TaskService, TaskUpdateError, type NewTask } from './task.service';

interface Result {
  data: unknown;
  error: unknown;
}

/** A fake supabase-js query builder: records every call, resolves to the given result. */
function setup(result: Result | Promise<never>) {
  const calls: [string, ...unknown[]][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ['update', 'insert', 'delete', 'eq', 'neq', 'in', 'select', 'single']) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder['then'] = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  const from = vi.fn(() => builder);
  TestBed.configureTestingModule({
    providers: [
      { provide: TaskService, useClass: TaskService },
      { provide: SUPABASE, useValue: { from } },
    ],
  });
  return { service: TestBed.inject(TaskService), from, calls };
}

const NEW_TASK: NewTask = {
  projectId: 'p1',
  title: '  Preparare la demo  ',
  status: 'todo',
  impact: 'high',
  nextAction: '   ',
  dueDate: '2026-12-04',
};

describe('TaskService', () => {
  it('updates the status only, of that task, never of a GitHub task', async () => {
    const { service, from, calls } = setup({ data: [{ id: 't1' }], error: null });

    await service.setStatus('t1', 'in_progress');

    expect(from).toHaveBeenCalledWith('tasks');
    expect(calls).toContainEqual(['update', { status: 'in_progress' }]);
    expect(calls).toContainEqual(['eq', 'id', 't1']);
    expect(calls).toContainEqual(['neq', 'origin', 'github']);
  });

  it('fails when no task changed, e.g. a GitHub task', async () => {
    const { service } = setup({ data: [], error: null });

    await expect(service.setStatus('t1', 'done')).rejects.toBeInstanceOf(TaskUpdateError);
  });

  it('fails without database details on an error or a network failure', async () => {
    const withError = setup({ data: null, error: { message: 'secret detail' } });
    await expect(withError.service.setStatus('t1', 'done')).rejects.toThrow('Task update failed');

    TestBed.resetTestingModule();
    const offline = setup(Promise.reject(new Error('offline')));
    await expect(offline.service.setStatus('t1', 'todo')).rejects.toBeInstanceOf(TaskUpdateError);
  });

  describe('create', () => {
    it('inserts only the fields Simone filled in, trimmed, and returns the new id', async () => {
      const { service, from, calls } = setup({ data: { id: 'new' }, error: null });

      await expect(service.create(NEW_TASK)).resolves.toBe('new');

      expect(from).toHaveBeenCalledWith('tasks');
      // No origin, timestamps or last_changed_by: the database sets them.
      expect(calls).toContainEqual([
        'insert',
        {
          project_id: 'p1',
          title: 'Preparare la demo',
          status: 'todo',
          impact: 'high',
          next_action: null,
          due_date: '2026-12-04',
        },
      ]);
    });

    it('refuses an empty title without calling the database', async () => {
      const { service, from } = setup({ data: { id: 'new' }, error: null });

      await expect(service.create({ ...NEW_TASK, title: '  ' })).rejects.toBeInstanceOf(
        TaskCreateError,
      );
      expect(from).not.toHaveBeenCalled();
    });

    it('fails without database details on an error or a network failure', async () => {
      const withError = setup({ data: null, error: { message: 'secret detail' } });
      await expect(withError.service.create(NEW_TASK)).rejects.toThrow('Task create failed');

      TestBed.resetTestingModule();
      const offline = setup(Promise.reject(new Error('offline')));
      await expect(offline.service.create(NEW_TASK)).rejects.toBeInstanceOf(TaskCreateError);
    });
  });

  describe('update', () => {
    it('writes only the edited fields, trimmed', async () => {
      const { service, calls } = setup({ data: [{ id: 't1' }], error: null });

      await service.update('t1', { title: ' Nuovo ', nextAction: '  ', impact: 'low' }, false);

      expect(calls).toContainEqual([
        'update',
        { title: 'Nuovo', next_action: null, impact: 'low' },
      ]);
      expect(calls).toContainEqual(['eq', 'id', 't1']);
    });

    it('writes the three close notes together, blanks as null (issue #68)', async () => {
      const { service, calls } = setup({ data: [{ id: 't1' }], error: null });

      await service.update(
        't1',
        { closeNotes: { request: ' Export ', solution: '  ', openQuestions: 'A?\n\nB?' } },
        false,
      );

      expect(calls).toContainEqual([
        'update',
        { close_request: 'Export', close_solution: null, close_open_questions: 'A?\nB?' },
      ]);
    });

    it('never sends the title of a GitHub task', async () => {
      const { service, calls } = setup({ data: [{ id: 'g1' }], error: null });

      await service.update('g1', { title: 'Altro', description: 'Note' }, true);

      expect(calls).toContainEqual(['update', { description: 'Note' }]);
    });

    it('refuses an empty title and fails when nothing changed', async () => {
      const { service, from } = setup({ data: [], error: null });
      await expect(service.update('t1', { title: ' ' }, false)).rejects.toBeInstanceOf(
        TaskUpdateError,
      );
      expect(from).not.toHaveBeenCalled();
      await expect(service.update('t1', { dueDate: null }, false)).rejects.toBeInstanceOf(
        TaskUpdateError,
      );
    });
  });

  describe('manual order', () => {
    it('gives each task its place, 1 first', async () => {
      const { service, calls } = setup({ data: [{ id: 'x' }], error: null });

      await service.setManualRanks(['b', 'a']);

      expect(calls).toContainEqual(['update', { manual_rank: 1 }]);
      expect(calls).toContainEqual(['eq', 'id', 'b']);
      expect(calls).toContainEqual(['update', { manual_rank: 2 }]);
      expect(calls).toContainEqual(['eq', 'id', 'a']);
    });

    it('gives a task back to the automatic order', async () => {
      const { service, calls } = setup({ data: [{ id: 'a' }], error: null });

      await service.clearManualRank('a');

      expect(calls).toContainEqual(['update', { manual_rank: null }]);
    });

    it('fails when a write fails', async () => {
      const { service } = setup({ data: [], error: null });
      await expect(service.setManualRanks(['a'])).rejects.toBeInstanceOf(TaskUpdateError);
      await expect(service.clearManualRank('a')).rejects.toBeInstanceOf(TaskUpdateError);
    });
  });
  describe('undo and redo (issue #85)', () => {
    it('reads the last change of each task', async () => {
      const { service, calls } = setup({
        data: [{ id: 'a', updated_at: 'v1' }],
        error: null,
      });

      const versions = await service.versions(['a', 'gone']);

      expect(calls).toContainEqual(['select', 'id, updated_at']);
      expect(calls).toContainEqual(['in', 'id', ['a', 'gone']]);
      expect([...versions]).toEqual([['a', 'v1']]);
    });

    it('writes a status only if the task did not change, never of a GitHub task', async () => {
      const { service, calls } = setup({ data: [{ id: 'a' }], error: null });

      await expect(service.patchIfUnchanged('a', { status: 'todo' }, 'v1')).resolves.toBe(true);

      expect(calls).toContainEqual(['update', { status: 'todo' }]);
      expect(calls).toContainEqual(['neq', 'origin', 'github']);
      expect(calls).toContainEqual(['eq', 'id', 'a']);
      expect(calls).toContainEqual(['eq', 'updated_at', 'v1']);
    });

    it('writes a manual rank, and says false when the task changed in the meantime', async () => {
      const { service, calls } = setup({ data: [], error: null });

      await expect(service.patchIfUnchanged('a', { manualRank: null }, 'v1')).resolves.toBe(false);
      expect(calls).toContainEqual(['update', { manual_rank: null }]);
    });

    it('fails without details', async () => {
      const { service } = setup({ data: null, error: { message: 'secret detail' } });
      await expect(service.versions(['a'])).rejects.toBeInstanceOf(TaskUpdateError);
      await expect(service.patchIfUnchanged('a', { status: 'done' }, 'v1')).rejects.toBeInstanceOf(
        TaskUpdateError,
      );
    });
  });
});
