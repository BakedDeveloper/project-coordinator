import { TestBed } from '@angular/core/testing';

import type { GroupCounts } from '../data/requests.service';
import { StatusCounters, type StatusTask } from './status-counters';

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

const TASKS: StatusTask[] = [
  { id: 'a', position: 1, group: 'needs_answer', title: 'Permessi' },
  { id: 'b', position: 2, group: 'ready', title: 'Contratto' },
  { id: 'c', position: 3, group: 'done', title: 'Firma' },
];

async function render(inputs: Record<string, unknown>) {
  await TestBed.configureTestingModule({ imports: [StatusCounters] }).compileComponents();
  const fixture = TestBed.createComponent(StatusCounters);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

const text = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim();

describe('StatusCounters (issue #128)', () => {
  it('shows the total and one counter per group with tasks, in the order of the groups', async () => {
    const { element } = await render({
      counts: counts({ total: 10, done: 2, ready: 4, needsAnswer: 3, blocked: 1 }),
    });

    expect(text(element.querySelector('.total strong'))).toBe('10');
    expect(text(element.querySelector('.total__word'))).toBe('task');
    expect([...element.querySelectorAll('.counter')].map((c) => text(c))).toEqual([
      '2 fatti',
      '4 si possono fare',
      '3 aspettano una risposta',
      '1 bloccato',
    ]);
    expect(
      [...element.querySelectorAll('.counter app-group-icon')].map((i) =>
        i.getAttribute('data-group'),
      ),
    ).toEqual(['done', 'ready', 'needs_answer', 'blocked']);
    expect(text(element.querySelector('.visually-hidden'))).toBe(
      '10 task: 2 fatti, 4 si possono fare, 3 aspettano una risposta, 1 bloccato',
    );
  });

  it('says «tutto fatto» when every task is done', async () => {
    const { element } = await render({ counts: counts({ total: 4, done: 4 }) });

    expect(element.querySelector('.counter')).toBeNull();
    expect(text(element.querySelector('.all-done'))).toBe('tutto fatto');
  });

  it('has the row of tasks over the counters, numbered, in the order given', async () => {
    const { element } = await render({
      counts: counts({ total: 3, done: 1, ready: 1, needsAnswer: 1 }),
      tasks: TASKS,
    });

    const stack = element.querySelector('.stack')!;
    expect(stack.classList).toContain('stack--hover');
    // The row is drawn over the counters, in the same box: nothing around it moves.
    expect(stack.querySelector('.base')).not.toBeNull();
    const cells = [...stack.querySelectorAll('.row .cell')];
    expect(cells.map((c) => text(c))).toEqual(['.1', '.2', '.3']);
    expect(cells.map((c) => c.getAttribute('title'))).toEqual(['Permessi', 'Contratto', 'Firma']);
    expect(cells.map((c) => c.querySelector('app-group-icon')!.getAttribute('data-group'))).toEqual(
      ['needs_answer', 'ready', 'done'],
    );
  });

  it('groups the row by request for a project', async () => {
    const { element } = await render({
      counts: counts({ total: 3, done: 1, ready: 1, needsAnswer: 1 }),
      groups: [
        { key: 'r1', label: 'R13', tasks: TASKS.slice(0, 2) },
        { key: '', label: 'altri', tasks: TASKS.slice(2) },
      ],
    });

    const groups = [...element.querySelectorAll('.row__group')];
    expect(groups.map((g) => text(g.querySelector('.row__label')))).toEqual(['R13', 'altri']);
    expect(groups.map((g) => (g as HTMLElement).style.flexGrow)).toEqual(['2', '1']);
  });

  it('without tasks has no row and asks for them once the pointer is over it', async () => {
    const { fixture, element } = await render({ counts: counts({ total: 2, ready: 2 }) });
    const wanted = vi.fn();
    fixture.componentInstance.wanted.subscribe(wanted);

    expect(element.querySelector('.row')).toBeNull();
    element.dispatchEvent(new MouseEvent('mouseenter'));
    expect(wanted).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('tasks', TASKS);
    await fixture.whenStable();
    element.dispatchEvent(new MouseEvent('mouseenter'));
    expect(wanted).toHaveBeenCalledTimes(1);
    expect(element.querySelector('.row')).not.toBeNull();
  });
});
