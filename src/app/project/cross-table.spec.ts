import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RequestsService, type GroupCounts, type RequestSummary } from '../data/requests.service';
import { SectionsService, type ProjectProgress, type SectionTask } from '../data/sections.service';
import { CrossTable } from './cross-table';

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

const PROGRESS: ProjectProgress = {
  project: counts({ total: 5, done: 2, donePercent: 40 }),
  sections: [
    {
      featureId: 'f1',
      name: 'Export',
      color: '#ddeeff',
      counts: counts({ total: 3, donePercent: 33 }),
      requests: 1,
    },
    { featureId: 'f2', name: 'Vuota', color: null, counts: counts({}), requests: 0 },
    {
      featureId: null,
      name: null,
      color: null,
      counts: counts({ total: 2, donePercent: 50 }),
      requests: 1,
    },
  ],
};

const request = (id: string, title: string, percent: number): RequestSummary => ({
  id,
  title,
  channel: 'email',
  person: 'Alfredo',
  date: '2026-11-12',
  lastPosition: null,
  projectId: 'p1',
  number: 3,
  counts: counts({ donePercent: percent }),
});

const task = (t: Partial<SectionTask>): SectionTask => ({
  id: 'x',
  position: null,
  title: 'Task',
  group: 'ready',
  hasOpenQuestions: false,
  sectionName: null,
  nextAction: null,
  waitingOn: null,
  closeSolution: null,
  closeOpenQuestions: null,
  sourceQuote: null,
  completedAt: null,
  featureId: 'f1',
  requestId: 'r1',
  requestTitle: 'Mail di Alfredo',
  requestNumber: 3,
  ...t,
});

const TASKS: SectionTask[] = [
  task({ id: 'a', title: 'CSV', group: 'done', position: 1 }),
  task({ id: 'b', title: 'Limite', group: 'needs_answer', position: 2, waitingOn: 'Alfredo' }),
  task({ id: 'c', title: 'A mano', requestId: null, requestTitle: null }),
  task({ id: 'd', title: 'Altro', featureId: null, group: 'done', position: 3 }),
  task({ id: 'e', title: 'Logo', featureId: null, requestId: null, requestTitle: null }),
];

async function setup(
  requests: RequestSummary[] = [
    request('r1', 'Mail di Alfredo', 67),
    request('r9', 'Senza task', 0),
  ],
) {
  await TestBed.configureTestingModule({
    imports: [CrossTable],
    providers: [
      provideRouter([]),
      {
        provide: SectionsService,
        useValue: {
          progress: () => Promise.resolve(PROGRESS),
          tasks: () => Promise.resolve(requests.length ? TASKS : TASKS.filter((t) => !t.requestId)),
        },
      },
      { provide: RequestsService, useValue: { listForProject: () => Promise.resolve(requests) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(CrossTable);
  fixture.componentRef.setInput('projectId', 'p1');
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

const text = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim();

describe('CrossTable (issue #88, idea 3)', () => {
  it('puts the sections in rows and the requests with tasks in columns, with the database percentages', async () => {
    const { element } = await setup();

    const heads = [...element.querySelectorAll('thead th')].map((e) => text(e));
    expect(heads).toEqual([
      'R3Richiesta 3: Mail di Alfredo, Email · Alfredo · 12 nov',
      'Senza richiesta, task senza fonte collegata',
      'fatto',
    ]);
    const rows = [...element.querySelectorAll('tbody tr')].map((tr) =>
      text(tr.querySelector('th')),
    );
    expect(rows).toEqual(['Export', 'Senza sezione']);
    const done = [...element.querySelectorAll('tbody td.done')].map((e) => text(e));
    expect(done).toEqual(['33%', '50%']);
    expect([...element.querySelectorAll('tfoot td')].map((e) => text(e))).toEqual([
      '67%',
      '–',
      '40%',
    ]);
  });

  it('draws one square per task, in its group colour, and marks the cells waiting for answers', async () => {
    const { element } = await setup();

    const first = element.querySelectorAll('tbody tr')[0].querySelectorAll('td.cell');
    const squares = [...first[0].querySelectorAll('.square')];
    expect(squares.map((s) => s.className)).toEqual([
      'square group--done',
      'square group--needs_answer',
    ]);
    expect(squares.map((s) => s.getAttribute('title'))).toEqual(['CSV', 'Limite']);
    expect(first[0].classList).toContain('cell--waits');
    expect(first[0].querySelector('button')!.getAttribute('aria-label')).toBe(
      'Export, Mail di Alfredo: 1 fatto, 1 aspetta una risposta',
    );
  });

  it('lists the tasks of a cell when it is clicked', async () => {
    const { fixture, element } = await setup();
    const button = element.querySelector<HTMLButtonElement>('td.cell button')!;

    button.click();
    await fixture.whenStable();

    expect(button.getAttribute('aria-expanded')).toBe('true');
    const panel = element.querySelector('#cross-tasks')!;
    expect(text(panel.querySelector('h2'))).toBe('R3Richiesta 3: Export × Mail di Alfredo');
    expect([...panel.querySelectorAll('.task')].map((e) => text(e))).toEqual([
      'Fatto: R3.1Richiesta 3, task 1: CSV',
      'Manca una risposta: R3.2Richiesta 3, task 2: Limite. Aspetta Alfredo',
    ]);
  });

  it('says the table fills up once the accounts create requests', async () => {
    const { element } = await setup([]);
    expect(text(element.querySelector('.message'))).toContain('Nessuna richiesta per ora');
    expect(element.querySelector('table')).toBeNull();
  });
});
