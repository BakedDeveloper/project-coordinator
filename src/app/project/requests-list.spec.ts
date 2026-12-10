import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ConversationService, type WaitingItem } from '../data/conversation.service';
import { RequestsService, type GroupCounts, type RequestSummary } from '../data/requests.service';
import { SectionsService, type SectionTask } from '../data/sections.service';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { RequestsList } from './requests-list';

const counts = (c: Partial<GroupCounts>): GroupCounts => ({
  total: 0,
  done: 0,
  onHold: 0,
  blocked: 0,
  needsAnswer: 0,
  ready: 0,
  doneWithQuestions: 0,
  donePercent: null,
  ...c,
});

const ALL_DONE: RequestSummary = {
  id: 'r2',
  title: 'Richieste di Andrea',
  channel: 'teams',
  person: 'Andrea',
  date: '2026-11-20',
  lastPosition: null,
  projectId: 'p1',
  number: 4,
  counts: counts({ total: 4, done: 4, donePercent: 100 }),
};

const OPEN: RequestSummary = {
  id: 'r1',
  title: 'Mail di Alfredo',
  channel: 'email',
  person: 'Alfredo',
  date: '2026-11-12',
  lastPosition: null,
  projectId: 'p1',
  number: 3,
  counts: counts({ total: 3, done: 1, ready: 1, needsAnswer: 1, donePercent: 33 }),
};

const task = (id: string, requestId: string | null, position: number | null): SectionTask => ({
  id,
  position,
  title: `Task ${id}`,
  group: 'ready',
  hasOpenQuestions: false,
  sectionName: null,
  nextAction: null,
  waitingOn: null,
  closeSolution: null,
  closeOpenQuestions: null,
  sourceQuote: null,
  completedAt: null,
  featureId: null,
  requestId,
  requestTitle: null,
  requestNumber: null,
});

const TASKS: SectionTask[] = [
  task('b', 'r1', 2),
  task('a', 'r1', 1),
  task('c', 'r1', 3),
  task('d', 'r2', 1),
  task('e', null, null),
];

const item = (taskId: string, personName: string): WaitingItem => ({
  id: `${taskId}-${personName}`,
  taskId,
  personId: personName,
  personName,
  description: 'Una domanda',
  kind: 'question',
  askedAt: null,
  receivedAt: null,
  askedInMessageId: null,
  answeredInMessageId: null,
  answer: null,
});

async function setup(
  list: RequestSummary[] | Error = [ALL_DONE, OPEN],
  open: WaitingItem[] = [item('a', 'Alfredo'), item('c', 'Alfredo')],
) {
  const service = {
    listForProject: vi.fn(() =>
      list instanceof Error ? Promise.reject(list) : Promise.resolve(list),
    ),
  };
  const sections = { tasks: vi.fn(() => Promise.resolve(TASKS)) };
  const conversation = { openItems: vi.fn(() => Promise.resolve(open)) };
  await TestBed.configureTestingModule({
    imports: [RequestsList],
    providers: [
      provideRouter([]),
      { provide: RequestsService, useValue: service },
      { provide: SectionsService, useValue: sections },
      { provide: ConversationService, useValue: conversation },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(RequestsList);
  fixture.componentRef.setInput('projectId', 'p1');
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
  }
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement, service, conversation };
}

describe('RequestsList (issue #88)', () => {
  it('lists the requests, open ones first, with the counts of the database', async () => {
    const { element, service } = await setup();

    expect(service.listForProject).toHaveBeenCalledWith('p1');
    const titles = [...element.querySelectorAll('.request__title')].map((e) => e.textContent);
    expect(titles).toEqual([
      'R3Richiesta 3: Mail di Alfredo',
      'R4Richiesta 4: Richieste di Andrea',
    ]);
    expect(element.textContent).toContain('2 richieste · 7 task');
    const first = element.querySelector('.request')!;
    expect(first.textContent).toContain('Email · Alfredo · 12 nov');
    expect(first.querySelector('app-status-counters .visually-hidden')!.textContent).toBe(
      '3 task: 1 fatto, 1 si può fare, 1 aspetta una risposta',
    );
    expect(first.querySelectorAll('app-status-counters .counter app-group-icon')).toHaveLength(3);
    expect(element.querySelectorAll('.request')[1].textContent).toContain('tutto fatto');
  });

  it('says what is open with people, from the questions not answered yet (issue #132)', async () => {
    const { element, conversation } = await setup();

    expect(conversation.openItems).toHaveBeenCalledWith(['b', 'a', 'c', 'd']);
    const rows = element.querySelectorAll('.request');
    expect(rows[0].querySelector('.request__open-with')!.textContent).toBe(', 2 aperte con Alfredo');
    expect(rows[1].querySelector('.request__open-with')).toBeNull();
    // The row of icons of the counters, in the request's order.
    expect(
      [...rows[0].querySelectorAll('app-status-counters .cell__number')].map((n) => n.textContent),
    ).toEqual(['.1', '.2', '.3']);
  });

  it('does not open here: the whole row opens the request popup (issue #132)', async () => {
    const { element } = await setup();
    const open = vi.spyOn(TestBed.inject(RequestDetailNav), 'open').mockImplementation(() => undefined);

    const row = element.querySelector<HTMLButtonElement>('.request__open')!;
    expect(row.hasAttribute('aria-expanded')).toBe(false);
    expect(row.textContent).toContain('Apri la richiesta');
    row.click();

    expect(open).toHaveBeenCalledWith('r1', row);
    expect(element.querySelector('blockquote')).toBeNull();
    expect(element.textContent).not.toContain('Prepara la risposta');
  });

  it('says when there is no request yet, and when the list cannot be read', async () => {
    const empty = await setup([]);
    expect(empty.element.textContent).toContain('Nessuna richiesta per ora');

    TestBed.resetTestingModule();
    const failed = await setup(new Error('secret detail'));
    expect(failed.element.querySelector('[role="alert"]')!.textContent).toContain(
      'Non riesco a caricare le richieste',
    );
    expect(failed.element.textContent).not.toContain('secret detail');
  });
});
