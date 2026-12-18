import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { HistoryService } from '../board/history.service';
import { RequestsService } from '../data/requests.service';
import { NO_CLOSE_NOTES } from '../data/close-notes';
import { NO_SOURCE } from '../data/request-source';
import { TaskDetailService, type TaskDetail } from '../data/task-detail.service';
import { TaskService } from '../data/task.service';
import { TrashHasHoursError, TrashService } from '../data/trash.service';
import { CLOCK } from '../shared/clock';
import { TaskDetailPopup } from './task-detail';
import { TaskDetailNav } from './task-detail-nav';

const DETAIL: TaskDetail = {
  id: 't1',
  title: 'Export anche in Excel',
  status: 'todo',
  projectId: 'p1',
  projectName: 'Reply · Fleet',
  fromGithub: false,
  nextAction: 'Scegliere la libreria',
  description: 'Un foglio per mese.',
  impact: 'high',
  dueDate: '2026-12-04',
  effectiveDueDate: '2026-12-04',
  checkpointName: null,
  blockedBy: [],
  blocks: [
    {
      id: 't9',
      title: 'Export pianificato',
      status: 'todo',
      requestNumber: 4,
      requestPosition: 2,
    },
    { id: null, title: 'Marco', status: null, requestNumber: null, requestPosition: null },
  ],
  waiting: [
    {
      person: 'Alfredo',
      description: 'Quante righe?',
      kind: 'question',
      asked: true,
      askBy: null,
      askedAt: '2026-11-20T10:00:00Z',
      lookedAt: '2026-11-20T10:00:00Z',
    },
  ],
  hours: 1.5,
  source: NO_SOURCE,
  closeNotes: NO_CLOSE_NOTES,
  requestId: null,
  requestPosition: null,
  sourceQuote: null,
  estimatedHours: 4,
  featureName: 'Export',
  checkpointDueDate: null,
  blocksOthers: false,
  isBlocked: false,
  hasQuestionToAsk: false,
  manualRank: null,
  priorityRank: 2,
  priorityLevel: 1,
  projectColor: '#2f5f93',
  createdAt: '2026-11-12T10:00:00Z',
  updatedAt: '2026-12-01T16:30:00Z',
  lastChangedBy: 'work',
  requested: true,
  kind: null,
};

async function setup(detail: TaskDetail = DETAIL, trashOne = vi.fn(() => Promise.resolve())) {
  const tasks = {
    update: vi.fn(() => Promise.resolve()),
    setStatus: vi.fn(() => Promise.resolve()),
  };
  const details = {
    load: vi.fn(() => Promise.resolve(detail)),
    history: vi.fn(() =>
      Promise.resolve([
        { at: '2026-11-12T10:00:00Z', source: 'work', operation: 'INSERT' as const, changes: [] },
      ]),
    ),
  };
  const record = vi.fn(() => Promise.resolve());
  await TestBed.configureTestingModule({
    imports: [TaskDetailPopup],
    providers: [
      provideRouter([]),
      { provide: TaskService, useValue: tasks },
      { provide: TaskDetailService, useValue: details },
      { provide: TrashService, useValue: { trashOne } },
      { provide: HistoryService, useValue: { record } },
      { provide: RequestsService, useValue: { summaries: vi.fn(), detail: vi.fn() } },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 2, 9, 0) },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(TaskDetailPopup);
  const element = fixture.nativeElement as HTMLElement;
  document.body.appendChild(element);
  const nav = TestBed.inject(TaskDetailNav);
  const changed = vi.spyOn(nav, 'changed');
  const open = async (id = 't1') => {
    await TestBed.inject(Router).navigate([], { queryParams: { task: id } });
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  return { fixture, element, tasks, details, record, trashOne, nav, changed, open };
}

const text = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim();
const buttonNamed = (root: Element, name: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    (b.textContent ?? '').replace(/\s+/g, ' ').includes(name),
  )!;

describe('TaskDetailPopup (issue #106, sketch B)', () => {
  afterEach(() => document.body.querySelectorAll('app-task-detail').forEach((e) => e.remove()));

  it('says who asked for the task, and Simone can mark it as ours (issue #142)', async () => {
    const { element, tasks, open } = await setup();
    await open();

    const dialog = element.querySelector('dialog')!;
    expect(text(dialog.querySelector('app-origin-mark'))).toBe('Chiesto da qualcuno');
    buttonNamed(dialog, 'Segna come nostro').click();
    await new Promise((resolve) => setTimeout(resolve));

    expect(tasks.update).toHaveBeenCalledWith('t1', { requested: false }, false);
  });

  it('opens over the page from ?task= in the address, with content and properties', async () => {
    const { element, details, open } = await setup();
    await open();

    expect(details.load).toHaveBeenCalledWith('t1');
    const dialog = element.querySelector('dialog')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(text(dialog.querySelector('#task-detail-title'))).toContain('Export anche in Excel');
    expect(text(dialog.querySelector('.crumbs'))).toContain('Export');
    const props = text(dialog.querySelector('.props'));
    expect(props).toContain('#2 · scade tra 2 giorni');
    expect(props).toContain('4 dic · scade tra 2 giorni');
    expect(props).toContain('1,5 di 4 stimate');
    expect(props).toContain('Alfredo: Quante righe?');
    expect(text(dialog.querySelector('app-task-history'))).toContain(
      'Claude lavoro ha creato il task',
    );
  });

  it('edits one value in place and saves it alone; the page underneath loads again', async () => {
    const { fixture, element, tasks, changed, open } = await setup();
    await open();

    buttonNamed(element, 'Scegliere la libreria').click();
    await fixture.whenStable();
    const area = element.querySelector<HTMLTextAreaElement>('.block--next textarea')!;
    area.value = 'Provare SheetJS';
    area.dispatchEvent(new Event('input'));
    buttonNamed(element.querySelector('.block--next')!, 'Salva').click();
    await fixture.whenStable();

    expect(tasks.update).toHaveBeenCalledWith('t1', { nextAction: 'Provare SheetJS' }, false);
    expect(changed).toHaveBeenCalled();
  });

  it('starts a task with Inizia, for undo too; Fatto opens the close notes', async () => {
    const { fixture, element, tasks, record, open } = await setup();
    await open();

    buttonNamed(element, 'Inizia').click();
    await fixture.whenStable();
    expect(tasks.setStatus).toHaveBeenCalledWith('t1', 'in_progress');
    expect(record).toHaveBeenCalledWith({
      kind: 'status',
      items: [{ id: 't1', title: 'Export anche in Excel', before: 'todo', after: 'in_progress' }],
    });

    buttonNamed(element, 'Fatto').click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    expect(tasks.setStatus).toHaveBeenLastCalledWith('t1', 'done');
  });

  it('sends the task to the trash after a confirmation, or offers Annullato when it has hours', async () => {
    const trashOne = vi.fn(() => Promise.reject(new TrashHasHoursError()));
    const { fixture, element, tasks, open } = await setup(DETAIL, trashOne);
    await open();

    buttonNamed(element, 'Elimina').click();
    await fixture.whenStable();
    const confirm = element.querySelector('app-confirm-dialog dialog')!;
    expect(text(confirm)).toContain('«Export anche in Excel» esce dalla board');
    buttonNamed(confirm, 'Metti nel cestino').click();
    await fixture.whenStable();

    expect(trashOne).toHaveBeenCalledWith('t1');
    expect(text(confirm)).toContain('Questo task ha ore registrate');
    buttonNamed(confirm, 'Sposta in Annullato').click();
    await fixture.whenStable();
    expect(tasks.setStatus).toHaveBeenCalledWith('t1', 'cancelled');
  });

  it('keeps the title and the status of a GitHub task, and says why', async () => {
    const { element, open } = await setup({ ...DETAIL, fromGithub: true });
    await open();

    expect(element.querySelector('.editable--title')).toBeNull();
    expect(text(element.querySelector('.hint'))).toContain('GitHub');
    expect(element.querySelector('.bar')!.textContent).not.toContain('Elimina');
    expect(element.querySelector('app-move-menu')).toBeNull();
  });

  it('shows Su and Giù only when opened over a board', async () => {
    const { fixture, element, nav, open } = await setup();
    await open();
    expect(element.querySelector('.order')).toBeNull();

    const reorder = vi.fn();
    nav.board.set({
      place: () => ({ canUp: true, canDown: false, manual: false }),
      reorder,
      resetRank: vi.fn(),
    });
    await fixture.whenStable();
    const order = element.querySelector('.order')!;
    expect(buttonNamed(order, 'Giù').disabled).toBe(true);
    buttonNamed(order, 'Su').click();
    expect(reorder).toHaveBeenCalledWith('t1', 'up');
  });

  it('closes when the address loses ?task=, and Chiudi takes it away', async () => {
    const { fixture, element, open } = await setup();
    await open();
    const dialog = element.querySelector('dialog')!;

    buttonNamed(element, 'Chiudi').click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(dialog.hasAttribute('open')).toBe(false);
    expect(TestBed.inject(Location).path()).not.toContain('task=');
  });

  it('lists the linked tasks with their reference, and opens one in place of this', async () => {
    const { fixture, element, nav, open } = await setup();
    await open();
    const openTask = vi.spyOn(nav, 'open');

    const linked = element.querySelector('app-linked-tasks')!;
    expect(text(linked.querySelector('h3'))).toBe('Collegati');
    expect(text(linked.querySelector('h4'))).toBe('Blocca');
    expect(text(buttonNamed(linked, 'Export pianificato'))).toContain('R4.2');
    // A person is a name, not a link.
    expect(buttonNamed(linked, 'Marco')).toBeUndefined();
    expect(text(linked)).toContain('Marco');

    buttonNamed(linked, 'Export pianificato').click();
    await fixture.whenStable();
    expect(openTask).toHaveBeenCalledWith('t9');
  });

  it('shows a description with labels in parts, and still edits the whole text', async () => {
    const description =
      'COSA: Un foglio per mese.\nDOVE SIAMO: scelta la libreria.\nCOSA MANCA: il nome; il formato\n10/12: provata SheetJS.';
    const { fixture, element, open } = await setup({ ...DETAIL, description });
    await open();

    const view = element.querySelector('app-description-view')!;
    expect([...view.querySelectorAll('h4')].map(text)).toContain('Dove siamo');
    expect(text(view.querySelector('.text--strong'))).toBe('Un foglio per mese.');
    expect(text(view.querySelector('.chips'))).toBe('2 cose da chiarire aggiornato 10/12');
    expect([...view.querySelectorAll('details')].every((d) => !d.open)).toBe(true);
    expect(text(view.querySelector('.last'))).toContain('provata SheetJS.');

    buttonNamed(
      element.querySelector('#task-detail-description')!.parentElement!,
      'Modifica',
    ).click();
    await fixture.whenStable();
    expect(element.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe(description);
  });

  it('says how old the task and each part are, and what to recheck (issue #140)', async () => {
    const { element, open } = await setup();
    await open();
    const dialog = element.querySelector('dialog')!;
    const stamps = [...dialog.querySelectorAll('.stamp')].map((e) => text(e));
    expect(stamps[0]).toMatch(/^Aggiornato ieri \d{2}:\d{2} da Claude lavoro · creato il 12 nov/);
    // The waiting item was looked at on 20/11; an account changed the task after.
    expect(text(dialog.querySelector('.stale'))).toBe('da ricontrollare');
  });

  it('says when the task cannot be read', async () => {
    const { element, details, open } = await setup();
    details.load.mockResolvedValueOnce(null as unknown as TaskDetail);
    await open('missing');

    expect(text(element.querySelector('[role="alert"]'))).toContain('Non riesco a leggere il task');
  });
});
