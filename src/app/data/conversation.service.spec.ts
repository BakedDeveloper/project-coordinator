import { TestBed } from '@angular/core/testing';

import {
  ConversationError,
  ConversationService,
  QuestionsNotLinkedError,
  type NewMessage,
} from './conversation.service';
import { SUPABASE } from './supabase.client';

interface Result {
  data: unknown;
  error: unknown;
}

/** A fake query builder per table and operation: records the calls, resolves to a result. */
function setup(results: Record<string, Result | 'reject'>) {
  const calls: Record<string, [string, unknown[]][]> = {};
  const from = vi.fn((table: string) => {
    let key = table;
    const builder: Record<string, unknown> = {
      then: (ok: (r: unknown) => unknown, ko: (e: unknown) => unknown) => {
        const result = results[key] ?? { data: [], error: null };
        return (
          result === 'reject' ? Promise.reject(new Error('net')) : Promise.resolve(result)
        ).then(ok, ko);
      },
    };
    for (const method of ['select', 'eq', 'in', 'is', 'order', 'single', 'insert', 'update']) {
      builder[method] = (...args: unknown[]) => {
        if (method === 'insert' || method === 'update') {
          key = `${table}.${method}`;
        }
        (calls[key] ??= []).push([method, args]);
        return builder;
      };
    }
    return builder;
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: ConversationService, useClass: ConversationService },
      { provide: SUPABASE, useValue: { from } },
    ],
  });
  return { service: TestBed.inject(ConversationService), calls };
}

const ok = (data: unknown): Result => ({ data, error: null });

const MESSAGE_ROW = {
  id: 'm1',
  kind: 'message',
  from_me: false,
  author: 'Marco',
  recipients: null,
  channel: 'teams',
  subject: null,
  sent_at: '2026-11-30T09:12:00Z',
  body: 'Ciao, ti giro la lista',
};

const ITEM_ROW = {
  id: 'w1',
  task_id: 't1',
  person_id: 'p1',
  description: 'Le notifiche spente sono volute?',
  kind: 'question',
  asked_at: '2026-11-30T16:40:00Z',
  received_at: null,
  asked_in_message_id: 'm2',
  answered_in_message_id: null,
  answer: null,
  person: { name: 'Marco' },
};

const NEW: NewMessage = {
  requestId: 'r1',
  kind: 'message',
  fromMe: true,
  author: 'ignored',
  recipients: ['Marco'],
  channel: 'teams',
  subject: '  ',
  sentAt: '2026-12-03T10:00:00Z',
  body: '  Ciao Marco  ',
};

describe('ConversationService', () => {
  it('reads the messages of the request in order, and the questions of its tasks', async () => {
    const { service, calls } = setup({
      request_messages: ok([MESSAGE_ROW, { ...MESSAGE_ROW, id: 'bad', kind: 'fax' }]),
      waiting_items: ok([ITEM_ROW]),
    });
    const conversation = await service.load('r1', ['t1', 't1', 't2']);

    expect(conversation.messages).toEqual([
      {
        id: 'm1',
        kind: 'message',
        fromMe: false,
        author: 'Marco',
        recipients: [],
        channel: 'teams',
        subject: null,
        sentAt: '2026-11-30T09:12:00Z',
        body: 'Ciao, ti giro la lista',
      },
    ]);
    expect(conversation.items[0]).toMatchObject({
      id: 'w1',
      taskId: 't1',
      personName: 'Marco',
      kind: 'question',
      askedInMessageId: 'm2',
    });
    expect(calls['request_messages']).toContainEqual(['eq', ['request_id', 'r1']]);
    expect(calls['request_messages']).toContainEqual(['order', ['sent_at']]);
    expect(calls['waiting_items']).toContainEqual(['in', ['task_id', ['t1', 't2']]]);
  });

  it('does not ask for questions when the request has no tasks', async () => {
    const { service, calls } = setup({ request_messages: ok([]) });
    await expect(service.load('r1', [])).resolves.toEqual({ messages: [], items: [] });
    expect(calls['waiting_items']).toBeUndefined();
  });

  it('reads the questions still open for some tasks (issue #132)', async () => {
    const { service, calls } = setup({ waiting_items: ok([ITEM_ROW]) });
    const items = await service.openItems(['t1', 't1', 't2']);

    expect(items.map((i) => [i.id, i.personName])).toEqual([['w1', 'Marco']]);
    expect(calls['waiting_items']).toContainEqual(['in', ['task_id', ['t1', 't2']]]);
    expect(calls['waiting_items']).toContainEqual(['is', ['received_at', null]]);
  });

  it('reads no open questions without tasks, and fails without details', async () => {
    const empty = setup({});
    await expect(empty.service.openItems([])).resolves.toEqual([]);
    expect(empty.calls['waiting_items']).toBeUndefined();

    TestBed.resetTestingModule();
    const failing = setup({ waiting_items: { data: null, error: { message: 'secret' } } });
    const error = await failing.service.openItems(['t1']).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConversationError);
    expect(String(error)).not.toContain('secret');
  });

  it('fails without database details on an error or a network failure', async () => {
    const failing = setup({ request_messages: { data: null, error: { message: 'secret' } } });
    const error = await failing.service.load('r1', ['t1']).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConversationError);
    expect(String(error)).not.toContain('secret');

    TestBed.resetTestingModule();
    const offline = setup({ request_messages: ok([]), waiting_items: 'reject' });
    await expect(offline.service.load('r1', ['t1'])).rejects.toBeInstanceOf(ConversationError);
  });

  it('adds a message with only its content: no author for Simone, empty texts as null', async () => {
    const { service, calls } = setup({ 'request_messages.insert': ok({ id: 'm9' }) });
    await expect(service.addMessage(NEW)).resolves.toBe('m9');
    expect(calls['request_messages.insert'][0]).toEqual([
      'insert',
      [
        {
          request_id: 'r1',
          kind: 'message',
          from_me: true,
          author: null,
          recipients: ['Marco'],
          channel: 'teams',
          subject: null,
          sent_at: '2026-12-03T10:00:00Z',
          body: 'Ciao Marco',
        },
      ],
    ]);
  });

  it('marks questions as asked: the message first, then the link', async () => {
    const { service, calls } = setup({
      'request_messages.insert': ok({ id: 'm9' }),
      'waiting_items.update': ok(null),
    });
    await expect(service.markAsked(NEW, ['w1', 'w2'])).resolves.toBe('m9');
    expect(calls['waiting_items.update']).toEqual([
      ['update', [{ asked_in_message_id: 'm9' }]],
      ['in', ['id', ['w1', 'w2']]],
    ]);
  });

  it('says when the message was saved but the questions were not linked', async () => {
    const { service } = setup({
      'request_messages.insert': ok({ id: 'm9' }),
      'waiting_items.update': { data: null, error: { message: 'denied' } },
    });
    await expect(service.markAsked(NEW, ['w1'])).rejects.toBeInstanceOf(QuestionsNotLinkedError);
  });

  it('fails to add a message on an error', async () => {
    const { service } = setup({ 'request_messages.insert': 'reject' });
    await expect(service.addMessage(NEW)).rejects.toBeInstanceOf(ConversationError);
  });
});
