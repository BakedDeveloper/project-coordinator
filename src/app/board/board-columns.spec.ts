import { TestBed } from '@angular/core/testing';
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
import { TrashHasHoursError, TrashService } from '../data/trash.service';
import { TaskDetailService, type TaskDetail } from '../data/task-detail.service';
import { CLOCK } from '../shared/clock';
import { BoardColumns } from './board-columns';
import { buildColumns, doneSince, type BoardColumn } from './board.model';
import { HistoryService } from './history.service';
import { ProjectPriorityService } from '../data/project-priority.service';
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
      {
        provide: TaskDetailService,
        useValue: {
          load: (id: string) => {
            const task = tasks.find((x) => x.id === id);
            return Promise.resolve(task ? detailOf(task) : null);
          },
        },
      },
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

/** The details the popup reads, made from the card. */
function detailOf(task: BoardTask): TaskDetail {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    projectId: task.projectId,
    projectName: task.projectName,
    fromGithub: task.fromGithub,
    nextAction: task.nextAction,
    description: null,
    impact: 'medium',
    dueDate: null,
    effectiveDueDate: task.effectiveDueDate,
    checkpointName: task.checkpointName,
    blockedBy: [],
    blocks: [],
    waiting: [],
    hours: 0,
    source: task.source,
    closeNotes: task.closeNotes,
    requestId: task.requestId,
    sourceQuote: null,
  };
}

/** Clicks the card with that title and waits for its popup to read the details. */
async function openCard(
  fixture: { whenStable: () => Promise<unknown> },
  element: HTMLElement,
  title: string,
): Promise<HTMLButtonElement> {
  const card = [...element.querySelectorAll<HTMLButtonElement>('button.card')].find(
    (b) => b.querySelector('.card__title')?.textContent?.trim() === title,
  );
  if (!card) {
    throw new Error(`No card "${title}"`);
  }
  card.click();
  await fixture.whenStable();
  await fixture.whenStable();
  return card;
}

/** A button of the move and delete row of the open popup. */
function detailButton(element: HTMLElement, label: string): HTMLButtonElement {
  const found = [...element.querySelectorAll<HTMLButtonElement>('.detail__move button')].find(
    (b) => (b.textContent ?? '').trim() === label,
  );
  if (!found) {
    throw new Error(`No popup button "${label}"`);
  }
  return found;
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

  it('sends a task to the trash after a confirmation that names it', async () => {
    const { fixture, element, trashOne, moved } = await render([
      boardTask({ id: 't1', title: 'Creato per sbaglio' }),
    ]);

    await openCard(fixture, element, 'Creato per sbaglio');
    detailButton(element, 'Elimina').click();
    await fixture.whenStable();
    const dialog = element.querySelector<HTMLElement>('app-confirm-dialog dialog')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.textContent).toContain('Mettere il task nel cestino?');
    expect(dialog.textContent).toContain('«Creato per sbaglio» esce dalla board');
    expect(trashOne).not.toHaveBeenCalled();

    button(dialog, 'Metti nel cestino').click();
    await fixture.whenStable();

    expect(trashOne).toHaveBeenCalledWith('t1');
    expect(column(element, 'todo')).toEqual([]);
    expect(dialog.hasAttribute('open')).toBe(false);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('keeps a task with logged hours out of the trash and offers Annullato instead', async () => {
    const { fixture, element, setStatus } = await render(
      [boardTask({ id: 't1', title: 'Con ore' })],
      undefined,
      undefined,
      vi.fn(() => Promise.reject(new TrashHasHoursError())),
    );

    await openCard(fixture, element, 'Con ore');
    detailButton(element, 'Elimina').click();
    await fixture.whenStable();
    const dialog = element.querySelector<HTMLElement>('app-confirm-dialog dialog')!;
    button(dialog, 'Metti nel cestino').click();
    await fixture.whenStable();

    expect(dialog.textContent).toContain('Questo task ha ore registrate');
    expect(column(element, 'todo')).toEqual(['Con ore']);

    button(dialog, 'Sposta in Annullato').click();
    await fixture.whenStable();
    expect(setStatus).toHaveBeenCalledWith('t1', 'cancelled');
  });

  it('says when the task could not go to the trash, and keeps it', async () => {
    const { fixture, element } = await render(
      [boardTask({ id: 't1', title: 'Uno' })],
      undefined,
      undefined,
      vi.fn(() => Promise.reject(new Error('secret detail'))),
    );

    await openCard(fixture, element, 'Uno');
    detailButton(element, 'Elimina').click();
    await fixture.whenStable();
    const dialog = element.querySelector<HTMLElement>('app-confirm-dialog dialog')!;
    button(dialog, 'Metti nel cestino').click();
    await fixture.whenStable();

    const alert = dialog.querySelector('[role="alert"]')?.textContent ?? '';
    expect(alert).toContain('Non sono riuscito a metterlo nel cestino');
    expect(alert).not.toContain('secret detail');
    expect(column(element, 'todo')).toEqual(['Uno']);
  });

  it('closes the confirmation with Annulla and gives the focus back to the card', async () => {
    const { fixture, element, trashOne } = await render([boardTask({ id: 't1', title: 'Uno' })]);

    const card = await openCard(fixture, element, 'Uno');
    detailButton(element, 'Elimina').click();
    await fixture.whenStable();
    const dialog = element.querySelector<HTMLElement>('app-confirm-dialog dialog')!;
    button(dialog, 'Annulla').click();
    await fixture.whenStable();

    expect(dialog.hasAttribute('open')).toBe(false);
    expect(trashOne).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(card);
  });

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

  it('offers no move to another column and no delete for a GitHub task, and says why', async () => {
    const { fixture, element } = await render([
      boardTask({ id: 'g1', title: 'Da GitHub', fromGithub: true }),
    ]);

    // It drags only to change its place in Da fare: the order is the coordinator's.
    expect(element.querySelector('.item')!.classList).not.toContain('cdk-drag-disabled');
    await openCard(fixture, element, 'Da GitHub');
    expect(element.querySelector('.detail__move')).toBeNull();
    expect(element.querySelector('.field__hint')?.textContent).toContain('GitHub');
    expect(element.querySelector<HTMLInputElement>('.detail input')!.readOnly).toBe(true);
  });

  it('moves a card from its popup and tells the page', async () => {
    const { fixture, element, setStatus, moved } = await render([
      boardTask({ id: 't1', title: 'Preventivo' }),
    ]);

    await openCard(fixture, element, 'Preventivo');
    // Bloccato is never offered, nor the column the card is in.
    const targets = [...element.querySelectorAll('.detail__move button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(targets).toEqual(['In corso', 'Sospeso', 'Fatto', 'Annullato', 'Elimina']);

    detailButton(element, 'In corso').click();
    await fixture.whenStable();

    expect(setStatus).toHaveBeenCalledWith('t1', 'in_progress');
    expect(column(element, 'in_progress')).toEqual(['Preventivo']);
    expect(column(element, 'todo')).toEqual([]);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('moves a card to Sospeso with status on_hold', async () => {
    const { fixture, element, setStatus } = await render([
      boardTask({ id: 't1', title: 'Preventivo' }),
    ]);

    await openCard(fixture, element, 'Preventivo');
    detailButton(element, 'Sospeso').click();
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

  it('closes the popup and gives the focus back to the card', async () => {
    const { fixture, element } = await render([boardTask({ id: 't1', title: 'Uno' })]);

    const card = await openCard(fixture, element, 'Uno');
    const popup = element.querySelector('app-task-detail-dialog dialog')!;
    expect(popup.hasAttribute('open')).toBe(true);
    button(popup as HTMLElement, 'Chiudi').click();
    await fixture.whenStable();

    expect(popup.hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(card);
  });

  it('puts the card back and shows a message when the write fails', async () => {
    const { fixture, element, moved } = await render(
      [boardTask({ id: 't1', title: 'Preventivo' })],
      vi.fn(() => Promise.reject(new Error('offline'))),
    );

    await openCard(fixture, element, 'Preventivo');
    detailButton(element, 'In corso').click();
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
    const { fixture, element } = await render(
      [boardTask({ id: 't1', title: 'Preventivo' })],
      vi.fn(() => new Promise<void>((resolve) => (finish = resolve))),
    );

    await openCard(fixture, element, 'Preventivo');
    detailButton(element, 'In corso').click();
    fixture.detectChanges();

    expect(column(element, 'in_progress')).toEqual(['Preventivo']);
    expect(element.querySelector('.card__date')?.textContent).toContain('Salvo');
    finish();
    await fixture.whenStable();
  });

  it('moves a card up with the keyboard from its popup and saves the new order', async () => {
    const { fixture, element, setManualRanks, moved } = await render([
      boardTask({ id: 'a', title: 'Primo', priorityRank: 1 }),
      boardTask({ id: 'b', title: 'Secondo', priorityRank: 2 }),
    ]);

    await openCard(fixture, element, 'Secondo');
    const order = element.querySelector<HTMLElement>('.detail__order')!;
    expect(button(order, 'Giù').disabled).toBe(true);
    button(order, 'Su').click();
    await fixture.whenStable();

    expect(setManualRanks).toHaveBeenCalledWith(['b', 'a']);
    expect(column(element, 'todo')).toEqual(['Secondo', 'Primo']);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('gives a card ranked by hand back to the automatic order', async () => {
    const { fixture, element, clearManualRank } = await render([
      boardTask({ id: 'a', title: 'A mano', manualRank: 1 }),
    ]);

    await openCard(fixture, element, 'A mano');
    button(element.querySelector<HTMLElement>('.detail__order')!, 'Torna automatico').click();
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

    await openCard(fixture, element, 'Secondo');
    button(element.querySelector<HTMLElement>('.detail__order')!, 'Su').click();
    await fixture.whenStable();

    expect(column(element, 'todo')).toEqual(['Primo', 'Secondo']);
    expect(element.querySelector('.move-error')?.textContent).toContain('nuovo ordine');
  });

  it('offers no manual order in a column without priority', async () => {
    const { fixture, element } = await render([
      boardTask({ id: 'h', title: 'Sospeso', status: 'on_hold', priorityRank: null }),
    ]);

    await openCard(fixture, element, 'Sospeso');
    expect(element.querySelector('.detail__order')).toBeNull();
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
    expect(element.querySelector('app-task-detail-dialog dialog[open]')).toBeNull();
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
    trash(task: BoardTask): Promise<void>;
  }

  it('shows the arrows next to "Seleziona"', async () => {
    const { element } = await render(TASKS());
    const tools = element.querySelector('.board-tools')!;
    expect(tools.querySelector('app-history-buttons')).not.toBeNull();
    expect(tools.textContent).toContain('Annulla');
    expect(tools.textContent).toContain('Ripeti');
  });

  it('keeps a move, an order by hand and the trash for undo', async () => {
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

    await board.trash(TASKS()[1]);
    expect(record).toHaveBeenLastCalledWith({
      kind: 'trash',
      items: [{ id: 'b', title: 'B', before: null, after: null }],
    });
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
    expect(cards[0]).toContain('2/2 della richiesta:A');
    expect(cards[0]).toContain('Richiesta: Mail di Alfredo');
    expect(cards[1]).toContain('1/2 della richiesta:B');
    expect(cards[2]).not.toContain('Richiesta');
  });

  it('heads a group by source with the request title and the bar of the whole request', async () => {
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
      ...element.querySelectorAll('[data-column="todo"] app-group-header button'),
    ].map((b) => b.textContent!.replace(/\s+/g, ' ').trim());
    expect(headers[0]).toContain('Mail di Alfredo');
    expect(headers[0]).toContain('Email · Alfredo · 12 nov');
    expect(headers[0]).toContain('1 task qui');
    expect(headers[0]).toContain('1 di 2 fatti');
    expect(
      element
        .querySelector('[data-column="todo"] app-group-header [role="img"]')!
        .getAttribute('aria-label'),
    ).toBe('1 fatto, 1 si può fare');
    expect(headers[1]).toBe('Senza fonte 1 task');
  });

  it('opens another task of the same request in the popup', async () => {
    TestBed.overrideProvider(RequestsService, {
      useValue: {
        summaries: () => Promise.resolve(new Map()),
        detail: () => new Promise(() => undefined),
      },
    });
    const tasks = [
      boardTask({ id: 'a', title: 'A', priorityRank: 1, requestId: 'r1' }),
      boardTask({ id: 'b', title: 'B', priorityRank: 2, requestId: 'r1' }),
    ];
    const { fixture, element } = await render(tasks);
    const board = fixture.componentInstance as unknown as {
      openDetail(task: BoardTask, card: HTMLElement): void;
      openFromRequest(id: string): void;
      shownIds(): ReadonlySet<string>;
    };

    board.openDetail(tasks[0], element.querySelector('button.card')!);
    await fixture.whenStable();
    expect([...board.shownIds()]).toEqual(['a', 'b']);
    board.openFromRequest('b');
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    const dialog = element.querySelector('app-task-detail-dialog dialog')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.querySelector<HTMLInputElement>('input.field__input')!.value).toBe('B');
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
