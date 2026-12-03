import type { RequestMessage, WaitingItem } from '../data/conversation.service';
import type { RequestTask } from '../data/requests.service';
import {
  conversation,
  daysSince,
  draftMessage,
  openByPerson,
  openCount,
  type OpenItem,
} from './conversation.model';

function task(id: string, position: number | null, group: RequestTask['group'] = 'ready') {
  return {
    id,
    position,
    title: `Task ${id}`,
    group,
    hasOpenQuestions: false,
    sectionName: null,
    nextAction: null,
    waitingOn: null,
    closeSolution: null,
    closeOpenQuestions: null,
    sourceQuote: null,
    completedAt: null,
  } satisfies RequestTask;
}

function item(over: Partial<WaitingItem> & { id: string; taskId: string }): WaitingItem {
  return {
    personId: 'marco',
    personName: 'Marco Rossi',
    description: `Domanda ${over.id}`,
    kind: 'question',
    askedAt: null,
    receivedAt: null,
    askedInMessageId: null,
    answeredInMessageId: null,
    answer: null,
    ...over,
  };
}

function message(over: Partial<RequestMessage> & { id: string; sentAt: string }): RequestMessage {
  return {
    kind: 'message',
    fromMe: false,
    author: 'Marco',
    recipients: [],
    channel: 'teams',
    subject: null,
    body: `Testo ${over.id}`,
    ...over,
  };
}

const NOW = new Date('2026-12-03T10:00:00Z');
const TASKS = [task('t3', 3), task('t1', 1), task('t7', 7, 'done'), task('t10', 10)];

describe('daysSince', () => {
  it('counts whole days, never below zero', () => {
    expect(daysSince('2026-11-30T09:00:00Z', NOW)).toBe(3);
    expect(daysSince('2026-12-03T09:00:00Z', NOW)).toBe(0);
    expect(daysSince('2026-12-05T09:00:00Z', NOW)).toBe(0);
  });
});

describe('openByPerson', () => {
  const items = [
    item({ id: 'a', taskId: 't3' }),
    item({ id: 'b', taskId: 't1', kind: 'material' }),
    item({ id: 'c', taskId: 't10', askedAt: '2026-11-30T16:40:00Z' }),
    item({ id: 'd', taskId: 't1', askedAt: '2026-11-30T16:40:00Z', receivedAt: '2026-12-01' }),
    item({ id: 'e', taskId: 't7' }),
    item({ id: 'f', taskId: 'cancelled' }),
    item({ id: 'g', taskId: 't3', personId: 'laura', personName: 'Laura' }),
  ];

  it('groups what is not received by person: to ask, and asked with the days waiting', () => {
    const people = openByPerson(items, TASKS, NOW);
    expect(people.map((p) => p.personName)).toEqual(['Laura', 'Marco Rossi']);
    const marco = people[1];
    expect(marco.toAsk.map((o) => [o.item.id, o.position])).toEqual([
      ['b', 1],
      ['a', 3],
    ]);
    expect(marco.waiting.map((o) => [o.item.id, o.daysWaiting])).toEqual([['c', 3]]);
  });

  it('leaves out answered items and tasks done, cancelled or in the trash', () => {
    const ids = openByPerson(items, TASKS, NOW).flatMap((p) =>
      [...p.toAsk, ...p.waiting].map((o) => o.item.id),
    );
    expect(ids).not.toContain('d');
    expect(ids).not.toContain('e');
    expect(ids).not.toContain('f');
    expect(openCount(openByPerson(items, TASKS, NOW))).toBe(4);
  });
});

describe('draftMessage', () => {
  const open = (description: string, position: number | null, kind: 'question' | 'material') =>
    ({
      item: item({ id: description, taskId: 'x', description, kind }),
      position,
      taskTitle: '',
      daysWaiting: null,
    }) satisfies OpenItem;

  it('greets by first name, numbers the questions and names the point of each', () => {
    expect(
      draftMessage(
        'Marco Rossi',
        [
          open('Serve l’impegno di spesa anche per gli acquisti piccoli?', 3, 'question'),
          open('un file firmato di esempio', 1, 'material'),
        ],
        '2026-11-30',
      ),
    ).toBe(
      'Ciao Marco, alcune cose sulla richiesta del 30/11:\n' +
        '1. Serve l’impegno di spesa anche per gli acquisti piccoli? (punto 3)\n' +
        '2. Mi serve: un file firmato di esempio (punto 1)\n' +
        'Grazie!',
    );
  });

  it('says «una cosa» for one, and leaves out what it does not know', () => {
    expect(draftMessage('', [open('Va bene?', null, 'question')], null)).toBe(
      'Ciao, una cosa:\n1. Va bene?\nGrazie!',
    );
  });
});

describe('conversation', () => {
  const messages = [
    message({ id: 'call', kind: 'transcript', author: null, sentAt: '2026-12-02T09:00:00Z' }),
    message({ id: 'ask', fromMe: true, author: null, sentAt: '2026-11-30T16:40:00Z' }),
    message({ id: 'reply', author: 'Laura', sentAt: '2026-12-01T08:05:00Z' }),
  ];
  const items = [
    item({ id: 'q10', taskId: 't10', askedInMessageId: 'ask' }),
    item({
      id: 'q1',
      taskId: 't1',
      askedInMessageId: 'ask',
      answeredInMessageId: 'reply',
      receivedAt: '2026-12-01T08:05:00Z',
      answer: 'Sì, sopra soglia',
    }),
    item({
      id: 'q3',
      taskId: 't3',
      askedInMessageId: 'call',
      answeredInMessageId: 'call',
      receivedAt: '2026-12-02T09:00:00Z',
    }),
  ];
  const source = { text: 'La lista', person: 'Marco', channel: 'teams' as const, date: '2026-11-30' };

  it('starts from the text of the request, then the communications by time', () => {
    const entries = conversation(source, messages, items, TASKS);
    expect(entries.map((e) => e.id)).toEqual(['source', 'ask', 'reply', 'call']);
    expect(entries[0]).toMatchObject({ author: 'Marco', body: 'La lista', fromMe: false });
    expect(entries.map((e) => e.newDay)).toEqual([true, false, true, true]);
  });

  it('shows the questions in the message that asked them, with their state, and the answers', () => {
    const entries = conversation(source, messages, items, TASKS);
    const ask = entries.find((e) => e.id === 'ask')!;
    expect(ask.asked).toEqual([
      { itemId: 'q1', position: 1, description: 'Domanda q1', answered: true },
      { itemId: 'q10', position: 10, description: 'Domanda q10', answered: false },
    ]);
    const reply = entries.find((e) => e.id === 'reply')!;
    expect(reply.answers).toEqual([{ itemId: 'q1', position: 1, answer: 'Sì, sopra soglia' }]);
    const call = entries.find((e) => e.id === 'call')!;
    expect(call.asked[0].answered).toBe(true);
    expect(call.answers.map((a) => a.itemId)).toEqual(['q3']);
  });

  it('has no first entry when the text of the request was not saved', () => {
    const entries = conversation({ ...source, text: null }, messages, [], TASKS);
    expect(entries[0].id).toBe('ask');
  });
});
