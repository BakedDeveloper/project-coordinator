import { TestBed } from '@angular/core/testing';

import type { ConversationEntry } from './conversation.model';
import { RequestConversation, type DraftMessage } from './request-conversation';

const entry = (over: Partial<ConversationEntry> & { id: string }): ConversationEntry => ({
  kind: 'message',
  fromMe: false,
  author: 'Marco',
  recipients: [],
  channel: 'teams',
  subject: null,
  sentAt: '2026-11-30T09:12:00Z',
  body: `Testo ${over.id}`,
  newDay: false,
  asked: [],
  answers: [],
  ...over,
});

const ENTRIES = [
  entry({ id: 'source', newDay: true, body: 'La lista' }),
  entry({
    id: 'ask',
    fromMe: true,
    author: null,
    channel: 'email',
    subject: 'Domande sulla lista',
    recipients: ['Marco', 'Laura'],
    asked: [
      { itemId: 'q1', position: 1, description: 'Va in firma?', answered: true },
      { itemId: 'q2', position: 2, description: 'Notifiche?', answered: false },
    ],
  }),
  entry({
    id: 'reply',
    author: 'Laura',
    answers: [{ itemId: 'q1', position: 1, answer: 'Solo sopra soglia' }],
  }),
  entry({
    id: 'call',
    kind: 'transcript',
    author: null,
    subject: 'Allineamento',
    recipients: ['Marco', 'Laura'],
    body: 'x'.repeat(900),
  }),
];

async function setup() {
  await TestBed.configureTestingModule({ imports: [RequestConversation] }).compileComponents();
  const fixture = TestBed.createComponent(RequestConversation);
  fixture.componentRef.setInput('entries', ENTRIES);
  fixture.componentRef.setInput('lastPosition', 10);
  fixture.componentRef.setInput('defaultChannel', 'teams');
  const added: DraftMessage[] = [];
  fixture.componentInstance.add.subscribe((m) => added.push(m));
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement, added };
}

const text = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim();
const button = (element: HTMLElement, label: string) =>
  [...element.querySelectorAll<HTMLButtonElement>('button')].find((b) => text(b) === label)!;

function type(element: HTMLElement, selector: string, value: string) {
  const field = element.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  field.value = value;
  field.dispatchEvent(new Event('input'));
}

describe('RequestConversation (issue #124)', () => {
  it('shows messages as bubbles, Simone on the right, and the others with their name', async () => {
    const { element } = await setup();
    const rows = [...element.querySelectorAll('.bubble-row')];
    expect(rows).toHaveLength(3);
    expect(rows[1].classList).toContain('bubble-row--mine');
    expect(text(rows[1].querySelector('.meta strong'))).toBe('Tu');
    expect(text(rows[1].querySelector('.subject'))).toBe('Domande sulla lista a Marco, Laura');
    // Each other person keeps a colour of their own.
    expect(rows[0].querySelector('.name')!.className).toBe('name name--0');
    expect(rows[2].querySelector('.name')!.className).toBe('name name--1');
  });

  it('shows the questions of a message with their state, and the answers', async () => {
    const { element } = await setup();
    expect([...element.querySelectorAll('.asked__item .state')].map((s) => text(s))).toEqual([
      'Risposta',
      'In attesa',
    ]);
    expect(text(element.querySelector('.answers__item'))).toContain('Solo sopra soglia');
  });

  it('shows a transcript as a card, folded until «Mostra tutto»', async () => {
    const { element, fixture } = await setup();
    const card = element.querySelector('.card')!;
    expect(text(card.querySelector('.kind'))).toBe('Trascrizione');
    expect(text(card.querySelector('.people'))).toBe('Con Marco, Laura');
    expect(card.querySelector('.body')!.textContent!.length).toBeLessThan(900);

    button(element, 'Mostra tutto').click();
    await fixture.whenStable();
    expect(card.querySelector('.body')!.textContent).toBe('x'.repeat(900));
  });

  it('adds a communication from the form, and checks what is missing first', async () => {
    const { element, fixture, added } = await setup();
    button(element, 'Aggiungi comunicazione').click();
    await fixture.whenStable();

    button(element, 'Salva').click();
    await fixture.whenStable();
    expect(text(element.querySelector('.error'))).toBe('Scrivi il testo della comunicazione.');

    type(element, 'textarea', '  Ok, procedi  ');
    button(element, 'Salva').click();
    await fixture.whenStable();
    expect(text(element.querySelector('.error'))).toBe(
      'Scrivi chi ha mandato il messaggio, o scegli «Io».',
    );

    type(element, '.field input[type="text"]', 'Laura');
    type(element, 'input[maxlength="300"]', 'Re: domande');
    button(element, 'Salva').click();
    await fixture.whenStable();

    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      kind: 'message',
      fromMe: false,
      author: 'Laura',
      recipients: [],
      channel: 'teams',
      subject: 'Re: domande',
      body: 'Ok, procedi',
    });
  });
});
