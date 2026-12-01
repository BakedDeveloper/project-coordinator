import { TestBed } from '@angular/core/testing';

import { PreferencesService } from '../data/preferences.service';
import type { TaskFilters } from '../data/task-filters';
import { FiltersStore } from './filters.store';

function setup(
  load: () => Promise<TaskFilters>,
  save: (f: TaskFilters) => Promise<void> = vi.fn(() => Promise.resolve()),
) {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: PreferencesService,
        useValue: { loadTaskFilters: vi.fn(load), saveTaskFilters: save },
      },
    ],
  });
  return { store: TestBed.inject(FiltersStore), save, prefs: TestBed.inject(PreferencesService) };
}

describe('FiltersStore', () => {
  it('restores the saved filters, reading them once', async () => {
    const { store, prefs } = setup(() => Promise.resolve({ due: 'today' }));
    await store.load();
    await store.load();
    expect(store.filters()).toEqual({ due: 'today' });
    expect(prefs.loadTaskFilters).toHaveBeenCalledTimes(1);
  });

  it('shows everything when the saved filters cannot be read', async () => {
    const { store } = setup(() => Promise.reject(new Error('x')));
    await store.load();
    expect(store.filters()).toEqual({});
  });

  it('saves every change; the last one is the one stored', async () => {
    const stored: TaskFilters[] = [];
    const save = vi.fn((f: TaskFilters) => {
      stored.push(f);
      return Promise.resolve();
    });
    const { store } = setup(() => Promise.resolve({}), save);
    await store.load();
    store.set({ scope: 'work' });
    store.set({ scope: 'work', due: 'week' });
    await store.settled();
    expect(store.filters()).toEqual({ scope: 'work', due: 'week' });
    expect(stored.at(-1)).toEqual({ scope: 'work', due: 'week' });
  });

  it('keeps a change made before the saved filters arrive', async () => {
    let resolve!: (f: TaskFilters) => void;
    const { store } = setup(() => new Promise((r) => (resolve = r)));
    const loading = store.load();
    store.set({ due: 'overdue' });
    resolve({ scope: 'personal' });
    await loading;
    expect(store.filters()).toEqual({ due: 'overdue' });
  });

  it('says when a change could not be saved, and keeps it', async () => {
    const { store } = setup(
      () => Promise.resolve({}),
      vi.fn(() => Promise.reject(new Error('secret'))),
    );
    store.set({ noSource: true });
    await store.settled();
    expect(store.filters()).toEqual({ noSource: true });
    expect(store.error()).toBe(
      'Non sono riuscito a salvare i filtri. Restano attivi fino alla prossima apertura.',
    );
  });
});
