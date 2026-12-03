import { TestBed } from '@angular/core/testing';

import type { WaitingItem } from '../data/conversation.service';
import type { OpenItem, PersonOpen } from './conversation.model';
import { RequestOpen, type AskedEvent } from './request-open';

const open = (id: string, position: number, over: Partial<WaitingItem> = {}): OpenItem => ({
  item: {
    id,
    taskId: `t${position}`,
    personId: 'marco',
    personName: 'Marco Rossi',
    description: `Domanda ${id}`,
    kind: 'question',
    askedAt: null,
    receivedAt: null,
    askedInMessageId: null,
    answeredInMessageId: null,
    answer: null,
    ...over,
  },
  position,
  taskTitle: `Task ${position}`,
  daysWaiting: over.askedAt ? 3 : null,
});

const MARCO: PersonOpen = {
  personId: 'marco',
  personName: 'Marco Rossi',
  toAsk: [open('a', 1, { kind: 'material', description: 'un file firmato' }), open('b', 3)],
  waiting: [open('c', 10, { askedAt: '2026-11-30T16:40:00Z' })],
};

async function setup(people: PersonOpen[] = [MARCO]) {
  await TestBed.configureTestingModule({ imports: [RequestOpen] }).compileComponents();
  const fixture = TestBed.createComponent(RequestOpen);
  fixture.componentRef.setInput('people', people);
  fixture.componentRef.setInput('requestDate', '2026-11-30');
  fixture.componentRef.setInput('lastPosition', 10);
  const asked: AskedEvent[] = [];
  fixture.componentInstance.asked.subscribe((e) => asked.push(e));
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement, asked };
}

const text = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim();
const button = (element: HTMLElement, label: string) =>
  [...element.querySelectorAll<HTMLButtonElement>('button')].find((b) => text(b) === label)!;

describe('RequestOpen (issue #124)', () => {
  it('shows what to ask and what is awaited, with the days waiting', async () => {
    const { element } = await setup();
    expect(text(element.querySelector('.person__name'))).toBe('Marco Rossi');
    expect([...element.querySelectorAll('.label')].map((l) => text(l))).toContain(
      'Da chiedere · 2',
    );
    expect(text(element.querySelector('.since'))).toBe('da 3 giorni');
  });

  it('builds the message from the questions chosen', async () => {
    const { element, fixture } = await setup();
    const draft = () => element.querySelector('.draft__text')!.textContent;
    expect(draft()).toBe(
      'Ciao Marco, alcune cose sulla richiesta del 30/11:\n' +
        '1. Mi serve: un file firmato (punto 1)\n' +
        '2. Domanda b (punto 3)\n' +
        'Grazie!',
    );

    const boxes = element.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    boxes[0].click();
    await fixture.whenStable();
    expect(draft()).toBe(
      'Ciao Marco, una cosa sulla richiesta del 30/11:\n1. Domanda b (punto 3)\nGrazie!',
    );
  });

  it('copies the message and asks to mark the chosen questions as asked', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { element, fixture, asked } = await setup();

    button(element, 'Copia come messaggio').click();
    await fixture.whenStable();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Ciao Marco'));
    expect(button(element, 'Copiato')).toBeTruthy();

    button(element, 'Segna come chieste').click();
    expect(asked).toHaveLength(1);
    expect(asked[0].items.map((o) => o.item.id)).toEqual(['a', 'b']);
  });

  it('says when nothing is open', async () => {
    const { element } = await setup([]);
    expect(text(element)).toBe(
      'Niente di aperto: nessuna domanda da fare e nessuna risposta attesa.',
    );
  });
});
