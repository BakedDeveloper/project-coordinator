import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { boardTask } from '../../testing/board-task.fixture';
import type { BoardTask } from '../data/board.service';
import {
  PreferencesService,
  type BoardColumnKey,
  type ColumnGrouping,
  type GroupLevel,
} from '../data/preferences.service';
import { ProjectService } from '../data/project.service';
import { TaskService } from '../data/task.service';
import { TrashService } from '../data/trash.service';
import { CLOCK } from '../shared/clock';
import { BoardColumns } from './board-columns';
import { buildColumns, doneSince, type BoardColumn, type ColumnKey } from './board.model';
import { HiddenDrop } from './hidden-drop';
import { HistoryService } from './history.service';
import { TaskDetailNav } from '../task-detail/task-detail-nav';
import { ProjectPriorityService } from '../data/project-priority.service';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { RequestsService, type RequestSummary } from '../data/requests.service';

// 25 November 2026, 9:00 local time.
const NOW = new Date(2026, 10, 25, 9, 0);

interface Preferences {
  loadBoardColumns: () => Promise<BoardColumnKey[] | null>;
  saveBoardColumns: (columns: readonly BoardColumnKey[]) => Promise<void>;
  loadColumnGrouping?: () => Promise<ColumnGrouping | null>;
  saveColumnGrouping?: (grouping: ColumnGrouping) => Promise<void>;
  loadDoneTodayOnly?: () => Promise<boolean>;
  saveDoneTodayOnly?: (value: boolean) => Promise<void>;
  loadGroupingAll?: () => Promise<GroupLevel[] | null>;
  saveGroupingAll?: (levels: readonly GroupLevel[] | null) => Promise<void>;
}

async function render(
  tasks: BoardTask[],
  setStatus = vi.fn(() => Promise.resolve()),
  preferences: Preferences = {
    loadBoardColumns: vi.fn(() => Promise.resolve(null)),
    saveBoardColumns: vi.fn(() => Promise.resolve()),
  },
  trashOne = vi.fn(() => Promise.resolve()),
  setProjectStatus = vi.fn(() => Promise.resolve()),
  setManualRanks = vi.fn(() => Promise.resolve()),
  clearManualRank = vi.fn(() => Promise.resolve()),
  trash: {
    trash?: (ids: string[]) => Promise<string[]>;
    withHours?: (ids: readonly string[]) => Promise<Set<string>>;
  } = {},
) {
  await TestBed.configureTestingModule({
    imports: [BoardColumns],
    providers: [
      provideRouter([]),
      {
        provide: TaskService,
        useValue: { setStatus, setManualRanks, clearManualRank },
      },
      { provide: TrashService, useValue: { trashOne, ...trash } },
      {
        provide: PreferencesService,
        useValue: {
          loadColumnGrouping: () => Promise.resolve(null),
          saveColumnGrouping: () => Promise.resolve(),
          loadDoneTodayOnly: () => Promise.resolve(false),
          saveDoneTodayOnly: () => Promise.resolve(),
          loadGroupingAll: () => Promise.resolve(null),
          saveGroupingAll: () => Promise.resolve(),
          ...preferences,
        },
      },
      { provide: ProjectService, useValue: { setStatus: setProjectStatus } },
      { provide: CLOCK, useValue: () => NOW },
      { provide: ProjectPriorityService, useValue: { list: () => Promise.resolve([]) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(BoardColumns);
  fixture.componentRef.setInput(
    'columns',
    buildColumns(tasks, { scope: 'all', projectId: null }, doneSince(NOW)),
  );
  fixture.componentRef.setInput('today', '2026-11-25');
  const moved = vi.fn();
  fixture.componentInstance.moved.subscribe(moved);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  document.body.appendChild(element);
  return {
    fixture,
    element,
    setStatus,
    moved,
    preferences,
    trashOne,
    setProjectStatus,
    setManualRanks,
    clearManualRank,
  };
}

/** The board itself, for what the tests drive without the popup (issue #106). */
function boardOf(fixture: { componentInstance: unknown }) {
  return fixture.componentInstance as {
    move(task: BoardTask, to: 'in_progress' | 'on_hold'): Promise<void>;
  };
}

function shownColumns(element: HTMLElement): string[] {
  return [...element.querySelectorAll<HTMLElement>('.column')].map(
    (c) => c.dataset['column'] ?? '',
  );
}

function checkbox(element: HTMLElement, label: string): HTMLInputElement {
  const found = [...element.querySelectorAll('.columns-menu__option')].find(
    (o) => (o.textContent ?? '').trim() === label,
  );
  if (!found) {
    throw new Error(`No column option "${label}"`);
  }
  return found.querySelector('input')!;
}

function column(element: HTMLElement, key: string): string[] {
  return [...element.querySelectorAll(`[data-column="${key}"] .card__title`)].map(
    (e) => e.textContent ?? '',
  );
}

function button(element: HTMLElement, text: string): HTMLButtonElement {
  const found = [...element.querySelectorAll('button')].find((b) =>
    (b.textContent ?? '').trim().startsWith(text),
  );
  if (!found) {
    throw new Error(`No button "${text}"`);
  }
  return found;
}

describe('BoardColumns', () => {
  afterEach(() => document.body.querySelectorAll('app-board-columns').forEach((e) => e.remove()));

  it('shows a suspended project at the top of Sospeso and resumes it', async () => {
    const { fixture, element, moved, setProjectStatus } = await render([
      boardTask({ id: 'h1', title: 'Messo da parte', status: 'on_hold', priorityRank: null }),
    ]);
    fixture.componentRef.setInput('pausedProjects', [
      { id: 'p9', name: 'Casa', scope: 'personal', color: null, openTasks: 3 },
    ]);
    await fixture.whenStable();

    const onHold = element.querySelector('[data-column="on_hold"]')!;
    const entry = onHold.querySelector('app-paused-project')!;
    expect(entry.textContent).toContain('Progetto sospeso · 3 task aperti');
    // The entry comes before the tasks of the column.
    expect(
      entry.compareDocumentPosition(onHold.querySelector('.card__title')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    button(entry as HTMLElement, 'Riprendi').click();
    await fixture.whenStable();

    expect(setProjectStatus).toHaveBeenCalledWith('p9', 'active');
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('shows Fatto as one closed card per project by default, in the column order; not the other columns', async () => {
    const { fixture, element } = await render([
      boardTask({ id: 'a', title: 'A1', projectId: 'pa', projectName: 'Alfa' }),
      boardTask({ id: 'b', title: 'B1', projectId: 'pb', projectName: 'Beta', priorityRank: 2 }),
      boardTask({
        id: 'd1',
        title: 'Fatto B',
        projectId: 'pb',
        projectName: 'Beta',
        status: 'done',
        priorityRank: null,
        completedAt: '2026-11-24T16:00:00Z',
      }),
      boardTask({
        id: 'd2',
        title: 'Fatto A',
        projectId: 'pa',
        projectName: 'Alfa',
        status: 'done',
        priorityRank: null,
        completedAt: '2026-11-23T16:00:00Z',
      }),
      boardTask({
        id: 'd3',
        title: 'Fatto B2',
        projectId: 'pb',
        projectName: 'Beta',
        status: 'done',
        priorityRank: null,
        completedAt: '2026-11-20T16:00:00Z',
      }),
    ]);

    const done = element.querySelector('[data-column="done"]')!;
    const groups = [...done.querySelectorAll('.group')].map((g) =>
      (g.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
    // Beta has the latest completion: its group comes first, with both its tasks.
    expect(groups).toEqual(['Beta 2 task', 'Alfa 1 task']);
    // One closed card per project: its tasks show only when it is opened.
    expect(column(element, 'done')).toEqual([]);
    const beta = done.querySelector<HTMLButtonElement>('.group')!;
    expect(beta.getAttribute('aria-expanded')).toBe('false');
    beta.click();
    await fixture.whenStable();
    expect(beta.getAttribute('aria-expanded')).toBe('true');
    expect(column(element, 'done')).toEqual(['Fatto B', 'Fatto B2']);
    expect(trigger(element, 'done').textContent).toContain('Progetto');

    const todo = element.querySelector('[data-column="todo"]')!;
    expect(todo.querySelector('.group')).toBeNull();
    expect(trigger(element, 'todo').textContent).toContain('Raggruppa');
  });

  it('groups a column on request and saves the choice', async () => {
    const saveColumnGrouping = vi.fn(() => Promise.resolve());
    const { fixture, element } = await render(
      [boardTask({ id: 'a', title: 'A1', projectId: 'pa', projectName: 'Alfa' })],
      undefined,
      {
        loadBoardColumns: () => Promise.resolve(null),
        saveBoardColumns: () => Promise.resolve(),
        loadColumnGrouping: () => Promise.resolve<ColumnGrouping>({}),
        saveColumnGrouping,
      },
    );

    await openGrouping(fixture, element, 'todo');
    expect(levelOptions(element, 'todo')).toEqual(['Progetto', 'Canale', 'Fonte specifica']);
    level(element, 'todo', 'Progetto').click();
    await fixture.whenStable();

    expect(saveColumnGrouping).toHaveBeenCalledWith({ todo: ['project'] });
    expect(trigger(element, 'todo').textContent).toContain('Progetto');
    expect(element.querySelector('[data-column="todo"] .group')?.textContent).toContain('Alfa');
    // The groups start closed: no card until one is opened.
    expect(element.querySelector('[data-column="todo"] .item')).toBeNull();
  });

  it('uses the same grouping in every column when asked, and gives each its own back (issue #103)', async () => {
    const saveGroupingAll = vi.fn(() => Promise.resolve());
    const saveColumnGrouping = vi.fn(() => Promise.resolve());
    const { fixture, element } = await render(
      [
        boardTask({ id: 'a', title: 'A1', projectId: 'pa', projectName: 'Alfa' }),
        boardTask({
          id: 'b',
          title: 'B1',
          status: 'in_progress',
          projectId: 'pa',
          projectName: 'Alfa',
        }),
      ],
      undefined,
      {
        loadBoardColumns: () => Promise.resolve(null),
        saveBoardColumns: () => Promise.resolve(),
        loadColumnGrouping: () => Promise.resolve<ColumnGrouping>({ todo: ['project'] }),
        saveColumnGrouping,
        saveGroupingAll,
      },
    );
    expect(trigger(element, 'todo').textContent).toContain('Progetto');

    // On: every column starts as a plain list.
    await openGrouping(fixture, element, 'todo');
    const all = () =>
      element.querySelector<HTMLInputElement>('[data-column="todo"] .grouping__all input')!;
    all().click();
    await fixture.whenStable();
    expect(saveGroupingAll).toHaveBeenLastCalledWith([]);
    expect(trigger(element, 'todo').textContent).toContain('Raggruppa');

    // A choice in one column applies to all of them.
    level(element, 'todo', 'Fonte specifica').click();
    await fixture.whenStable();
    expect(saveGroupingAll).toHaveBeenLastCalledWith(['source']);
    expect(trigger(element, 'todo').textContent).toContain('Fonte specifica');
    expect(trigger(element, 'in_progress').textContent).toContain('Fonte specifica');
    expect(saveColumnGrouping).not.toHaveBeenCalled();

    // Off: each column has its own grouping again.
    all().click();
    await fixture.whenStable();
    expect(saveGroupingAll).toHaveBeenLastCalledWith(null);
    expect(trigger(element, 'todo').textContent).toContain('Progetto');
    expect(trigger(element, 'in_progress').textContent).toContain('Raggruppa');
  });

  it('stacks the levels: project, then channel, then the cards', async () => {
    const saveColumnGrouping = vi.fn(() => Promise.resolve());
    const { fixture, element } = await render(
      [
        boardTask({
          id: 'a',
          title: 'Export CSV',
          projectId: 'pa',
          projectName: 'Alfa',
          source: { channel: 'email', person: 'Alfredo', date: '2026-04-11', note: null },
        }),
        boardTask({ id: 'b', title: 'Senza', projectId: 'pa', projectName: 'Alfa' }),
      ],
      undefined,
      {
        loadBoardColumns: () => Promise.resolve(null),
        saveBoardColumns: () => Promise.resolve(),
        loadColumnGrouping: () => Promise.resolve<ColumnGrouping>({ todo: ['project'] }),
        saveColumnGrouping,
      },
    );

    await openGrouping(fixture, element, 'todo');
    level(element, 'todo', 'Canale').click();
    await fixture.whenStable();
    expect(saveColumnGrouping).toHaveBeenCalledWith({ todo: ['project', 'channel'] });
    expect(trigger(element, 'todo').textContent).toContain('Progetto › Canale');

    const todo = element.querySelector('[data-column="todo"]')!;
    todo.querySelector<HTMLButtonElement>('.group')!.click();
    await fixture.whenStable();
    expect(headers(todo)).toEqual(['Alfa 2 task', 'Email 1 task', 'Senza canale 1 task']);
    expect(column(element, 'todo')).toEqual([]);

    [...todo.querySelectorAll<HTMLButtonElement>('.group')][1].click();
    await fixture.whenStable();
    expect(column(element, 'todo')).toEqual(['Export CSV']);
  });

  it('does not repeat the project on the cards under its heading (issue #130)', async () => {
    const { fixture, element } = await render(
      [
        boardTask({ id: 'a', title: 'Export CSV', projectId: 'pa', projectName: 'Alfa' }),
        boardTask({ id: 'b', title: 'Fuori', projectId: 'pb', projectName: 'Beta' }),
      ],
      undefined,
      {
        loadBoardColumns: () => Promise.resolve(null),
        saveBoardColumns: () => Promise.resolve(),
        loadColumnGrouping: () => Promise.resolve<ColumnGrouping>({ todo: ['project'] }),
      },
    );
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    const todo = element.querySelector('[data-column="todo"]')!;
    todo.querySelector<HTMLButtonElement>('.group')!.click();
    await fixture.whenStable();
    expect(column(element, 'todo')).toEqual(['Export CSV']);
    expect(todo.querySelector('app-board-card .card__project')).toBeNull();
  });

  it('puts a level first with its up button', async () => {
    const saveColumnGrouping = vi.fn(() => Promise.resolve());
    const { fixture, element } = await render([boardTask({ id: 'a', title: 'A1' })], undefined, {
      loadBoardColumns: () => Promise.resolve(null),
      saveBoardColumns: () => Promise.resolve(),
      loadColumnGrouping: () => Promise.resolve<ColumnGrouping>({ todo: ['project', 'source'] }),
      saveColumnGrouping,
    });

    await openGrouping(fixture, element, 'todo');
    // The ticked levels come first, in their order.
    expect(levelOptions(element, 'todo')).toEqual(['Progetto', 'Fonte specifica', 'Canale']);
    const up = [...element.querySelectorAll<HTMLButtonElement>('.grouping__move')].find((b) =>
      b.textContent?.includes('Sposta Fonte specifica su'),
    )!;
    up.click();
    await fixture.whenStable();
    expect(saveColumnGrouping).toHaveBeenCalledWith({ todo: ['source', 'project'] });
  });

  it('never groups on a project board', async () => {
    const { fixture, element } = await render([
      boardTask({
        id: 'd',
        status: 'done',
        priorityRank: null,
        completedAt: '2026-11-24T16:00:00Z',
      }),
    ]);
    fixture.componentRef.setInput('showProject', false);
    await fixture.whenStable();

    // Fatto is grouped by project by default, which a project board does not offer.
    expect(element.querySelector('.group')).toBeNull();
    await openGrouping(fixture, element, 'done');
    expect(levelOptions(element, 'done')).toEqual(['Canale', 'Fonte specifica']);
  });

  it('moves a card and tells the page', async () => {
    const task = boardTask({ id: 't1', title: 'Preventivo' });
    const { fixture, element, setStatus, moved } = await render([task]);

    await boardOf(fixture).move(task, 'in_progress');
    await fixture.whenStable();

    expect(setStatus).toHaveBeenCalledWith('t1', 'in_progress');
    expect(column(element, 'in_progress')).toEqual(['Preventivo']);
    expect(column(element, 'todo')).toEqual([]);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('moves a card to Sospeso with status on_hold', async () => {
    const task = boardTask({ id: 't1', title: 'Preventivo' });
    const { fixture, element, setStatus } = await render([task]);

    await boardOf(fixture).move(task, 'on_hold');
    await fixture.whenStable();

    expect(setStatus).toHaveBeenCalledWith('t1', 'on_hold');
    expect(column(element, 'on_hold')).toEqual(['Preventivo']);
  });

  it('shows every column but Annullato until a choice is saved', async () => {
    const { fixture, element } = await render([]);

    expect(shownColumns(element)).toEqual(['todo', 'in_progress', 'blocked', 'on_hold', 'done']);
    button(element, 'Colonne').click();
    await fixture.whenStable();
    expect(checkbox(element, 'Annullato').checked).toBe(false);
    expect(checkbox(element, 'Sospeso').checked).toBe(true);
  });

  it('shows the saved columns', async () => {
    const { element } = await render([], undefined, {
      loadBoardColumns: vi.fn(() => Promise.resolve<BoardColumnKey[]>(['todo', 'cancelled'])),
      saveBoardColumns: vi.fn(() => Promise.resolve()),
    });

    expect(shownColumns(element)).toEqual(['todo', 'cancelled']);
  });

  it('saves the choice made in the Colonne menu and keeps one column at least', async () => {
    const saveBoardColumns = vi.fn(() => Promise.resolve());
    const { fixture, element } = await render([], undefined, {
      loadBoardColumns: vi.fn(() => Promise.resolve<BoardColumnKey[]>(['todo', 'done'])),
      saveBoardColumns,
    });

    const trigger = button(element, 'Colonne');
    trigger.click();
    await fixture.whenStable();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    checkbox(element, 'Annullato').click();
    await fixture.whenStable();
    expect(saveBoardColumns).toHaveBeenLastCalledWith(['todo', 'done', 'cancelled']);
    expect(shownColumns(element)).toEqual(['todo', 'done', 'cancelled']);

    checkbox(element, 'Da fare').click();
    checkbox(element, 'Fatto').click();
    await fixture.whenStable();
    expect(shownColumns(element)).toEqual(['cancelled']);
    expect(checkbox(element, 'Annullato').disabled).toBe(true);
  });

  it('says so when the column choice cannot be saved', async () => {
    const { fixture, element } = await render([], undefined, {
      loadBoardColumns: vi.fn(() => Promise.resolve(null)),
      saveBoardColumns: vi.fn(() => Promise.reject(new Error('offline'))),
    });

    button(element, 'Colonne').click();
    await fixture.whenStable();
    checkbox(element, 'Annullato').click();
    await fixture.whenStable();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Non sono riuscito a salvare la scelta delle colonne',
    );
  });

  it('puts the card back and shows a message when the write fails', async () => {
    const task = boardTask({ id: 't1', title: 'Preventivo' });
    const { fixture, element, moved } = await render(
      [task],
      vi.fn(() => Promise.reject(new Error('offline'))),
    );

    await boardOf(fixture).move(task, 'in_progress');
    await fixture.whenStable();

    expect(column(element, 'todo')).toEqual(['Preventivo']);
    expect(column(element, 'in_progress')).toEqual([]);
    expect(element.querySelector('.move-error')?.textContent).toContain(
      'Non sono riuscito a spostare «Preventivo»',
    );
    expect(moved).not.toHaveBeenCalled();
  });

  it('shows the card already moved while the database is written', async () => {
    let finish: () => void = () => undefined;
    const task = boardTask({ id: 't1', title: 'Preventivo' });
    const { fixture, element } = await render(
      [task],
      vi.fn(() => new Promise<void>((resolve) => (finish = resolve))),
    );

    void boardOf(fixture).move(task, 'in_progress');
    fixture.detectChanges();

    expect(column(element, 'in_progress')).toEqual(['Preventivo']);
    expect(element.querySelector('.card__date')?.textContent).toContain('Salvo');
    finish();
    await fixture.whenStable();
  });

  it('offers the popup Su and Giù of its columns, and saves the new order', async () => {
    const { fixture, element, setManualRanks, moved } = await render([
      boardTask({ id: 'a', title: 'Primo', priorityRank: 1 }),
      boardTask({ id: 'b', title: 'Secondo', priorityRank: 2 }),
    ]);
    const board = TestBed.inject(TaskDetailNav).board()!;

    expect(board.place('b')).toEqual({ canUp: true, canDown: false, manual: false });
    board.reorder('b', 'up');
    await fixture.whenStable();

    expect(setManualRanks).toHaveBeenCalledWith(['b', 'a']);
    expect(column(element, 'todo')).toEqual(['Secondo', 'Primo']);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('gives a card ranked by hand back to the automatic order', async () => {
    const { fixture, clearManualRank } = await render([
      boardTask({ id: 'a', title: 'A mano', manualRank: 1 }),
    ]);
    const board = TestBed.inject(TaskDetailNav).board()!;

    expect(board.place('a')?.manual).toBe(true);
    board.resetRank('a');
    await fixture.whenStable();

    expect(clearManualRank).toHaveBeenCalledWith('a');
  });

  it('puts the old order back when the new one cannot be saved', async () => {
    const { fixture, element } = await render(
      [
        boardTask({ id: 'a', title: 'Primo', priorityRank: 1 }),
        boardTask({ id: 'b', title: 'Secondo', priorityRank: 2 }),
      ],
      undefined,
      undefined,
      undefined,
      undefined,
      vi.fn(() => Promise.reject(new Error('offline'))),
    );

    TestBed.inject(TaskDetailNav).board()!.reorder('b', 'up');
    await fixture.whenStable();

    expect(column(element, 'todo')).toEqual(['Primo', 'Secondo']);
    expect(element.querySelector('.move-error')?.textContent).toContain('nuovo ordine');
  });

  it('offers no manual order in a column without priority', async () => {
    await render([boardTask({ id: 'h', title: 'Sospeso', status: 'on_hold', priorityRank: null })]);

    expect(TestBed.inject(TaskDetailNav).board()!.place('h')).toBeNull();
  });
});

function trigger(element: HTMLElement, key: string): HTMLButtonElement {
  return element.querySelector<HTMLButtonElement>(`[data-column="${key}"] .grouping-trigger`)!;
}

async function openGrouping(
  fixture: { whenStable: () => Promise<unknown> },
  element: HTMLElement,
  key: string,
): Promise<void> {
  trigger(element, key).click();
  await fixture.whenStable();
}

function levelOptions(element: HTMLElement, key: string): string[] {
  return [...element.querySelectorAll(`[data-column="${key}"] .grouping__option`)].map(
    (o) => o.textContent?.trim() ?? '',
  );
}

function level(element: HTMLElement, key: string, label: string): HTMLInputElement {
  const option = [
    ...element.querySelectorAll<HTMLLabelElement>(`[data-column="${key}"] .grouping__option`),
  ].find((o) => o.textContent?.trim() === label)!;
  return option.querySelector('input')!;
}

function headers(column: Element): string[] {
  return [...column.querySelectorAll('.group')].map((g) =>
    (g.textContent ?? '').replace(/\s+/g, ' ').trim(),
  );
}

describe('BoardColumns "Solo chiusi oggi" (issue #68)', () => {
  const tasks = () => [
    boardTask({
      id: 'today',
      title: 'Chiuso oggi',
      status: 'done',
      priorityRank: null,
      completedAt: new Date(2026, 10, 25, 8, 0).toISOString(),
    }),
    boardTask({
      id: 'yesterday',
      title: 'Chiuso ieri',
      status: 'done',
      priorityRank: null,
      completedAt: new Date(2026, 10, 24, 16, 0).toISOString(),
    }),
  ];
  const count = (element: HTMLElement) =>
    element.querySelector('[data-column="done"] .column__count')?.textContent?.trim();
  const toggle = (element: HTMLElement) =>
    element.querySelector<HTMLButtonElement>('[data-column="done"] .done-today')!;

  it('shows only the tasks closed today, says how many of all, and saves the choice', async () => {
    const saveDoneTodayOnly = vi.fn(() => Promise.resolve());
    const { fixture, element } = await render(tasks(), undefined, {
      loadBoardColumns: () => Promise.resolve(null),
      saveBoardColumns: () => Promise.resolve(),
      loadColumnGrouping: () => Promise.resolve<ColumnGrouping>({}),
      saveDoneTodayOnly,
    });

    expect(column(element, 'done')).toEqual(['Chiuso oggi', 'Chiuso ieri']);
    expect(count(element)).toBe('2 task');
    expect(toggle(element).getAttribute('aria-pressed')).toBe('false');

    toggle(element).click();
    await fixture.whenStable();

    expect(column(element, 'done')).toEqual(['Chiuso oggi']);
    expect(count(element)).toBe('1 di 2 task');
    expect(toggle(element).getAttribute('aria-pressed')).toBe('true');
    expect(saveDoneTodayOnly).toHaveBeenCalledWith(true);
  });

  it('starts from the saved choice and says when nothing was closed today', async () => {
    const { element } = await render([tasks()[1]], undefined, {
      loadBoardColumns: () => Promise.resolve(null),
      saveBoardColumns: () => Promise.resolve(),
      loadColumnGrouping: () => Promise.resolve<ColumnGrouping>({}),
      loadDoneTodayOnly: () => Promise.resolve(true),
    });

    expect(column(element, 'done')).toEqual([]);
    expect(count(element)).toBe('0 di 1 task');
    expect(element.querySelector('[data-column="done"] .column__empty')?.textContent).toBe(
      'Nessun task chiuso oggi.',
    );
    // The toggle stays, to turn the filter off.
    expect(toggle(element).getAttribute('aria-pressed')).toBe('true');
  });

  it('has the toggle only on Fatto', async () => {
    const { element } = await render([boardTask({ id: 'a', title: 'A' }), ...tasks()]);
    expect(element.querySelectorAll('.done-today')).toHaveLength(1);
  });
});

describe('BoardColumns, selecting several tasks (issue #82)', () => {
  afterEach(() => document.body.querySelectorAll('app-board-columns').forEach((e) => e.remove()));

  const TASKS = () => [
    boardTask({ id: 'a', title: 'A', priorityRank: 1 }),
    boardTask({ id: 'b', title: 'B', priorityRank: 2 }),
    boardTask({ id: 'gh', title: 'GH', priorityRank: 3, fromGithub: true }),
    boardTask({ id: 'c', title: 'C', priorityRank: 4 }),
  ];

  function card(element: HTMLElement, title: string): HTMLButtonElement {
    const found = [...element.querySelectorAll<HTMLButtonElement>('button.card')].find(
      (b) => b.querySelector('.card__title')?.textContent?.trim() === title,
    );
    if (!found) {
      throw new Error(`No card "${title}"`);
    }
    return found;
  }

  async function click(
    fixture: { whenStable: () => Promise<unknown> },
    target: HTMLElement,
    init: MouseEventInit = {},
  ): Promise<void> {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
    await fixture.whenStable();
  }

  const bar = (element: HTMLElement) => element.querySelector<HTMLElement>('app-selection-bar');
  const selected = (element: HTMLElement) =>
    [...element.querySelectorAll('button.card[aria-pressed="true"] .card__title')].map((e) =>
      e.textContent?.trim(),
    );

  async function selectMode(
    fixture: { whenStable: () => Promise<unknown> },
    element: HTMLElement,
  ): Promise<void> {
    await click(fixture, button(element, 'Seleziona'));
  }

  /** The drop event of the CDK, for the parts the board reads. */
  function drop(
    fixture: { componentInstance: unknown },
    from: string,
    to: string,
    previousIndex: number,
    currentIndex: number,
    task: BoardTask,
  ): void {
    const board = fixture.componentInstance as { dropped(event: unknown): void };
    const source = { data: from };
    board.dropped({
      container: from === to ? source : { data: to },
      previousContainer: source,
      previousIndex,
      currentIndex,
      item: { data: task },
    });
  }

  it('turns the selection on and off; outside it the cards open as today', async () => {
    const { fixture, element } = await render(TASKS());
    expect(bar(element)).toBeNull();
    expect(element.querySelector('.card__check')).toBeNull();

    await selectMode(fixture, element);
    expect(button(element, 'Seleziona').getAttribute('aria-pressed')).toBe('true');
    expect(element.querySelectorAll('.card__check')).toHaveLength(4);

    await click(fixture, card(element, 'A'));
    expect(selected(element)).toEqual(['A']);
    // A click in the selection mode selects: the detail does not open.
    expect(TestBed.inject(TaskDetailNav).taskId()).toBeNull();
    expect(bar(element)!.textContent).toContain('1 selezionato');

    await click(fixture, button(bar(element)!, 'Fine'));
    expect(bar(element)).toBeNull();
    expect(selected(element)).toEqual([]);
  });

  it('selects a range with Shift, and a whole column; Esc ends the mode', async () => {
    const { fixture, element } = await render(TASKS());
    await selectMode(fixture, element);

    await click(fixture, card(element, 'A'));
    await click(fixture, card(element, 'GH'), { shiftKey: true });
    expect(selected(element)).toEqual(['A', 'B', 'GH']);

    await click(fixture, button(bar(element)!, 'Seleziona la colonna'));
    expect(selected(element)).toEqual(['A', 'B', 'GH', 'C']);
    expect(bar(element)!.textContent).toContain('4 selezionati');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(bar(element)).toBeNull();
  });

  it('moves the selection to a column and says which GitHub tasks stayed', async () => {
    const { fixture, element, setStatus, moved } = await render(TASKS());
    await selectMode(fixture, element);
    await click(fixture, card(element, 'A'));
    await click(fixture, card(element, 'GH'));
    await click(fixture, card(element, 'C'));

    await click(fixture, button(bar(element)!, 'Sposta in'));
    const menu = bar(element)!.querySelector<HTMLElement>('#selection-move-menu')!;
    expect(menu.textContent).toContain('Sposta 3 task in');
    expect(button(menu, 'Da fare').textContent).toContain('qui ora');
    await click(fixture, button(menu, 'In corso'));

    expect(setStatus.mock.calls).toEqual([
      ['a', 'in_progress'],
      ['c', 'in_progress'],
    ]);
    expect(column(element, 'in_progress')).toEqual(['A', 'C']);
    expect(column(element, 'todo')).toEqual(['B', 'GH']);
    expect(bar(element)!.querySelector('[role="status"]')!.textContent).toContain(
      '1 task di GitHub resta',
    );
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('puts the selection at the top of its column, in its order, GitHub tasks too', async () => {
    const { fixture, element, setManualRanks } = await render(TASKS());
    await selectMode(fixture, element);
    await click(fixture, card(element, 'GH'));
    await click(fixture, card(element, 'C'));

    await click(fixture, button(bar(element)!, 'Sposta in'));
    const menu = bar(element)!.querySelector<HTMLElement>('#selection-move-menu')!;
    expect(menu.textContent).toContain('Ordine in Da fare');
    await click(fixture, button(menu, 'In cima'));

    expect(setManualRanks).toHaveBeenCalledWith(['gh', 'c', 'a', 'b']);
    expect(column(element, 'todo')).toEqual(['GH', 'C', 'A', 'B']);
  });

  it('drags the selection within a column, keeping its order', async () => {
    const { fixture, element, setManualRanks } = await render(TASKS());
    await selectMode(fixture, element);
    await click(fixture, card(element, 'A'));
    await click(fixture, card(element, 'C'));

    // C (index 3) dropped between A and B: A joins it there, before it, as it was.
    drop(fixture, 'todo', 'todo', 3, 1, TASKS()[3]);
    await fixture.whenStable();

    expect(setManualRanks).toHaveBeenCalledWith(['a', 'c', 'b', 'gh']);
  });

  it('drags the selection to another column: every selected task moves', async () => {
    const { fixture, element, setStatus } = await render(TASKS());
    await selectMode(fixture, element);
    await click(fixture, card(element, 'A'));
    await click(fixture, card(element, 'B'));

    drop(fixture, 'todo', 'done', 0, 0, TASKS()[0]);
    await fixture.whenStable();

    expect(setStatus.mock.calls).toEqual([
      ['a', 'done'],
      ['b', 'done'],
    ]);
  });

  it('sends the selection to the trash after a confirmation that counts what stays', async () => {
    const trash = vi.fn((ids: string[]) => Promise.resolve(ids));
    const withHours = vi.fn(() => Promise.resolve(new Set(['b'])));
    const { fixture, element, moved } = await render(
      TASKS(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { trash, withHours },
    );
    await selectMode(fixture, element);
    await click(fixture, button(bar(element)!, 'Seleziona la colonna'));

    await click(fixture, button(bar(element)!, 'Elimina'));
    await fixture.whenStable();
    expect(withHours).toHaveBeenCalledWith(['a', 'b', 'c']);
    const dialog = element.querySelector<HTMLElement>('app-confirm-dialog dialog')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.textContent).toContain('Mettere 2 task nel cestino?');
    expect(dialog.textContent).toContain('1 task di GitHub resta');
    expect(dialog.textContent).toContain('1 task con ore registrate resta');
    expect(trash).not.toHaveBeenCalled();

    await click(fixture, button(dialog, 'Metti nel cestino'));

    expect(trash).toHaveBeenCalledWith(['a', 'c']);
    expect(column(element, 'todo')).toEqual(['B', 'GH']);
    expect(moved).toHaveBeenCalledTimes(1);
    expect(bar(element)!.textContent).toContain('2 selezionati');
  });

  it('does not ask when none of the selection can go to the trash', async () => {
    const withHours = vi.fn(() => Promise.resolve(new Set<string>()));
    const { fixture, element } = await render(
      TASKS(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { withHours },
    );
    await selectMode(fixture, element);
    await click(fixture, card(element, 'GH'));

    await click(fixture, button(bar(element)!, 'Elimina'));
    await fixture.whenStable();

    expect(element.querySelector('app-confirm-dialog dialog')!.hasAttribute('open')).toBe(false);
    expect(bar(element)!.textContent).toContain('Nessuno può andare nel cestino. 1 task di GitHub');
  });
});

describe('BoardColumns, undo and redo (issue #85)', () => {
  afterEach(() => document.body.querySelectorAll('app-board-columns').forEach((e) => e.remove()));

  const TASKS = () => [
    boardTask({ id: 'a', title: 'A', priorityRank: 1 }),
    boardTask({ id: 'b', title: 'B', priorityRank: 2, manualRank: 1 }),
  ];

  /** The protected parts of the board these tests drive. */
  interface Board {
    move(task: BoardTask, to: 'in_progress'): Promise<void>;
    reorder(column: BoardColumn, from: number, to: number): Promise<void>;
  }

  it('shows the arrows next to "Seleziona"', async () => {
    const { element } = await render(TASKS());
    const tools = element.querySelector('.board-tools')!;
    expect(tools.querySelector('app-history-buttons')).not.toBeNull();
    expect(tools.textContent).toContain('Annulla');
    expect(tools.textContent).toContain('Ripeti');
  });

  it('keeps a move and an order by hand for undo', async () => {
    const { fixture } = await render(TASKS());
    const record = vi.spyOn(TestBed.inject(HistoryService), 'record').mockResolvedValue();
    const board = fixture.componentInstance as unknown as Board;

    await board.move(TASKS()[0], 'in_progress');
    expect(record).toHaveBeenLastCalledWith({
      kind: 'status',
      items: [{ id: 'a', title: 'A', before: 'todo', after: 'in_progress' }],
    });

    await board.reorder({ key: 'todo', label: 'Da fare', tasks: TASKS() } as BoardColumn, 1, 0);
    // B already had rank 1: only A changes, from the automatic order to 2.
    expect(record).toHaveBeenLastCalledWith({
      kind: 'order',
      column: 'Da fare',
      items: [{ id: 'a', title: 'A', before: null, after: 2 }],
    });

    // The trash of one task is in the detail popup now (issue #106): see task-detail.spec.ts.
  });

  it('keeps a move of several tasks as one step, without the ones that failed', async () => {
    // A goes, B fails.
    const setStatus = vi.fn(() => Promise.resolve());
    setStatus.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline'));
    const { fixture } = await render(TASKS(), setStatus);
    const record = vi.spyOn(TestBed.inject(HistoryService), 'record').mockResolvedValue();
    const board = fixture.componentInstance as unknown as {
      moveMany(tasks: BoardTask[], to: 'done'): Promise<void>;
    };

    await board.moveMany(TASKS(), 'done');

    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith({
      kind: 'status',
      items: [{ id: 'a', title: 'A', before: 'todo', after: 'done' }],
    });
  });

  it('keeps nothing when the write fails', async () => {
    const setStatus = vi.fn(() => Promise.reject(new Error('offline')));
    const { fixture } = await render(TASKS(), setStatus);
    const record = vi.spyOn(TestBed.inject(HistoryService), 'record').mockResolvedValue();

    await (fixture.componentInstance as unknown as Board).move(TASKS()[0], 'in_progress');

    expect(record).not.toHaveBeenCalled();
  });

  it('loads again after an undo or a redo', async () => {
    const { fixture, moved } = await render(TASKS());

    TestBed.inject(HistoryService).revision.update((r) => r + 1);
    await fixture.whenStable();

    expect(moved).toHaveBeenCalledTimes(1);
  });
});

describe('BoardColumns, the request of the cards (issue #88)', () => {
  afterEach(() => document.body.querySelectorAll('app-board-columns').forEach((e) => e.remove()));

  const SUMMARY: RequestSummary = {
    id: 'r1',
    title: 'Mail di Alfredo',
    channel: 'email',
    person: 'Alfredo',
    date: '2026-11-12',
    lastPosition: 2,
    projectId: 'p1',
    number: 3,
    counts: {
      total: 2,
      done: 1,
      onHold: 0,
      blocked: 0,
      needsAnswer: 0,
      ready: 1,
      doneWithQuestions: 0,
      donePercent: 50,
    },
  };

  it('reads the requests of the cards once and numbers their tasks', async () => {
    const summaries = vi.fn(() => Promise.resolve(new Map([['r1', SUMMARY]])));
    TestBed.overrideProvider(RequestsService, {
      useValue: { summaries, detail: vi.fn(() => new Promise(() => undefined)) },
    });
    const { fixture, element } = await render([
      boardTask({ id: 'a', title: 'A', priorityRank: 1, requestId: 'r1', requestPosition: 2 }),
      boardTask({ id: 'b', title: 'B', priorityRank: 2, requestId: 'r1', requestPosition: 1 }),
      boardTask({ id: 'c', title: 'C', priorityRank: 3 }),
    ]);
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(summaries).toHaveBeenCalledWith(['r1']);
    const cards = [...element.querySelectorAll('button.card')].map((c) =>
      c.textContent!.replace(/\s+/g, ' '),
    );
    expect(cards[0]).toContain('task 2 di 2: A');
    expect(cards[0]).toContain('Richiesta: Mail di Alfredo');
    expect(cards[1]).toContain('task 1 di 2: B');
    expect(cards[2]).not.toContain('Richiesta');
  });

  it('heads a group by source with the request title and the ring of the whole request', async () => {
    TestBed.overrideProvider(RequestsService, {
      useValue: {
        summaries: () => Promise.resolve(new Map([['r1', SUMMARY]])),
        detail: () => new Promise(() => undefined),
      },
    });
    const { fixture, element } = await render(
      [
        boardTask({ id: 'a', title: 'A', priorityRank: 1, requestId: 'r1', requestPosition: 2 }),
        boardTask({ id: 'c', title: 'C', priorityRank: 2 }),
      ],
      undefined,
      {
        loadBoardColumns: vi.fn(() => Promise.resolve(null)),
        saveBoardColumns: vi.fn(() => Promise.resolve()),
        loadColumnGrouping: () => Promise.resolve({ todo: ['source'] }),
      },
    );
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    const headers = [
      ...element.querySelectorAll('[data-column="todo"] app-group-header button.group'),
    ].map((b) => b.textContent!.replace(/\s+/g, ' ').trim());
    expect(headers[0]).toContain('Mail di Alfredo');
    expect(headers[0]).toContain('Email · Alfredo · 12 nov');
    expect(headers[0]).toContain('1 task qui');
    const ring = element.querySelector('[data-column="todo"] app-group-header app-request-ring')!;
    expect(ring.querySelector('.ring')!.textContent!.trim()).toBe('1/2');
    expect(ring.querySelector('.visually-hidden')!.textContent).toBe(
      'R3: 1 di 2 fatti, ne manca 1',
    );
    expect(headers[1]).toBe('Senza fonte 1 task');

    // Under its request the card does not repeat it (issue #110); the button next to the
    // heading opens the request popup.
    const heading = element.querySelector<HTMLButtonElement>(
      '[data-column="todo"] app-group-header button.group',
    )!;
    if (heading.getAttribute('aria-expanded') !== 'true') {
      heading.click();
      await fixture.whenStable();
    }
    const card = element.querySelector('[data-column="todo"] button.card')!;
    expect(card.querySelector('.card__request')).toBeNull();
    const open = vi
      .spyOn(TestBed.inject(RequestDetailNav), 'open')
      .mockImplementation(() => undefined);
    const actions = element.querySelector<HTMLButtonElement>(
      '[data-column="todo"] app-group-header app-request-actions button.actions',
    )!;
    actions.click();
    await fixture.whenStable();
    Array.from(element.querySelectorAll<HTMLButtonElement>('app-request-actions .menu__item'))
      .find((b) => b.textContent?.trim() === 'Apri la richiesta')!
      .click();
    expect(open).toHaveBeenCalledWith('r1', actions);
  });

  it('opens the detail of a card through the address, and loads again after a change there', async () => {
    const { fixture, element, moved } = await render([
      boardTask({ id: 'a', title: 'A', priorityRank: 1 }),
    ]);
    const nav = TestBed.inject(TaskDetailNav);
    const open = vi.spyOn(nav, 'open').mockImplementation(() => undefined);
    const card = element.querySelector<HTMLButtonElement>('button.card')!;

    card.click();
    expect(open).toHaveBeenCalledWith('a', card);

    nav.changed();
    await fixture.whenStable();
    expect(moved).toHaveBeenCalledTimes(1);
  });
});

describe('BoardColumns, the order of the projects (issue #70)', () => {
  afterEach(() => document.body.querySelectorAll('app-board-columns').forEach((e) => e.remove()));

  it('offers "Ordine progetti" on the shared board only', async () => {
    const shared = await render([boardTask({ id: 'a', title: 'A', priorityRank: 1 })]);
    expect(shared.element.querySelector('.board-tools app-project-order')).not.toBeNull();

    shared.fixture.componentRef.setInput('showProject', false);
    await shared.fixture.whenStable();
    expect(shared.element.querySelector('.board-tools app-project-order')).toBeNull();
  });
});

describe('BoardColumns, the hidden columns while dragging (issue #120)', () => {
  it('offers a box for each hidden column but Bloccato, and a drop there moves the task', async () => {
    const task = boardTask({ id: 't1', title: 'Preventivo' });
    const setStatus = vi.fn(() => Promise.resolve());
    const { fixture, element } = await render([task], setStatus, {
      loadBoardColumns: vi.fn(() => Promise.resolve<ColumnKey[]>(['todo', 'in_progress'])),
      saveBoardColumns: vi.fn(() => Promise.resolve()),
    });
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    const strip = element.querySelector('app-hidden-drop .strip')!;
    expect(strip.classList).not.toContain('strip--on');
    expect([...strip.querySelectorAll('.zone')].map((z) => z.textContent?.trim())).toEqual([
      'Sospeso',
      'Fatto',
      'Annullato',
    ]);

    const hidden = fixture.debugElement.query(By.directive(HiddenDrop))
      .componentInstance as HiddenDrop;
    hidden.dropped.emit({
      container: { data: 'done' },
      previousContainer: { data: 'todo' },
      previousIndex: 0,
      currentIndex: 0,
      item: { data: task },
    } as never);
    await fixture.whenStable();

    expect(setStatus).toHaveBeenCalledWith('t1', 'done');
  });

  it('has no strip when every column is on screen', async () => {
    const { element } = await render([boardTask({ id: 't1' })], undefined, {
      loadBoardColumns: vi.fn(() =>
        Promise.resolve<ColumnKey[]>([
          'todo',
          'in_progress',
          'blocked',
          'on_hold',
          'done',
          'cancelled',
        ]),
      ),
      saveBoardColumns: vi.fn(() => Promise.resolve()),
    });
    expect(element.querySelector('app-hidden-drop')).toBeNull();
  });
});

describe('BoardColumns, moving the tasks of a request at once (issue #136)', () => {
  afterEach(() => document.body.querySelectorAll('app-board-columns').forEach((e) => e.remove()));

  const SUMMARY: RequestSummary = {
    id: 'r1',
    title: 'Lista di Marco',
    channel: 'teams',
    person: 'Marco',
    date: '2026-11-12',
    lastPosition: 4,
    projectId: 'p1',
    number: 13,
    counts: {
      total: 4,
      done: 0,
      onHold: 0,
      blocked: 0,
      needsAnswer: 0,
      ready: 4,
      doneWithQuestions: 0,
      donePercent: 0,
    },
  };

  async function renderRequest(setStatus = vi.fn(() => Promise.resolve())) {
    TestBed.overrideProvider(RequestsService, {
      useValue: {
        summaries: () => Promise.resolve(new Map([['r1', SUMMARY]])),
        detail: () => new Promise(() => undefined),
      },
    });
    const result = await render(
      [
        boardTask({ id: 'a', title: 'A', priorityRank: 1, requestId: 'r1', requestPosition: 1 }),
        boardTask({ id: 'b', title: 'B', priorityRank: 2, requestId: 'r1', requestPosition: 2 }),
        boardTask({
          id: 'g',
          title: 'G',
          priorityRank: 3,
          requestId: 'r1',
          requestPosition: 3,
          fromGithub: true,
        }),
        boardTask({
          id: 'p',
          title: 'P',
          status: 'in_progress',
          priorityRank: 4,
          requestId: 'r1',
          requestPosition: 4,
        }),
        boardTask({ id: 'c', title: 'C', priorityRank: 5 }),
      ],
      setStatus,
      {
        loadBoardColumns: vi.fn(() => Promise.resolve(null)),
        saveBoardColumns: vi.fn(() => Promise.resolve()),
        loadColumnGrouping: () => Promise.resolve({ todo: ['source'] }),
      },
    );
    await new Promise((resolve) => setTimeout(resolve));
    await result.fixture.whenStable();
    return result;
  }

  const notice = (element: HTMLElement) =>
    element.querySelector('[role="status"].move-error')?.textContent?.replace(/\s+/g, ' ').trim();

  it('moves the request’s tasks of the column from its ⋮ menu, as one step', async () => {
    const { fixture, element, setStatus, moved } = await renderRequest();
    const record = vi.spyOn(TestBed.inject(HistoryService), 'record').mockResolvedValue();

    element
      .querySelector<HTMLButtonElement>('[data-column="todo"] app-request-actions button.actions')!
      .click();
    await fixture.whenStable();
    expect(element.querySelector('.menu__label')?.textContent?.trim()).toBe(
      'Sposta i 3 task qui in:',
    );
    const targets = [...element.querySelectorAll<HTMLButtonElement>('.menu__item')].map((b) =>
      b.textContent?.trim(),
    );
    expect(targets).toEqual([
      'Apri la richiesta',
      'Mostra i suoi task nel Lavoro',
      'In corso',
      'Sospeso',
      'Fatto',
      'Annullato',
    ]);

    [...element.querySelectorAll<HTMLButtonElement>('.menu__item')]
      .find((b) => b.textContent?.trim() === 'In corso')!
      .click();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    // Only the tasks of the request in Da fare; the GitHub one and P (already in corso) stay.
    expect(setStatus.mock.calls).toEqual([
      ['a', 'in_progress'],
      ['b', 'in_progress'],
    ]);
    expect(moved).toHaveBeenCalled();
    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith({
      kind: 'status',
      items: [
        { id: 'a', title: 'A', before: 'todo', after: 'in_progress' },
        { id: 'b', title: 'B', before: 'todo', after: 'in_progress' },
      ],
    });
    expect(notice(element)).toBe(
      '2 task spostati in In corso. 1 task di GitHub resta dov’è: il suo stato lo decide GitHub. Chiudi',
    );
  });

  it('counts only the tasks saved when a write fails', async () => {
    const setStatus = vi.fn(() => Promise.resolve());
    setStatus.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline'));
    const { fixture, element } = await renderRequest(setStatus);

    element
      .querySelector<HTMLButtonElement>('[data-column="todo"] app-request-actions button.actions')!
      .click();
    await fixture.whenStable();
    [...element.querySelectorAll<HTMLButtonElement>('.menu__item')]
      .find((b) => b.textContent?.trim() === 'Fatto')!
      .click();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(notice(element)).toBe(
      '1 task spostato in Fatto. 1 task di GitHub resta dov’è: il suo stato lo decide GitHub. Chiudi',
    );
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Riprova');
  });

  it('moves them by dropping the request heading on another column', async () => {
    const { fixture, setStatus } = await renderRequest();
    const board = fixture.componentInstance as unknown as { dropped(event: unknown): void };
    const tasks = buildColumns(
      [
        boardTask({ id: 'a', title: 'A', requestId: 'r1' }),
        boardTask({ id: 'b', title: 'B', requestId: 'r1' }),
      ],
      { scope: 'all', projectId: null },
      doneSince(NOW),
    )[0].tasks;

    board.dropped({
      container: { data: 'done' },
      previousContainer: { data: 'todo' },
      previousIndex: 0,
      currentIndex: 0,
      item: { data: { kind: 'request', requestId: 'r1', tasks } },
    });
    await new Promise((resolve) => setTimeout(resolve));
    expect(setStatus.mock.calls).toEqual([
      ['a', 'done'],
      ['b', 'done'],
    ]);

    // Back in its own column, or onto Bloccato, nothing moves.
    setStatus.mockClear();
    board.dropped({
      container: { data: 'blocked' },
      previousContainer: { data: 'todo' },
      previousIndex: 0,
      currentIndex: 0,
      item: { data: { kind: 'request', requestId: 'r1', tasks } },
    });
    expect(setStatus).not.toHaveBeenCalled();
  });

  it('makes the request heading draggable, and not the other headings', async () => {
    const { element } = await renderRequest();
    const drags = [...element.querySelectorAll('[data-column="todo"] .group-drag')];
    expect(drags).toHaveLength(2);
    expect(drags[0].classList.contains('cdk-drag-disabled')).toBe(false);
    expect(drags[1].classList.contains('cdk-drag-disabled')).toBe(true);
  });
});
