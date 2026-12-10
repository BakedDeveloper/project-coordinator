import { TestBed } from '@angular/core/testing';

import type { GroupCounts } from '../data/requests.service';
import type { StatusTask } from '../shared/status-counters';
import { RequestRing, ringTone } from './request-ring';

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
  { id: 'a', position: 1, group: 'done', title: 'Firma' },
  { id: 'b', position: 2, group: 'ready', title: 'Contratto' },
];

async function render(inputs: Record<string, unknown>) {
  await TestBed.configureTestingModule({ imports: [RequestRing] }).compileComponents();
  const fixture = TestBed.createComponent(RequestRing);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

const text = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim();

describe('ringTone (issue #130)', () => {
  it('is green with nothing left, blue with 1–2, amber with 3–5, red with 6 or more', () => {
    expect(ringTone({ total: 4, done: 4 })).toBe('none');
    expect(ringTone({ total: 0, done: 0 })).toBe('none');
    expect(ringTone({ total: 4, done: 3 })).toBe('few');
    expect(ringTone({ total: 4, done: 2 })).toBe('few');
    expect(ringTone({ total: 4, done: 1 })).toBe('some');
    expect(ringTone({ total: 7, done: 2 })).toBe('some');
    expect(ringTone({ total: 8, done: 2 })).toBe('many');
    expect(ringTone({ total: 20, done: 0 })).toBe('many');
  });
});

describe('RequestRing (issue #130)', () => {
  it('shows done/total, fills in proportion and takes the colour of what is left', async () => {
    const { element } = await render({
      counts: counts({ total: 8, done: 2, ready: 3, needsAnswer: 2, blocked: 1 }),
      number: 13,
    });

    expect(text(element.querySelector('.ring'))).toBe('2/8');
    expect(element.getAttribute('data-tone')).toBe('many');
    const [filled, circle] = element
      .querySelector('.ring__fill')!
      .getAttribute('stroke-dasharray')!
      .split(' ')
      .map(Number);
    expect(filled / circle).toBeCloseTo(0.25, 2);
    expect(text(element.querySelector('.visually-hidden'))).toBe(
      'R13: 2 di 8 fatti, ne mancano 6',
    );
  });

  it('opens the counters in words, and the tasks once loaded', async () => {
    const { fixture, element } = await render({
      counts: counts({ total: 2, done: 1, ready: 1 }),
    });

    expect(text(element.querySelector('.pop__head'))).toBe('1 di 2 fatti · ne manca 1');
    expect([...element.querySelectorAll('.pop__counter')].map((c) => text(c))).toEqual([
      '1 fatto',
      '1 si può fare',
    ]);
    expect(element.querySelector('.pop__row')).toBeNull();

    fixture.componentRef.setInput('tasks', TASKS);
    await fixture.whenStable();
    expect([...element.querySelectorAll('.cell')].map((c) => text(c))).toEqual(['.1', '.2']);
  });

  it('says «tutto fatto» when every task is done', async () => {
    const { element } = await render({ counts: counts({ total: 3, done: 3 }) });

    expect(element.getAttribute('data-tone')).toBe('none');
    expect(text(element.querySelector('.pop__head'))).toBe('tutto fatto');
  });

  it('asks for the tasks only while it has none', async () => {
    const { fixture, element } = await render({ counts: counts({ total: 2, done: 1 }) });
    const asked: unknown[] = [];
    fixture.componentInstance.wanted.subscribe((v) => asked.push(v));

    element.dispatchEvent(new MouseEvent('mouseenter'));
    expect(asked.length).toBe(1);

    fixture.componentRef.setInput('tasks', TASKS);
    await fixture.whenStable();
    element.dispatchEvent(new MouseEvent('mouseenter'));
    expect(asked.length).toBe(1);
  });
});
