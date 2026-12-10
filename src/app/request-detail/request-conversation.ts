import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output, signal } from '@angular/core';

import type { MessageKind, NewMessage } from '../data/conversation.service';
import { SOURCE_CHANNELS, type SourceChannel } from '../data/request-source';
import { SourceRef } from '../shared/source-ref';
import { CHANNEL_LABELS } from '../shared/source-labels';
import { TranslatePipe, labels, locale, t } from '../i18n/i18n';
import type { ConversationEntry } from './conversation.model';

/** A new communication from the form; the popup adds the request. */
export type DraftMessage = Omit<NewMessage, 'requestId'>;

const KIND_LABELS = labels<MessageKind>({
  message: 'Messaggio o mail',
  transcript: 'Trascrizione di una call',
  notes: 'Appunti di una cosa detta a voce',
});

const CARD_LABELS = labels<MessageKind>({
  message: 'Messaggio',
  transcript: 'Trascrizione',
  notes: 'A voce',
});

/** Bodies longer than this start folded, with «Mostra tutto». */
const LONG = 700;

/** The colours of the names, one per person in order of appearance (all pass 4.5:1). */
const NAME_COLORS = 4;

/** `YYYY-MM-DDTHH:mm` in local time, for `<input type="datetime-local">`. */
function localInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * The «Conversazione» tab (issue #124, canvas C with the chat of B): the text of the request
 * first, then every communication by time. Messages are bubbles, Simone's on the right and the
 * others on the left with their name; transcripts and notes are cards across the width. Each
 * shows the questions it asked, with their state, and the answers it gave.
 */
@Component({
  selector: 'app-request-conversation',
  imports: [NgTemplateOutlet, SourceRef, TranslatePipe],
  templateUrl: './request-conversation.html',
  styleUrl: './request-conversation.css',
})
export class RequestConversation {
  readonly entries = input.required<ConversationEntry[]>();
  /** The number of the request, for the R13.3 badges. */
  readonly requestNumber = input<number | null>(null);
  readonly lastPosition = input<number | null>(null);
  /** The channel of the request: the default for a new communication. */
  readonly defaultChannel = input<SourceChannel | null>(null);
  readonly saving = input(false);
  readonly add = output<DraftMessage>();

  protected readonly kinds = Object.keys(KIND_LABELS) as MessageKind[];
  protected readonly kindLabels = KIND_LABELS;
  protected readonly cardLabels = CARD_LABELS;
  protected readonly channels = SOURCE_CHANNELS;
  protected readonly channelLabels = CHANNEL_LABELS;

  protected readonly unfolded = signal<ReadonlySet<string>>(new Set());
  protected readonly formOpen = signal(false);
  protected readonly formError = signal<string | null>(null);

  // The form, as plain signals: one communication at a time.
  protected readonly kind = signal<MessageKind>('message');
  protected readonly fromMe = signal(false);
  protected readonly author = signal('');
  protected readonly recipients = signal('');
  protected readonly channel = signal<SourceChannel | ''>('');
  protected readonly subject = signal('');
  protected readonly when = signal('');
  protected readonly body = signal('');

  /** A colour index per author, in order of appearance. */
  private readonly colors = computed(() => {
    const map = new Map<string, number>();
    for (const e of this.entries()) {
      if (!e.fromMe && e.author && !map.has(e.author)) {
        map.set(e.author, map.size % NAME_COLORS);
      }
    }
    return map;
  });

  protected nameClass(entry: ConversationEntry): string {
    if (entry.fromMe || !entry.author) {
      return 'name';
    }
    return `name name--${this.colors().get(entry.author) ?? 0}`;
  }

  protected who(entry: ConversationEntry): string {
    return entry.fromMe ? t('Tu') : (entry.author ?? '');
  }

  protected isLong(entry: ConversationEntry): boolean {
    return entry.body.length > LONG && !this.unfolded().has(entry.id);
  }

  protected shown(entry: ConversationEntry): string {
    return this.isLong(entry) ? `${entry.body.slice(0, LONG).trimEnd()}…` : entry.body;
  }

  protected unfold(entry: ConversationEntry): void {
    this.unfolded.set(new Set([...this.unfolded(), entry.id]));
  }

  protected day(entry: ConversationEntry): string {
    const date = new Date(entry.sentAt);
    return Number.isNaN(date.getTime())
      ? ''
      : new Intl.DateTimeFormat(locale(), {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        }).format(date);
  }

  protected time(entry: ConversationEntry): string {
    // The text of the request has only its day: no time to show.
    if (entry.id === 'source') {
      return '';
    }
    const date = new Date(entry.sentAt);
    return Number.isNaN(date.getTime())
      ? ''
      : new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(date);
  }

  protected meta(entry: ConversationEntry): string {
    return [this.time(entry), entry.channel ? CHANNEL_LABELS[entry.channel] : null]
      .filter(Boolean)
      .join(' · ');
  }

  protected openForm(): void {
    this.kind.set('message');
    this.fromMe.set(false);
    this.author.set('');
    this.recipients.set('');
    this.channel.set(this.defaultChannel() ?? '');
    this.subject.set('');
    this.when.set(localInput(new Date()));
    this.body.set('');
    this.formError.set(null);
    this.formOpen.set(true);
  }

  protected cancel(): void {
    this.formOpen.set(false);
  }

  protected save(event: Event): void {
    event.preventDefault();
    const body = this.body().trim();
    const author = this.author().trim();
    const sentAt = new Date(this.when());
    if (body === '') {
      this.formError.set(t('Scrivi il testo della comunicazione.'));
      return;
    }
    if (this.kind() === 'message' && !this.fromMe() && author === '') {
      this.formError.set(t('Scrivi chi ha mandato il messaggio, o scegli «Io».'));
      return;
    }
    if (Number.isNaN(sentAt.getTime())) {
      this.formError.set(t('Scegli quando è stata mandata.'));
      return;
    }
    this.formError.set(null);
    this.add.emit({
      kind: this.kind(),
      fromMe: this.fromMe(),
      author: this.fromMe() ? null : author || null,
      recipients: this.recipients()
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean),
      channel: this.channel() || null,
      subject: this.subject().trim() || null,
      sentAt: sentAt.toISOString(),
      body,
    });
  }

  /** Called by the popup once the communication is saved. */
  closeForm(): void {
    this.formOpen.set(false);
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
