import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import {
  ConversationService,
  QuestionsNotLinkedError,
  type Conversation,
} from '../data/conversation.service';
import { ProjectService } from '../data/project.service';
import { RequestsService, type RequestDetail, type RequestSummary } from '../data/requests.service';
import { TaskDetailNav } from '../task-detail/task-detail-nav';
import { RequestDetailPopup } from './request-detail';

const SUMMARY: RequestSummary = {
  id: 'r1',
  projectId: 'p1',
  title: 'Lista attività di Alfredo',
  channel: 'teams',
  person: 'Alfredo',
  date: '2026-11-30',
  lastPosition: 10,
  number: 3,
  counts: {
    total: 3,
    done: 1,
    onHold: 0,
    blocked: 0,
    needsAnswer: 1,
    ready: 1,
    doneWithQuestions: 0,
    donePercent: 33,
  },
};

const task = (id: string, position: number | null, title: string, sectionName: string | null) => ({
  id,
  position,
  title,
  group: 'ready' as const,
  hasOpenQuestions: false,
  sectionName,
  nextAction: null,
  waitingOn: null,
  closeSolution: null,
  closeOpenQuestions: null,
  sourceQuote: null,
  completedAt: null,
});

const DETAIL: RequestDetail = {
  id: 'r1',
  note: 'Aspetta i punti 1–4 per la demo.',
  sourceText: '1. Correggere i refusi.\n2. Il pulsante è quasi invisibile.',
  tasks: [
    task('b', 2, 'Pulsante «Conferma»', 'App'),
    task('a', 1, 'Refusi «Techica»', 'App'),
    task('c', null, 'Offerta dei microacquisti', 'Microacquisti'),
  ],
};

const EMPTY: Conversation = { messages: [], items: [] };

const OPEN: Conversation = {
  messages: [
    {
      id: 'm1',
      kind: 'message',
      fromMe: true,
      author: null,
      recipients: ['Alfredo'],
      channel: 'teams',
      subject: null,
      sentAt: '2026-11-30T16:40:00Z',
      body: 'Ho qualche domanda',
    },
  ],
  items: [
    {
      id: 'w1',
      taskId: 'a',
      personId: 'alfredo',
      personName: 'Alfredo',
      description: 'Le notifiche spente sono volute?',
      kind: 'question',
      askedAt: null,
      receivedAt: null,
      askedInMessageId: null,
      answeredInMessageId: null,
      answer: null,
    },
    {
      id: 'w2',
      taskId: 'b',
      personId: 'alfredo',
      personName: 'Alfredo',
      description: 'Il pulsante va bene così?',
      kind: 'question',
      askedAt: '2026-11-30T16:40:00Z',
      receivedAt: null,
      askedInMessageId: 'm1',
      answeredInMessageId: null,
      answer: null,
    },
  ],
};

async function setup(conv: Conversation | 'reject' = EMPTY, detail: RequestDetail = DETAIL) {
  const conversations = {
    load: vi.fn(() => (conv === 'reject' ? Promise.reject(new Error('x')) : Promise.resolve(conv))),
    addMessage: vi.fn(() => Promise.resolve('m9')),
    markAsked: vi.fn(() => Promise.resolve('m9')),
  };
  const requests = {
    summaries: vi.fn(() => Promise.resolve(new Map([['r1', SUMMARY]]))),
    detail: vi.fn(() => Promise.resolve(detail)),
  };
  await TestBed.configureTestingModule({
    imports: [RequestDetailPopup],
    providers: [
      provideRouter([]),
      { provide: RequestsService, useValue: requests },
      { provide: ConversationService, useValue: conversations },
      {
        provide: ProjectService,
        useValue: {
          list: () =>
            Promise.resolve([
              { id: 'p1', name: 'Notartel', status: 'active', scope: 'work', color: '#1c7a80' },
            ]),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(RequestDetailPopup);
  const element = fixture.nativeElement as HTMLElement;
  document.body.appendChild(element);
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  return { fixture, element, requests, conversations, settle };
}

const text = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim();

describe('RequestDetailPopup (issue #110)', () => {
  afterEach(() => document.body.querySelectorAll('app-request-detail').forEach((e) => e.remove()));

  it('opens from the address on the conversation when nothing is open', async () => {
    const { element, requests, conversations, settle } = await setup();
    expect(element.querySelector('dialog')!.hasAttribute('open')).toBe(false);

    await TestBed.inject(Router).navigate([], { queryParams: { richiesta: 'r1' } });
    await settle();

    expect(requests.detail).toHaveBeenCalledWith('r1');
    expect(conversations.load).toHaveBeenCalledWith('r1', ['b', 'a', 'c']);
    expect(element.querySelector('dialog')!.hasAttribute('open')).toBe(true);
    expect(text(element.querySelector('h2'))).toBe('R3Richiesta 3: Lista attività di Alfredo');
    expect(text(element.querySelector('.subtitle'))).toBe(
      'Richiesta · Alfredo · Teams · 30 novembre 2026',
    );
    expect(text(element.querySelector('[role="tab"][aria-selected="true"]'))).toBe(
      'Conversazione 1',
    );
    // The text of the request is the first communication, word for word.
    expect(element.querySelector('.bubble .body')!.textContent).toBe(DETAIL.sourceText);
  });

  it('shows the numbered tasks, the progress, the sections and the note in «Task»', async () => {
    const { element, fixture, settle } = await setup();
    await TestBed.inject(Router).navigate([], { queryParams: { richiesta: 'r1' } });
    await settle();
    element.querySelector<HTMLButtonElement>('#request-tab-tasks')!.click();
    await fixture.whenStable();

    expect([...element.querySelectorAll('.task')].map((li) => text(li))).toEqual([
      'R3.1Richiesta 3, task 1 di 10: Refusi «Techica» Si può fare',
      'R3.2Richiesta 3, task 2 di 10: Pulsante «Conferma» Si può fare',
      'Offerta dei microacquisti Si può fare',
    ]);
    const props = [...element.querySelectorAll('.props dt')].map((dt) => [
      text(dt),
      text(dt.nextElementSibling),
    ]);
    expect(props).toEqual([
      ['Sezioni toccate', 'App, Microacquisti'],
      ['Nota', 'Aspetta i punti 1–4 per la demo.'],
    ]);
  });

  it('lists the tasks we added apart from what was asked (issue #142)', async () => {
    const withOurs: RequestDetail = {
      ...DETAIL,
      tasks: DETAIL.tasks.map((t) =>
        t.id === 'c' ? { ...t, requested: false, kind: 'release' } : { ...t, requested: true },
      ),
    };
    const { element, fixture, settle } = await setup(EMPTY, withOurs);
    await TestBed.inject(Router).navigate([], { queryParams: { richiesta: 'r1' } });
    await settle();
    element.querySelector<HTMLButtonElement>('#request-tab-tasks')!.click();
    await fixture.whenStable();

    const lists = [...element.querySelectorAll('.tasks')];
    expect(lists).toHaveLength(2);
    expect(text(element.querySelector('.origin-head'))).toBe('Chiesto da Alfredo il 30 nov');
    expect(text(element.querySelector('.origin-head--ours'))).toBe(
      'Aggiunti da noi per questa richiesta',
    );
    expect([...lists[1].querySelectorAll('.task')].map((li) => text(li))).toEqual([
      'Offerta dei microacquisti Rilascio Si può fare',
    ]);
  });

  it('says when the request last changed and what stayed behind the tasks (issue #140)', async () => {
    // An account changed task 2 on 11/12; the question was asked and last touched on 30/11.
    const changed: RequestDetail = {
      ...DETAIL,
      tasks: DETAIL.tasks.map((t) =>
        t.id === 'b'
          ? { ...t, updatedAt: '2026-12-11T10:26:00Z', lastChangedBy: 'work' }
          : { ...t, updatedAt: '2026-12-01T10:00:00Z', lastChangedBy: 'manual' },
      ),
    };
    const open: Conversation = {
      ...OPEN,
      items: OPEN.items.map((i) => ({ ...i, updatedAt: '2026-11-30T16:40:00Z' })),
    };
    const { element, settle } = await setup(open, changed);
    await TestBed.inject(Router).navigate([], { queryParams: { richiesta: 'r1' } });
    await settle();

    expect(text(element.querySelector('.stamp'))).toMatch(
      /^Ultimo cambiamento .+: task 3\.2 da Claude lavoro$/,
    );
    expect(text(element.querySelector('.behind'))).toContain(
      "Attese guardate l'ultima volta: 30 nov; ultimo messaggio: 30 nov. I task sono cambiati dopo (",
    );
    expect(text(element.querySelector('.looked--behind'))).toBe(
      'da ricontrollare · guardato 30 nov',
    );
  });

  it('opens on «Aperto» when something is open, and moves between tabs with the arrows', async () => {
    const { element, fixture, settle } = await setup(OPEN);
    await TestBed.inject(Router).navigate([], { queryParams: { richiesta: 'r1' } });
    await settle();

    const selected = () => element.querySelector('[role="tab"][aria-selected="true"]');
    expect(text(selected())).toBe('Aperto 2');
    expect(text(element.querySelector('.person__name'))).toBe('Alfredo');

    selected()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await fixture.whenStable();
    expect(text(selected())).toBe('Conversazione 2');
  });

  it('records the message and the questions with «Segna come chieste»', async () => {
    const { element, conversations, settle } = await setup(OPEN);
    await TestBed.inject(Router).navigate([], { queryParams: { richiesta: 'r1' } });
    await settle();

    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => text(b) === 'Segna come chieste')!
      .click();
    await settle();

    expect(conversations.markAsked).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'r1',
        kind: 'message',
        fromMe: true,
        recipients: ['Alfredo'],
        channel: 'teams',
        body: 'Ciao Alfredo, una cosa sulla richiesta del 30/11:\n1. Le notifiche spente sono volute? (punto 1)\nGrazie!',
      }),
      ['w1'],
    );
    // The conversation is read again, with the message in it.
    expect(conversations.load).toHaveBeenCalledTimes(2);
  });

  it('says when the message was saved but the questions were not linked', async () => {
    const { element, conversations, settle } = await setup(OPEN);
    conversations.markAsked.mockRejectedValueOnce(new QuestionsNotLinkedError());
    await TestBed.inject(Router).navigate([], { queryParams: { richiesta: 'r1' } });
    await settle();

    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => text(b) === 'Segna come chieste')!
      .click();
    await settle();
    expect(text(element.querySelector('.error'))).toContain('le domande non risultano chieste');
  });

  it('keeps the tasks when the conversation cannot be read', async () => {
    const { element, fixture, settle } = await setup('reject');
    await TestBed.inject(Router).navigate([], { queryParams: { richiesta: 'r1' } });
    await settle();
    expect(text(element.querySelector('[role="alert"]'))).toContain(
      'Non riesco a leggere la conversazione.',
    );

    element.querySelector<HTMLButtonElement>('#request-tab-tasks')!.click();
    await fixture.whenStable();
    expect(element.querySelectorAll('.task')).toHaveLength(3);
  });

  it('opens the detail of a task and closes with Chiudi', async () => {
    const { element, settle } = await setup();
    await TestBed.inject(Router).navigate([], { queryParams: { richiesta: 'r1' } });
    await settle();
    const open = vi
      .spyOn(TestBed.inject(TaskDetailNav), 'open')
      .mockImplementation(() => undefined);
    element.querySelector<HTMLButtonElement>('#request-tab-tasks')!.click();
    await settle();

    element.querySelector<HTMLButtonElement>('.task__title')!.click();
    expect(open).toHaveBeenCalledWith('a', expect.any(HTMLButtonElement));

    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => text(b) === 'Chiudi')!
      .click();
    await settle();
    expect(TestBed.inject(Location).path()).not.toContain('richiesta=');
  });
});
