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
import { TaskDetailNav } from '../task-detail/task-detail-nav';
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
  fixture.componentRef.setInput('requestId', 'r1');
  fixture.componentRef.setInput('taskId', 'excel');
  await fixture.whenStable();
  // The reads settle after the first render.
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }
  return { fixture, element: fixture.nativeElement as HTMLElement, service, conversation };
}

const text = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim();

describe('SameRequest, the request card of the detail (issue #138)', () => {
  it('shows the request with every task in order, this one highlighted', async () => {
    const { element, service, conversation } = await setup();

    expect(service.summaries).toHaveBeenCalledWith(['r1']);
    expect(service.detail).toHaveBeenCalledWith('r1');
    expect(conversation.openItems).toHaveBeenCalledWith(['csv', 'excel', 'limit']);
    const section = element.querySelector('section')!;
    expect(text(section.querySelector('h3'))).toBe('Richiesta');
    expect(text(section.querySelector('.same__title'))).toBe(
      'R3Richiesta 3: Mail di Alfredo sull’export',
    );
    expect(text(section.querySelector('.same__meta'))).toBe(
      'Email · Alfredo · 12 nov, 2 aperte con Alfredo',
    );
    const tasks = [...section.querySelectorAll('.same__task')];
    expect(tasks.map(text)).toEqual([
      'Fatto: Export dei viaggi in CSV',
      'Si può fare: Export anche in Excel',
      'Manca una risposta: Limite di righe',
    ]);
    expect(tasks[0].classList).toContain('same__task--done');
    expect(tasks[1].getAttribute('aria-current')).toBe('true');
    expect(text(section.querySelector('.same__go'))).toBe('Apri la richiesta');
  });

  it('says which task of the request this is: task 2 di 3, with .n on each', async () => {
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

    expect(text(element.querySelector('h3'))).toBe('Richiesta · task 2 di 3');
    expect([...element.querySelectorAll('.same__n')].map(text)).toEqual(['.1', '.2', '.3']);
  });

  it('opens another task in place of this one, and the request popup', async () => {
    const { element } = await setup();
    const openTask = vi.spyOn(TestBed.inject(TaskDetailNav), 'open');
    const openRequest = vi
      .spyOn(TestBed.inject(RequestDetailNav), 'open')
      .mockImplementation(() => undefined);
    const tasks = element.querySelectorAll<HTMLButtonElement>('.same__task');

    tasks[1].click();
    expect(openTask).not.toHaveBeenCalled();
    tasks[2].click();
    expect(openTask).toHaveBeenCalledWith('limit');

    element.querySelector<HTMLButtonElement>('.same__go')!.click();
    expect(openRequest).toHaveBeenCalledWith('r1', expect.any(HTMLButtonElement));
  });

  it('without open questions, or when they cannot be read, has no «aperte»', async () => {
    const none = await setup(false, []);
    expect(none.element.querySelector('.same__open-with')).toBeNull();

    TestBed.resetTestingModule();
    const failed = await setup(false, 'fail');
    expect(failed.element.querySelector('.same__task')).not.toBeNull();
    expect(failed.element.querySelector('.same__open-with')).toBeNull();
    expect(failed.element.textContent).not.toContain('secret');
  });

  it('says when the request cannot be read, without details', async () => {
    const { element } = await setup(true);

    expect(text(element.querySelector('[role="alert"]'))).toContain(
      'Non riesco a leggere la richiesta',
    );
    expect(element.textContent).not.toContain('secret');
  });
});
