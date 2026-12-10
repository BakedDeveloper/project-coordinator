import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ConversationService, type WaitingItem } from '../data/conversation.service';
import {
  RequestsService,
  type RequestDetail,
  type RequestSummary,
  type RequestTask,
} from '../data/requests.service';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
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

const item = (personName: string): WaitingItem => ({
  id: personName,
  taskId: 'limit',
  personId: personName,
  personName,
  description: 'Quante righe?',
  kind: 'question',
  askedAt: null,
  receivedAt: null,
  askedInMessageId: null,
  answeredInMessageId: null,
  answer: null,
});

async function setup(
  inputs: { requestId?: string | null; quote?: string | null } = {},
  fail = false,
  open: WaitingItem[] | 'fail' = [item('Alfredo'), item('Alfredo')],
) {
  const service = {
    summaries: vi.fn(() =>
      fail ? Promise.reject(new Error('secret')) : Promise.resolve(new Map([['r1', SUMMARY]])),
    ),
    detail: vi.fn(() => Promise.resolve(DETAIL)),
  };
  const conversation = {
    openItems: vi.fn(() =>
      open === 'fail' ? Promise.reject(new Error('secret')) : Promise.resolve(open),
    ),
  };
  await TestBed.configureTestingModule({
    imports: [SameRequest],
    providers: [
      provideRouter([]),
      { provide: RequestsService, useValue: service },
      { provide: ConversationService, useValue: conversation },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(SameRequest);
  fixture.componentRef.setInput('requestId', 'requestId' in inputs ? inputs.requestId : 'r1');
  fixture.componentRef.setInput('taskId', 'excel');
  fixture.componentRef.setInput('projectId', 'p1');
  fixture.componentRef.setInput('quote', inputs.quote ?? null);
  await fixture.whenStable();
  // The reads settle after the first render.
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }
  return { fixture, element: fixture.nativeElement as HTMLElement, service, conversation };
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

  it('is one row that refers to the request, not a copy of its tasks (issue #132)', async () => {
    const { element, service, conversation } = await setup();

    expect(service.summaries).toHaveBeenCalledWith(['r1']);
    expect(service.detail).toHaveBeenCalledWith('r1');
    expect(conversation.openItems).toHaveBeenCalledWith(['csv', 'excel', 'limit']);
    const section = element.querySelector('section')!;
    expect(text(section.querySelector('h3'))).toBe('Stessa richiesta');
    expect(section.querySelector('li')).toBeNull();
    expect(text(section.querySelector('.same__title'))).toBe(
      'R3Richiesta 3: Mail di Alfredo sull’export',
    );
    expect(text(section.querySelector('.same__meta'))).toBe(
      'Email · Alfredo · 12 nov, 2 aperte con Alfredo',
    );
    expect(text(section.querySelector('app-status-counters .visually-hidden'))).toBe(
      '3 task: 1 fatto, 1 si può fare, 1 aspetta una risposta',
    );
    // The counters have the row of the request's tasks for the hover.
    expect(section.querySelectorAll('app-status-counters .cell').length).toBe(3);
    expect(text(section.querySelector('.same__go'))).toBe('Apri la richiesta');
  });

  it('shows the number of this task in the request, R3.2', async () => {
    TestBed.overrideProvider(RequestsService, {
      useValue: {
        summaries: () => Promise.resolve(new Map([['r1', { ...SUMMARY, lastPosition: 3 }]])),
        detail: () =>
          Promise.resolve({
            ...DETAIL,
            tasks: DETAIL.tasks.map((t, i) => ({ ...t, position: [3, 2, 1][i] })),
          }),
      },
    });
    const { element } = await setup();

    expect(text(element.querySelector('.same__title'))).toBe(
      'R3.2Richiesta 3, task 2 di 3: Mail di Alfredo sull’export',
    );
  });

  it('opens the request popup from the whole row', async () => {
    const { element } = await setup();
    const open = vi.spyOn(TestBed.inject(RequestDetailNav), 'open').mockImplementation(() => undefined);

    element.querySelector<HTMLButtonElement>('button.same__row')!.click();
    expect(open).toHaveBeenCalledWith('r1', expect.any(HTMLButtonElement));
  });

  it('without open questions, or when they cannot be read, has no «aperte»', async () => {
    const none = await setup({}, false, []);
    expect(none.element.querySelector('.same__open-with')).toBeNull();

    TestBed.resetTestingModule();
    const failed = await setup({}, false, 'fail');
    expect(failed.element.querySelector('.same__row')).not.toBeNull();
    expect(failed.element.querySelector('.same__open-with')).toBeNull();
    expect(failed.element.textContent).not.toContain('secret');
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
