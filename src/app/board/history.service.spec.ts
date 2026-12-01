import { TestBed } from '@angular/core/testing';

import { TaskService, type TaskPatch } from '../data/task.service';
import { TrashService } from '../data/trash.service';
import { type Step } from './history.model';
import { HistoryService } from './history.service';

/**
 * A fake database: the last change of each task, which every write moves on. A project account
 * changes a task with `touch`.
 */
function setup() {
  const versions = new Map<string, string>();
  let clock = 0;
  const write = (id: string) => versions.set(id, `v${++clock}`);
  const patches: [string, TaskPatch][] = [];
  const tasks = {
    versions: vi.fn((ids: readonly string[]) =>
      Promise.resolve(
        new Map(ids.flatMap((id) => (versions.has(id) ? [[id, versions.get(id)!]] : []))),
      ),
    ),
    patchIfUnchanged: vi.fn((id: string, patch: TaskPatch, version: string) => {
      if (versions.get(id) !== version) {
        return Promise.resolve(false);
      }
      patches.push([id, patch]);
      write(id);
      return Promise.resolve(true);
    }),
  };
  const trash = {
    restore: vi.fn((ids: readonly string[]) => {
      ids.forEach(write);
      return Promise.resolve([...ids]);
    }),
    trash: vi.fn((ids: readonly string[]) => {
      ids.forEach(write);
      return Promise.resolve([...ids]);
    }),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: TaskService, useValue: tasks },
      { provide: TrashService, useValue: trash },
    ],
  });
  return { history: TestBed.inject(HistoryService), tasks, trash, patches, touch: write };
}

const MOVE: Step = {
  kind: 'status',
  items: [
    { id: 'a', title: 'Export', before: 'todo', after: 'in_progress' },
    { id: 'b', title: 'Demo', before: 'on_hold', after: 'in_progress' },
  ],
};

describe('HistoryService (issue #85)', () => {
  it('undoes and redoes a move of several tasks as one step', async () => {
    const { history, patches, touch } = setup();
    touch('a');
    touch('b');
    await history.record(MOVE);
    expect(history.undoLabel()).toBe('sposta 2 task in In corso');
    expect(history.redoLabel()).toBeNull();

    await history.undo();
    expect(patches).toEqual([
      ['a', { status: 'todo' }],
      ['b', { status: 'on_hold' }],
    ]);
    expect(history.notice()).toEqual({
      text: "Annullato. 2 task tornati dov'erano.",
      changed: null,
      action: 'redo',
    });
    expect([...history.touched()]).toEqual(['a', 'b']);
    expect(history.revision()).toBe(1);
    expect(history.undoLabel()).toBeNull();
    expect(history.redoLabel()).toBe('sposta 2 task in In corso');

    await history.redo();
    expect(patches.slice(2)).toEqual([
      ['a', { status: 'in_progress' }],
      ['b', { status: 'in_progress' }],
    ]);
    expect(history.notice()?.text).toBe('Ripetuto: sposta 2 task in In corso.');
    expect(history.undoLabel()).toBe('sposta 2 task in In corso');
  });

  it('leaves alone a task changed after the operation, and says so', async () => {
    const { history, patches, touch } = setup();
    touch('a');
    touch('b');
    await history.record(MOVE);
    touch('b'); // A project account changes it.

    await history.undo();

    expect(patches).toEqual([['a', { status: 'todo' }]]);
    expect(history.notice()).toEqual({
      text: 'Annullato. «Export» è tornato in Da fare.',
      changed: "«Demo» è cambiato nel frattempo: resta com'è.",
      action: 'redo',
    });
    // Redo covers only what undo changed.
    expect(history.redoLabel()).toBe('sposta «Export» in In corso');
  });

  it('drops a step none of whose tasks can go back', async () => {
    const { history, patches, touch } = setup();
    touch('a');
    await history.record({ kind: 'status', items: [MOVE.items[0]] });
    touch('a');

    await history.undo();

    expect(patches).toEqual([]);
    expect(history.notice()?.text).toBe('Niente da annullare.');
    expect(history.notice()?.changed).toContain('«Export»');
    expect(history.undoLabel()).toBeNull();
    expect(history.redoLabel()).toBeNull();
  });

  it('undoes an order by hand, rank by rank', async () => {
    const { history, patches, touch } = setup();
    touch('a');
    await history.record({
      kind: 'order',
      column: 'Da fare',
      items: [{ id: 'a', title: 'Export', before: null, after: 1 }],
    });

    await history.undo();

    expect(patches).toEqual([['a', { manualRank: null }]]);
    expect(history.notice()?.text).toBe("Annullato. Torna l'ordine di prima in Da fare.");
  });

  it('undoes the trash with a restore, and redoes it with the trash', async () => {
    const { history, trash, touch } = setup();
    touch('a');
    await history.record({
      kind: 'trash',
      items: [{ id: 'a', title: 'Export', before: null, after: null }],
    });

    await history.undo();
    expect(trash.restore).toHaveBeenCalledWith(['a']);
    expect(history.notice()?.text).toBe('Annullato. «Export» è tornato dal cestino.');

    await history.redo();
    expect(trash.trash).toHaveBeenCalledWith(['a']);
  });

  it('says a task deleted for good from the trash cannot come back', async () => {
    const { history, trash, touch } = setup();
    touch('a');
    await history.record({
      kind: 'trash',
      items: [{ id: 'gone', title: 'Export', before: null, after: null }],
    });

    await history.undo();

    expect(trash.restore).not.toHaveBeenCalled();
    expect(history.notice()?.text).toBe('Niente da annullare.');
  });

  it('a new operation clears the redo steps; it keeps 50 steps', async () => {
    const { history, touch } = setup();
    touch('a');
    for (let i = 0; i < 51; i++) {
      await history.record({ kind: 'status', items: [MOVE.items[0]] });
    }
    await history.undo();
    expect(history.redoLabel()).not.toBeNull();

    await history.record({ kind: 'status', items: [MOVE.items[0]] });
    expect(history.redoLabel()).toBeNull();

    let undone = 0;
    while (history.undoLabel() !== null) {
      await history.undo();
      undone++;
    }
    expect(undone).toBe(50);
  });

  it('keeps no step when the last changes cannot be read', async () => {
    const { history, tasks } = setup();
    tasks.versions.mockReturnValueOnce(Promise.reject(new Error('offline')));

    await history.record(MOVE);

    expect(history.undoLabel()).toBeNull();
  });

  it('says it failed, without details, and keeps the step', async () => {
    const { history, tasks, touch } = setup();
    touch('a');
    await history.record({ kind: 'status', items: [MOVE.items[0]] });
    tasks.patchIfUnchanged.mockReturnValueOnce(Promise.reject(new Error('secret detail')));

    await history.undo();

    expect(history.notice()).toEqual({
      text: 'Non sono riuscito ad annullare. Riprova.',
      changed: null,
      action: null,
    });
    expect(history.undoLabel()).not.toBeNull();
    expect(history.busy()).toBe(false);
  });
});
