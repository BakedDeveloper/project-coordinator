import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import {
  RequestsService,
  type GroupCounts,
  type RequestDetail,
  type RequestSummary,
} from '../data/requests.service';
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
  number: null,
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
  number: null,
  counts: counts({ total: 3, done: 1, ready: 1, needsAnswer: 1, donePercent: 33 }),
};

const LONG = 'Ciao Simone, '.repeat(40);

const DETAIL: RequestDetail = {
  id: 'r1',
  note: null,
  sourceText: LONG,
  tasks: [
    {
      id: 'a',
      position: null,
      title: 'Limite di righe',
      group: 'needs_answer',
      hasOpenQuestions: false,
      sectionName: 'Report',
      nextAction: null,
      waitingOn: 'Alfredo',
      closeSolution: null,
      closeOpenQuestions: null,
      sourceQuote: null,
      completedAt: null,
    },
    {
      id: 'b',
      position: null,
      title: 'Export CSV',
      group: 'done',
      hasOpenQuestions: false,
      sectionName: 'Export',
      nextAction: null,
      waitingOn: null,
      closeSolution: 'Rilasciato in produzione.',
      closeOpenQuestions: null,
      sourceQuote: null,
      completedAt: '2026-11-20T10:00:00Z',
    },
  ],
};

async function setup(
  list: RequestSummary[] | Error = [ALL_DONE, OPEN],
  openId: string | null = null,
) {
  const service = {
    listForProject: vi.fn(() =>
      list instanceof Error ? Promise.reject(list) : Promise.resolve(list),
    ),
    detail: vi.fn(() => Promise.resolve(DETAIL)),
  };
  await TestBed.configureTestingModule({
    imports: [RequestsList],
    providers: [provideRouter([]), { provide: RequestsService, useValue: service }],
  }).compileComponents();
  const fixture = TestBed.createComponent(RequestsList);
  fixture.componentRef.setInput('projectId', 'p1');
  fixture.componentRef.setInput('openId', openId);
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement, service };
}

function buttonNamed(root: HTMLElement, text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find((b) =>
    b.textContent?.replace(/\s+/g, ' ').includes(text),
  );
  if (!found) {
    throw new Error(`No button "${text}"`);
  }
  return found;
}

describe('RequestsList (issue #88)', () => {
  it('lists the requests, open ones first, with the counts of the database', async () => {
    const { element, service } = await setup();

    expect(service.listForProject).toHaveBeenCalledWith('p1');
    const titles = [...element.querySelectorAll('.request__title')].map((e) => e.textContent);
    expect(titles).toEqual(['Mail di Alfredo', 'Richieste di Andrea']);
    expect(element.textContent).toContain('2 richieste · 7 task');
    const first = element.querySelector('.request')!;
    expect(first.textContent).toContain('Email · Alfredo · 12 nov');
    expect(first.textContent).toContain('1 di 3 fatti');
    expect(first.textContent).toContain('1 aspetta risposta');
    expect(first.querySelector('[role="img"]')!.getAttribute('aria-label')).toBe(
      '1 fatto, 1 si può fare, 1 aspetta una risposta',
    );
    expect(first.querySelectorAll('.bar__segment')).toHaveLength(3);
    expect(element.querySelectorAll('.request')[1].textContent).toContain('tutto fatto');
  });

  it('opens a request: the source text, its first lines, and every task, closed ones too', async () => {
    const { fixture, element, service } = await setup();
    const toggle = element.querySelector<HTMLButtonElement>('.request__toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    toggle.click();
    await fixture.whenStable();

    expect(service.detail).toHaveBeenCalledWith('r1');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const body = element.querySelector<HTMLElement>('#request-r1')!;
    const quote = body.querySelector('blockquote')!;
    expect(quote.textContent).toBe(LONG);
    expect(quote.classList).toContain('source__text--clamped');

    buttonNamed(body, 'Mostra tutto').click();
    await fixture.whenStable();
    expect(quote.classList).not.toContain('source__text--clamped');

    // Done first, then the others in the order of the groups.
    const tasks = [...body.querySelectorAll('.task')].map((t) =>
      t.textContent!.replace(/\s+/g, ' '),
    );
    expect(tasks[0]).toContain('Fatto');
    expect(tasks[0]).toContain('Export CSV');
    expect(tasks[0]).toContain('Rilasciato in produzione.');
    expect(tasks[0]).toContain('fatto il 20 nov');
    expect(tasks[1]).toContain('Manca una risposta');
    expect(tasks[1]).toContain('Aspetta Alfredo');
    expect(tasks[1]).toContain('Report');

    toggle.click();
    await fixture.whenStable();
    expect(element.querySelector('#request-r1')).toBeNull();
  });

  it('opens at once the request asked by the address, from a task detail', async () => {
    const { fixture, element, service } = await setup([ALL_DONE, OPEN], 'r1');
    await fixture.whenStable();

    expect(service.detail).toHaveBeenCalledWith('r1');
    expect(element.querySelector('#request-r1')).not.toBeNull();
  });

  it('copies a summary for the reply', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { fixture, element } = await setup();
    element.querySelector<HTMLButtonElement>('.request__toggle')!.click();
    await fixture.whenStable();

    buttonNamed(element, 'Prepara la risposta per Alfredo').click();
    await fixture.whenStable();

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Fatto:\n- Export CSV'));
    expect(element.querySelector('.actions__status')!.textContent).toContain('Riassunto copiato');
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
