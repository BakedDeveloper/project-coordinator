import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import {
  RequestsService,
  type RequestDetail,
  type RequestSummary,
  type RequestTask,
} from '../data/requests.service';
import { SameRequest } from './same-request';

const SUMMARY: RequestSummary = {
  id: 'r1',
  title: 'Mail di Alfredo sull’export',
  channel: 'email',
  person: 'Alfredo',
  date: '2026-11-12',
  lastPosition: null,
  projectId: 'p1',
  number: 3,
  counts: {
    total: 3,
    done: 1,
    onHold: 0,
    blocked: 0,
    needsAnswer: 1,
    ready: 1,
    doneWithQuestions: 1,
    donePercent: 33,
  },
};

const task = (t: Partial<RequestTask>): RequestTask => ({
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
  ...t,
});

const DETAIL: RequestDetail = {
  id: 'r1',
  note: null,
  sourceText: 'Ciao Simone…',
  tasks: [
    task({ id: 'limit', title: 'Limite di righe', group: 'needs_answer' }),
    task({ id: 'excel', title: 'Export anche in Excel', group: 'ready' }),
    task({
      id: 'csv',
      title: 'Export dei viaggi in CSV',
      group: 'done',
      hasOpenQuestions: true,
      completedAt: '2026-11-20T10:00:00Z',
    }),
  ],
};

async function setup(
  inputs: { requestId?: string | null; quote?: string | null; openable?: string[] } = {},
  fail = false,
) {
  const service = {
    summaries: vi.fn(() =>
      fail ? Promise.reject(new Error('secret')) : Promise.resolve(new Map([['r1', SUMMARY]])),
    ),
    detail: vi.fn(() => Promise.resolve(DETAIL)),
  };
  await TestBed.configureTestingModule({
    imports: [SameRequest],
    providers: [provideRouter([]), { provide: RequestsService, useValue: service }],
  }).compileComponents();
  const fixture = TestBed.createComponent(SameRequest);
  fixture.componentRef.setInput('requestId', 'requestId' in inputs ? inputs.requestId : 'r1');
  fixture.componentRef.setInput('taskId', 'excel');
  fixture.componentRef.setInput('projectId', 'p1');
  fixture.componentRef.setInput('quote', inputs.quote ?? null);
  fixture.componentRef.setInput('openable', new Set(inputs.openable ?? []));
  const opened = vi.fn();
  fixture.componentInstance.openTask.subscribe(opened);
  await fixture.whenStable();
  // The two reads settle after the first render.
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement, service, opened };
}

const text = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim();

describe('SameRequest (issue #88, idea 4)', () => {
  it('shows the sentence of the source word for word, with where it comes from', async () => {
    const { element } = await setup({ quote: 'Se riuscite, anche in Excel.' });

    expect(element.querySelector('blockquote')!.textContent).toBe('Se riuscite, anche in Excel.');
    expect(text(element.querySelector('figcaption'))).toBe(
      'Da «Mail di Alfredo sull’export» · Email · Alfredo · 12 nov',
    );
  });

  it('lists every task of the request, closed ones too, this one marked', async () => {
    const { element, service } = await setup();

    expect(service.summaries).toHaveBeenCalledWith(['r1']);
    expect(service.detail).toHaveBeenCalledWith('r1');
    const section = element.querySelector('section')!;
    expect(text(section.querySelector('h3'))).toBe('Stessa richiesta');
    expect(text(section.querySelector('app-status-counters .visually-hidden'))).toBe(
      '3 task: 1 fatto, 1 si può fare, 1 aspetta una risposta',
    );
    const rows = [...section.querySelectorAll('li')].map((li) => text(li));
    expect(rows).toEqual([
      'Export dei viaggi in CSV: fatto il 20 nov · domanda aperta',
      'Export anche in Excel: questo · si può fare',
      'Limite di righe: manca una risposta',
    ]);
    expect(section.querySelector('.same__task--this')!.textContent).toContain('Excel');
    expect(text(section.querySelector('.same__link'))).toBe('Apri la richiesta');
  });

  it('puts the tasks in the order of their numbers, numbered', async () => {
    const numbered = {
      ...DETAIL,
      tasks: [
        { ...DETAIL.tasks[2], position: 3 },
        { ...DETAIL.tasks[0], position: 1 },
        { ...DETAIL.tasks[1], position: 2 },
      ],
    };
    TestBed.overrideProvider(RequestsService, {
      useValue: {
        summaries: () => Promise.resolve(new Map([['r1', SUMMARY]])),
        detail: () => Promise.resolve(numbered),
      },
    });
    const { element } = await setup();

    const rows = [...element.querySelectorAll('section li')].map((li) => text(li));
    expect(rows).toEqual([
      'R3.1Richiesta 3, task 1: Limite di righe: manca una risposta',
      'R3.2Richiesta 3, task 2: Export anche in Excel: questo · si può fare',
      'R3.3Richiesta 3, task 3: Export dei viaggi in CSV: fatto il 20 nov · domanda aperta',
    ]);
  });

  it('opens the detail of a task that is on the board; the others are plain text', async () => {
    const { element, opened } = await setup({ openable: ['csv', 'excel'] });

    const buttons = [...element.querySelectorAll<HTMLButtonElement>('.same__open')];
    expect(buttons.map((b) => text(b))).toEqual(['Export dei viaggi in CSV']);
    buttons[0].click();

    expect(opened).toHaveBeenCalledWith('csv');
  });

  it('without a request shows only the sentence; a failed read says so', async () => {
    const quoteOnly = await setup({ requestId: null, quote: 'Una frase.' });
    expect(quoteOnly.service.detail).not.toHaveBeenCalled();
    expect(text(quoteOnly.element.querySelector('figcaption'))).toBe('Dalla fonte del task');
    expect(quoteOnly.element.querySelector('section')).toBeNull();

    TestBed.resetTestingModule();
    const failed = await setup({}, true);
    expect(text(failed.element.querySelector('[role="alert"]'))).toContain(
      'Non riesco a leggere la richiesta',
    );
    expect(failed.element.textContent).not.toContain('secret');
  });
});
