import { TestBed } from '@angular/core/testing';

import { boardTask } from '../../testing/board-task.fixture';
import type { BoardTask } from '../data/board.service';
import { BoardCard } from './board-card';

async function render(
  task: BoardTask,
  showProject = true,
  extra: { showRank?: boolean; clean?: boolean } = {},
) {
  await TestBed.configureTestingModule({ imports: [BoardCard] }).compileComponents();
  const fixture = TestBed.createComponent(BoardCard);
  fixture.componentRef.setInput('task', task);
  fixture.componentRef.setInput('today', '2026-11-25');
  fixture.componentRef.setInput('showProject', showProject);
  fixture.componentRef.setInput('showRank', extra.showRank ?? false);
  fixture.componentRef.setInput('clean', extra.clean ?? false);
  const opened = vi.fn();
  fixture.componentInstance.opened.subscribe(opened);
  await fixture.whenStable();
  return { element: fixture.nativeElement as HTMLElement, opened };
}

describe('BoardCard', () => {
  it('shows only badge, title, date and signals, as one button', async () => {
    const { element, opened } = await render(
      boardTask({
        title: 'Preparare la demo',
        nextAction: 'Chiedere i dati',
        checkpointName: 'Consegna',
        effectiveDueDate: '2026-11-20',
        blocksOthers: true,
        isWaiting: true,
        isBlocked: true,
      }),
    );

    const card = element.querySelector<HTMLButtonElement>('button.card')!;
    expect(element.querySelector('.card__project app-project-badge')).not.toBeNull();
    expect(element.querySelector('.card__title')?.textContent?.trim()).toBe('Preparare la demo');
    expect(element.querySelector('.card__date--overdue')?.textContent).toBe('scaduto il 20 nov');
    // No next action or checkpoint on the card: they are in the popup.
    expect(card.textContent).not.toContain('Chiedere i dati');
    expect(card.textContent).not.toContain('Consegna');
    expect(element.querySelectorAll('svg.signal')).toHaveLength(3);
    expect(card.textContent).toContain('Sblocca altri.');
    expect(card.textContent).toContain('Aspetta qualcuno.');
    expect(card.textContent).toContain('Bloccato.');

    card.click();
    expect(opened).toHaveBeenCalledWith(card);
  });

  it('shows the completion day in Fatto and no badge on a project board', async () => {
    const { element } = await render(
      boardTask({ status: 'done', completedAt: '2026-11-24T16:00:00Z' }),
      false,
    );

    expect(element.querySelector('.card__date')?.textContent).toBe('fatto il 24 nov');
    expect(element.querySelector('.card__project')).toBeNull();
    expect(element.querySelector('.card')!.classList).toContain('card--no-project');
  });

  it('shows the priority number when asked, with its meaning for screen readers', async () => {
    const shown = await render(boardTask({ priorityRank: 3 }), true, { showRank: true });
    expect(shown.element.querySelector('.card__project .card__rank')?.textContent).toBe(
      '#3 in priorità.',
    );

    TestBed.resetTestingModule();
    const hidden = await render(boardTask({ priorityRank: 3 }), true, { showRank: false });
    expect(hidden.element.querySelector('.card__rank')).toBeNull();
  });

  it('puts the number in the foot on a project board, none without a priority', async () => {
    const { element } = await render(boardTask({ priorityRank: 2 }), false, { showRank: true });
    expect(element.querySelector('.card__foot .card__rank')?.textContent).toContain('#2');

    TestBed.resetTestingModule();
    const done = await render(boardTask({ priorityRank: null }), true, { showRank: true });
    expect(done.element.querySelector('.card__rank')).toBeNull();
  });

  it('uses the plain style when asked', async () => {
    const { element } = await render(boardTask(), true, { clean: true });
    expect(element.querySelector('.card')!.classList).toContain('card--clean');
    expect(element.querySelector('.badge')!.classList).toContain('badge--plain');
  });
});

describe('BoardCard close notes (issue #68)', () => {
  const done = (openQuestions: string | null, solution: string | null = null) =>
    boardTask({
      status: 'done',
      completedAt: '2026-11-25T08:00:00Z',
      priorityRank: null,
      closeNotes: { request: null, solution, openQuestions },
    });

  it('shows the open questions in amber, counted by line', async () => {
    const { element } = await render(done('Servono gli annullati?\n\nVa bene il limite?'));
    expect(
      element.querySelector('.card__questions')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe('2 domande aperte');
    expect(element.querySelector('.card__notes')).toBeNull();
  });

  it('says "1 domanda aperta" for one question', async () => {
    const { element } = await render(done('Servono gli annullati?'));
    expect(
      element.querySelector('.card__questions')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe('1 domanda aperta');
  });

  it('shows a quiet "note" mark when there are notes but no open question', async () => {
    const { element } = await render(done(null, 'Bottone Esporta CSV'));
    expect(element.querySelector('.card__questions')).toBeNull();
    expect(element.querySelector('.card__notes')?.textContent?.trim()).toBe('note');
  });

  it('shows nothing without notes', async () => {
    const { element } = await render(done(null));
    expect(element.querySelector('.card__questions')).toBeNull();
    expect(element.querySelector('.card__notes')).toBeNull();
  });
});

describe('BoardCard in the selection mode (issue #82)', () => {
  async function setup(selecting: boolean, selected = false) {
    await TestBed.configureTestingModule({ imports: [BoardCard] }).compileComponents();
    const fixture = TestBed.createComponent(BoardCard);
    fixture.componentRef.setInput('task', boardTask({ title: 'Uno' }));
    fixture.componentRef.setInput('today', '2026-11-25');
    fixture.componentRef.setInput('selecting', selecting);
    fixture.componentRef.setInput('selected', selected);
    const opened = vi.fn();
    const toggled = vi.fn();
    const longPressed = vi.fn();
    fixture.componentInstance.opened.subscribe(opened);
    fixture.componentInstance.toggled.subscribe(toggled);
    fixture.componentInstance.longPressed.subscribe(longPressed);
    await fixture.whenStable();
    const card = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      'button.card',
    )!;
    return { fixture, card, opened, toggled, longPressed };
  }

  /** A pointer event; jsdom has no PointerEvent constructor. */
  function pointer(type: string, pointerType: string, x = 0, y = 0): Event {
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    return event;
  }

  afterEach(() => vi.useRealTimers());

  it('selects instead of opening, says whether it is selected, and passes Shift', async () => {
    const { card, opened, toggled } = await setup(true, true);

    expect(card.getAttribute('aria-pressed')).toBe('true');
    expect(card.querySelector('.card__check')).not.toBeNull();
    card.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));

    expect(toggled).toHaveBeenCalledWith({ shift: true });
    expect(opened).not.toHaveBeenCalled();
  });

  it('has no checkbox and no pressed state outside the selection mode', async () => {
    const { card } = await setup(false);

    expect(card.hasAttribute('aria-pressed')).toBe(false);
    expect(card.querySelector('.card__check')).toBeNull();
  });

  it('starts the selection with a long press of a finger, and swallows the click after it', async () => {
    const { card, opened, longPressed } = await setup(false);
    vi.useFakeTimers();

    card.dispatchEvent(pointer('pointerdown', 'touch'));
    vi.advanceTimersByTime(500);
    card.dispatchEvent(pointer('pointerup', 'touch'));
    card.click();

    expect(longPressed).toHaveBeenCalledTimes(1);
    expect(opened).not.toHaveBeenCalled();
  });

  it('ignores a short press, a moving finger and the mouse', async () => {
    const { card, longPressed } = await setup(false);
    vi.useFakeTimers();

    card.dispatchEvent(pointer('pointerdown', 'touch'));
    vi.advanceTimersByTime(200);
    card.dispatchEvent(pointer('pointerup', 'touch'));

    card.dispatchEvent(pointer('pointerdown', 'touch', 0, 0));
    card.dispatchEvent(pointer('pointermove', 'touch', 0, 40));
    vi.advanceTimersByTime(500);

    card.dispatchEvent(pointer('pointerdown', 'mouse'));
    vi.advanceTimersByTime(500);

    expect(longPressed).not.toHaveBeenCalled();
  });
});

describe('BoardCard after an undo (issue #85)', () => {
  it('has a dashed border for a moment when it came back', async () => {
    await TestBed.configureTestingModule({ imports: [BoardCard] }).compileComponents();
    const fixture = TestBed.createComponent(BoardCard);
    fixture.componentRef.setInput('task', boardTask({ title: 'Uno' }));
    fixture.componentRef.setInput('today', '2026-11-25');
    fixture.componentRef.setInput('returned', true);
    await fixture.whenStable();

    const card = (fixture.nativeElement as HTMLElement).querySelector('button.card')!;
    expect(card.classList).toContain('card--returned');
  });
});

describe('BoardCard with a request (issue #88)', () => {
  it('shows its number in the request before the title, and the request instead of the task source', async () => {
    await TestBed.configureTestingModule({ imports: [BoardCard] }).compileComponents();
    const fixture = TestBed.createComponent(BoardCard);
    fixture.componentRef.setInput(
      'task',
      boardTask({
        title: 'Export anche in Excel',
        requestPosition: 4,
        source: { channel: 'teams', person: 'Andrea', date: null, note: null },
      }),
    );
    fixture.componentRef.setInput('today', '2026-11-25');
    fixture.componentRef.setInput('request', {
      id: 'r1',
      title: 'Mail di Alfredo sull’export',
      channel: 'email',
      person: 'Alfredo',
      date: '2026-11-12',
      lastPosition: 7,
      projectId: 'p1',
      number: null,
      counts: {
        total: 7,
        done: 3,
        onHold: 0,
        blocked: 1,
        needsAnswer: 1,
        ready: 2,
        doneWithQuestions: 0,
        donePercent: 43,
      },
    });
    await fixture.whenStable();

    const card = (fixture.nativeElement as HTMLElement).querySelector('button.card')!;
    const text = card.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Richiesta: Mail di Alfredo sull’export');
    expect(text).not.toContain('Andrea');
    // How many are done stays in the detail: on the card it was redundant.
    expect(text).not.toContain('fatti');
    const title = card.querySelector('.card__title')!;
    // The task part of the reference (issue #110); the source part comes with its number.
    expect(title.querySelector('.ref__task')!.textContent).toBe('4/7');
    expect(title.querySelector('.ref__source')).toBeNull();
    expect(title.textContent).toBe('4/7task 4 di 7: Export anche in Excel');
  });
});

describe('BoardCard reference of the source (issue #110)', () => {
  const request = {
    id: 'r1',
    title: 'Lista attività di Alfredo',
    channel: 'teams' as const,
    person: 'Alfredo',
    date: '2026-11-30',
    lastPosition: 10,
    projectId: 'p1',
    number: 3,
    counts: {
      total: 10,
      done: 2,
      onHold: 0,
      blocked: 0,
      needsAnswer: 4,
      ready: 4,
      doneWithQuestions: 0,
      donePercent: 20,
    },
  };

  async function card(underRequest: boolean) {
    await TestBed.configureTestingModule({ imports: [BoardCard] }).compileComponents();
    const fixture = TestBed.createComponent(BoardCard);
    fixture.componentRef.setInput(
      'task',
      boardTask({
        title: 'Correggere i refusi',
        requestPosition: 8,
        effectiveDueDate: '2026-12-04',
      }),
    );
    fixture.componentRef.setInput('today', '2026-12-02');
    fixture.componentRef.setInput('request', request);
    fixture.componentRef.setInput('underRequest', underRequest);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector('button.card')!;
  }

  it('shows the whole reference and the whole request title under the title', async () => {
    const element = await card(false);
    const title = element.querySelector('.card__title')!;

    expect(title.querySelector('.ref__source')!.textContent!.trim()).toBe('3');
    expect(title.querySelector('.ref__task')!.textContent).toBe('8/10');
    expect(title.textContent).toContain('Fonte 3, task 8 di 10: Correggere i refusi');
    expect(element.querySelector('.card__request')!.textContent).toBe(
      'Richiesta: Lista attività di Alfredo',
    );
  });

  it('under the title of its request keeps only the task part and no request line', async () => {
    const element = await card(true);

    expect(element.querySelector('.ref__source')).toBeNull();
    expect(element.querySelector('.ref__task')!.textContent).toBe('8/10');
    expect(element.querySelector('.card__request')).toBeNull();
    expect(element.textContent).not.toContain('Lista attività');
  });
});

describe('BoardCard of a project in focus (issue #70)', () => {
  it('has a sun next to the project and an amber border on the shared board', async () => {
    await TestBed.configureTestingModule({ imports: [BoardCard] }).compileComponents();
    const fixture = TestBed.createComponent(BoardCard);
    fixture.componentRef.setInput('task', boardTask({ title: 'Uno', projectFocus: true }));
    fixture.componentRef.setInput('today', '2026-11-25');
    await fixture.whenStable();
    const card = (fixture.nativeElement as HTMLElement).querySelector('button.card')!;

    expect(card.classList).toContain('card--focus');
    expect(card.querySelector('.card__focus')).not.toBeNull();
    expect(card.textContent).toContain('A fuoco oggi.');

    fixture.componentRef.setInput('showProject', false);
    await fixture.whenStable();
    expect(card.classList).not.toContain('card--focus');
  });
});
