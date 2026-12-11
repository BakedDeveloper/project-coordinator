import { Injectable, inject } from '@angular/core';

import { isSourceChannel, type SourceChannel } from './request-source';
import { SUPABASE } from './supabase.client';

/** What a communication is (issue #124): a mail or chat message, a call transcript, notes. */
export type MessageKind = 'message' | 'transcript' | 'notes';

export const MESSAGE_KINDS: readonly MessageKind[] = ['message', 'transcript', 'notes'];

function isKind(value: unknown): value is MessageKind {
  return MESSAGE_KINDS.includes(value as MessageKind);
}

/** One communication of a request, as `request_messages` stores it. */
export interface RequestMessage {
  id: string;
  kind: MessageKind;
  /** Written or said by Simone. */
  fromMe: boolean;
  /** Who wrote or spoke; null for Simone, and for transcripts and notes with several voices. */
  author: string | null;
  /** Recipients of a mail, participants of a call. */
  recipients: string[];
  channel: SourceChannel | null;
  subject: string | null;
  /** ISO timestamp. */
  sentAt: string;
  body: string;
}

/** A question or material awaited for a task of the request, from `waiting_items`. */
export interface WaitingItem {
  id: string;
  taskId: string;
  personId: string;
  /** The name of the person the question is for. */
  personName: string;
  description: string;
  kind: 'question' | 'material';
  /** ISO timestamps; null when not asked / not received yet. */
  askedAt: string | null;
  receivedAt: string | null;
  askedInMessageId: string | null;
  answeredInMessageId: string | null;
  answer: string | null;
  /** ISO timestamp of its last change (issue #140); null when unknown. */
  updatedAt?: string | null;
}

export interface Conversation {
  messages: RequestMessage[];
  items: WaitingItem[];
}

/** A new communication, as the app writes it. The database sets the rest. */
export interface NewMessage {
  requestId: string;
  kind: MessageKind;
  fromMe: boolean;
  author: string | null;
  recipients: string[];
  channel: SourceChannel | null;
  subject: string | null;
  /** ISO timestamp. */
  sentAt: string;
  body: string;
}

/** Raised when the conversation cannot be read or saved. It carries no database data. */
export class ConversationError extends Error {
  constructor() {
    super('Conversation unavailable');
    this.name = 'ConversationError';
  }
}

/** Raised when the message was saved but the questions could not be linked to it. */
export class QuestionsNotLinkedError extends Error {
  constructor() {
    super('Questions not linked');
    this.name = 'QuestionsNotLinkedError';
  }
}

const MESSAGE_COLUMNS =
  'id, kind, from_me, author, recipients, channel, subject, sent_at, body';
const ITEM_COLUMNS =
  'id, task_id, person_id, description, kind, asked_at, received_at, asked_in_message_id, answered_in_message_id, answer, updated_at, person:people(name)';

/**
 * The conversation of a request (issue #124): its communications and the questions and
 * materials of its tasks. Texts are project data: they never go to the console. The app
 * writes only the content; `last_changed_by`, `created_at`, `updated_at` come from the
 * database, and the database fills `asked_at` from the message (CLAUDE.md, rule 6).
 */
@Injectable({ providedIn: 'root' })
export class ConversationService {
  private readonly supabase = inject(SUPABASE);

  async load(requestId: string, taskIds: readonly string[]): Promise<Conversation> {
    const [messages, items] = await Promise.all([
      this.supabase
        .from('request_messages')
        .select(MESSAGE_COLUMNS)
        .eq('request_id', requestId)
        .order('sent_at')
        .then(
          (r) => r,
          () => null,
        ),
      taskIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : this.supabase
            .from('waiting_items')
            .select(ITEM_COLUMNS)
            .in('task_id', [...new Set(taskIds)])
            .order('created_at')
            .then(
              (r) => r,
              () => null,
            ),
    ]);
    if (messages === null || messages.error || items === null || items.error) {
      throw new ConversationError();
    }
    return {
      messages: messages.data.flatMap(toMessage),
      items: (items.data as ItemRow[]).flatMap(toItem),
    };
  }

  /**
   * The questions and materials still awaited for these tasks (no answer received yet): what is
   * open with each person, for the references to a request (issue #132).
   */
  async openItems(taskIds: readonly string[]): Promise<WaitingItem[]> {
    if (taskIds.length === 0) {
      return [];
    }
    const items = await this.supabase
      .from('waiting_items')
      .select(ITEM_COLUMNS)
      .in('task_id', [...new Set(taskIds)])
      .is('received_at', null)
      .order('created_at')
      .then(
        (r) => r,
        () => null,
      );
    if (items === null || items.error) {
      throw new ConversationError();
    }
    return (items.data as ItemRow[]).flatMap(toItem);
  }

  /** Saves a communication and returns its id. */
  async addMessage(message: NewMessage): Promise<string> {
    const result = await this.supabase
      .from('request_messages')
      .insert({
        request_id: message.requestId,
        kind: message.kind,
        from_me: message.fromMe,
        author: message.fromMe ? null : clean(message.author),
        recipients: message.recipients.length > 0 ? message.recipients : null,
        channel: message.channel,
        subject: clean(message.subject),
        sent_at: message.sentAt,
        body: message.body.trim(),
      })
      .select('id')
      .single()
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error || !result.data) {
      throw new ConversationError();
    }
    return result.data.id;
  }

  /**
   * «Segna come chieste»: records the message Simone sent and links the questions to it. The
   * database fills `asked_at` with the date of the message.
   */
  async markAsked(message: NewMessage, itemIds: readonly string[]): Promise<string> {
    const id = await this.addMessage(message);
    if (itemIds.length === 0) {
      return id;
    }
    const result = await this.supabase
      .from('waiting_items')
      .update({ asked_in_message_id: id })
      .in('id', [...itemIds])
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new QuestionsNotLinkedError();
    }
    return id;
  }
}

function clean(value: string | null): string | null {
  const text = value?.trim() ?? '';
  return text === '' ? null : text;
}

interface MessageRow {
  id: string;
  kind: string;
  from_me: boolean;
  author: string | null;
  recipients: string[] | null;
  channel: string | null;
  subject: string | null;
  sent_at: string;
  body: string;
}

function toMessage(row: MessageRow): RequestMessage[] {
  return isKind(row.kind)
    ? [
        {
          id: row.id,
          kind: row.kind,
          fromMe: row.from_me,
          author: row.author,
          recipients: row.recipients ?? [],
          channel: isSourceChannel(row.channel) ? row.channel : null,
          subject: row.subject,
          sentAt: row.sent_at,
          body: row.body,
        },
      ]
    : [];
}

interface ItemRow {
  id: string;
  task_id: string;
  person_id: string;
  description: string;
  kind: string;
  asked_at: string | null;
  received_at: string | null;
  asked_in_message_id: string | null;
  answered_in_message_id: string | null;
  answer: string | null;
  updated_at?: string | null;
  person: { name: string } | null;
}

function toItem(row: ItemRow): WaitingItem[] {
  if (row.kind !== 'question' && row.kind !== 'material') {
    return [];
  }
  return [
    {
      id: row.id,
      taskId: row.task_id,
      personId: row.person_id,
      personName: row.person?.name ?? '',
      description: row.description,
      kind: row.kind,
      askedAt: row.asked_at,
      receivedAt: row.received_at,
      askedInMessageId: row.asked_in_message_id,
      answeredInMessageId: row.answered_in_message_id,
      answer: row.answer,
      updatedAt: row.updated_at ?? null,
    },
  ];
}
