import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { NO_SOURCE } from '../data/request-source';
import { RequestsService, type RequestSummary } from '../data/requests.service';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { TasksTreeService, type TasksTree, type TreeTask } from '../data/tasks-tree.service';
import { CLOCK } from '../shared/clock';
import { TaskDetailNav } from '../task-detail/task-detail-nav';
import { TasksPage } from './tasks.page';

const task = (t: Partial<TreeTask>): TreeTask => ({
  id: 'x',
  title: 'Task',
  status: 'todo',
  projectId: 'p1',
  projectScope: 'work',
  featureId: null,
  effectiveDueDate: null,
  isBlocked: false,
  isWaiting: false,
  hasQuestionToAsk: false,
  source: NO_SOURCE,
  requestNumber: null,
  hasOpenQuestions: false,
  changedByProjectAt: null,
  requestId: null,
  requestPosition: null,
  projectFocus: false,
  requested: false,
  kind: null,
  ...t,
});

const DATA: TasksTree = {
  projects: [
    { id: 'p1', name: 'Reply · Fleet', shortName: 'Fleet', scope: 'work', color: '#2f5f93' },
    { id: 'p2', name: 'Casa', shortName: 'Casa', scope: 'personal', color: '#6b5a2a' },
  ],
  sections: [{ id: 's1', projectId: 'p1', name: 'Export', color: '#a5c9ed' }],
  requests: [
    {
      id: 'r1',
      projectId: 'p1',
      title: 'Viaggi',
      channel: 'teams',
      person: 'Alfredo',
      date: null,
      number: 3,
      lastPosition: 10,
    },
  ],
  tasks: [
    task({
      id: 'a',
      title: 'Export in Excel',
      featureId: 's1',
      requestId: 'r1',
      requestNumber: 3,
      requestPosition: 1,
      status: 'in_progress',
      effectiveDueDate: '2026-11-26',
      source: { ...NO_SOURCE, channel: 'teams', person: 'Alfredo' },
    }),
    task({ id: 'b', title: 'Aggiornare Angular' }),
    task({ id: 'c', title: 'Idraulico', projectId: 'p2', projectScope: 'personal' }),
  ],
};

const SUMMARY: RequestSummary = {
  id: 'r1',
  projectId: 'p1',
  title: 'Viaggi',
  channel: 'teams',
  person: 'Alfredo',
  date: null,
  number: 3,
  lastPosition: 10,
  counts: {
    total: 10,
    done: 2,
    onHold: 0,
    blocked: 1,
    needsAnswer: 0,
    ready: 7,
    doneWithQuestions: 0,
    donePercent: 20,
  },
};

async function setup(params: Record<string, string> = {}) {
  const load = vi.fn(async () => DATA);
  const summaries = vi.fn(async () => new Map([['r1', SUMMARY]]));
  await TestBed.configureTestingModule({
    imports: [TasksPage],
    providers: [
      provideRouter([]),
      { provide: TasksTreeService, useValue: { load } },
      { provide: RequestsService, useValue: { summaries } },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 2, 9, 0) },
    ],
  }).compileComponents();
  await TestBed.inject(Router).navigate([], { queryParams: params });
  const fixture = TestBed.createComponent(TasksPage);
  const element = fixture.nativeElement as HTMLElement;
  document.body.appendChild(element);
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  await settle();
  return { fixture, element, load, settle };
}

const text = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim();
const items = (element: HTMLElement) => [
  ...element.querySelectorAll<HTMLElement>('[role="treeitem"]'),
];
const item = (element: HTMLElement, key: string) =>
  items(element).find((e) => e.dataset['key'] === key)!;

describe('TasksPage (issue #72)', () => {
  afterEach(() => document.body.querySelectorAll('app-tasks-page').forEach((e) => e.remove()));

  it('shows the projects with their sections, and the tasks of the first project', async () => {
    const { element, load } = await setup({ dividi: 'sezioni' });

    expect(load).toHaveBeenCalledWith(false);
    expect(element.querySelector('[role="tree"]')?.getAttribute('aria-label')).toBe(
      'Progetti e sezioni',
    );
    expect(items(element).map((e) => e.dataset['key'])).toEqual([
      'p1',
      'p1/s1',
      'p1/-',
      'p2',
      'p2/-',
    ]);
    expect(item(element, 'p1').getAttribute('aria-selected')).toBe('true');
    expect(text(element.querySelector('.list__head'))).toBe('Fleet: Reply · Fleet, 2 task');
    expect([...element.querySelectorAll('.group')].map((g) => text(g))).toEqual([
      'Export, 1 task',
      'Senza sezione, 1 task',
    ]);
    const first = element.querySelector('.task')!;
    expect(text(first)).toContain('In corso');
    expect(text(first)).toContain('Alfredo · Teams');
    expect(text(first.querySelector('.late'))).toBe('Scaduto il 26 nov');
  });

  it('chooses a branch with a click or the keyboard, in the address', async () => {
    const { element, settle } = await setup({ dividi: 'sezioni' });
    const location = TestBed.inject(Location);

    item(element, 'p1/s1').click();
    await settle();
    expect(location.path()).toContain('ramo=p1%2Fs1');
    expect(text(element.querySelector('.list__title'))).toBe('Export');
    expect(element.querySelectorAll('.task')).toHaveLength(1);

    const key = (k: string) =>
      (document.activeElement ?? item(element, 'p1/s1')).dispatchEvent(
        new KeyboardEvent('keydown', { key: k, bubbles: true }),
      );
    item(element, 'p1/s1').focus();
    key('ArrowDown');
    await settle();
    expect(document.activeElement).toBe(item(element, 'p1/-'));
    key('Enter');
    await settle();
    expect(text(element.querySelector('.list__title'))).toBe('Senza sezione');

    // ← goes up to the project, ← again closes it.
    key('ArrowLeft');
    key('ArrowLeft');
    await settle();
    expect(item(element, 'p1').getAttribute('aria-expanded')).toBe('false');
    expect(items(element).map((e) => e.dataset['key'])).toEqual(['p1', 'p2', 'p2/-']);

    // A click on the arrow opens it again, without choosing it.
    item(element, 'p1').querySelector<HTMLElement>('.chevron')!.click();
    await settle();
    expect(item(element, 'p1').getAttribute('aria-expanded')).toBe('true');
    expect(text(element.querySelector('.list__title'))).toBe('Senza sezione');
  });

  it('divides by request, with the numbers and who asked', async () => {
    const { element } = await setup({ dividi: 'richieste', ramo: 'p1/r1' });

    expect(items(element).map((e) => e.dataset['key'])).toEqual([
      'p1',
      'p1/r1',
      'p1/-',
      'p2',
      'p2/-',
    ]);
    expect(text(element.querySelector('.list__title'))).toBe('R3Richiesta 3: Viaggi');
    expect(text(element.querySelector('.detail'))).toBe(
      'Alfredo via Teams Apri la richiesta Mostra i suoi task nel Lavoro',
    );
    // Under its request the task keeps only its part (issue #134).
    expect(text(element.querySelector('.task__title'))).toBe(
      '.1Richiesta 3, task 1 di 10: Export in Excel',
    );
  });

  it('divides by request when the address says nothing, with the counters of each (issue #134)', async () => {
    const { element } = await setup();

    expect(element.querySelector('[role="tree"]')?.getAttribute('aria-label')).toBe(
      'Progetti e richieste',
    );
    const heading = element.querySelector('.group')!;
    expect(heading.querySelector('app-status-counters')).not.toBeNull();
    expect(text(heading.querySelector('app-status-counters'))).toContain('10 task');
    expect(heading.querySelector('app-request-actions')).not.toBeNull();
  });

  it('divides by the person who asked (issue #134)', async () => {
    const { element } = await setup({ dividi: 'persone' });

    expect(items(element).map((e) => e.dataset['key'])).toEqual([
      'p1',
      'p1/p:alfredo',
      'p1/-',
      'p2',
      'p2/-',
    ]);
    expect([...element.querySelectorAll('.group')].map((g) => text(g))).toEqual([
      'Alfredo, 1 task',
      'Senza persona, 1 task',
    ]);
  });

  it('shows only the tasks of the request in the address (issue #134)', async () => {
    const { element } = await setup({ 'filtro-richiesta': '00000000-0000-4000-8000-000000000001' });
    expect(items(element)).toHaveLength(0);
    expect(text(element.querySelector('.message'))).toBe('Nessun task con questi filtri.');
  });

  it('shows only the tasks of a request from its heading', async () => {
    const { element } = await setup({ dividi: 'richieste', ramo: 'p1/r1' });
    const show = vi
      .spyOn(TestBed.inject(RequestDetailNav), 'showInWork')
      .mockImplementation(() => undefined);
    [...element.querySelectorAll<HTMLButtonElement>('.detail .link')]
      .find((b) => text(b) === 'Mostra i suoi task nel Lavoro')!
      .click();
    expect(show).toHaveBeenCalledWith('r1');
  });

  it('opens the task detail from a title', async () => {
    const { element } = await setup();
    const open = vi
      .spyOn(TestBed.inject(TaskDetailNav), 'open')
      .mockImplementation(() => undefined);

    element.querySelector<HTMLButtonElement>('.task__title')!.click();
    expect(open).toHaveBeenCalledWith('a', expect.any(HTMLButtonElement));
  });

  it('adds done and cancelled tasks from its button', async () => {
    const { element, load, settle } = await setup();
    const button = element.querySelector<HTMLButtonElement>('.closed')!;
    expect(button.getAttribute('aria-pressed')).toBe('false');

    button.click();
    await settle();
    expect(load).toHaveBeenLastCalledWith(true);
    expect(TestBed.inject(Location).path()).toContain('chiusi=1');
  });
});
