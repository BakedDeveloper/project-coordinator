import { Component, computed, input, output, signal } from '@angular/core';

import { SourceRef } from '../shared/source-ref';
import { whenText } from '../task-detail/task-detail.model';
import { TranslatePipe, TranslatePluralPipe } from '../i18n/i18n';
import { draftMessage, type OpenItem, type PersonOpen } from './conversation.model';

/** «Segna come chieste»: the text sent to one person and the questions it asked. */
export interface AskedEvent {
  person: PersonOpen;
  items: OpenItem[];
  body: string;
}

/**
 * The «Aperto» tab of the request (issue #124, canvas «Conversazione della richiesta», C):
 * for each person, what is still to ask and what was asked without an answer. The questions to
 * ask are chosen with a checkbox, shown as a message ready to paste and copied; «Segna come
 * chieste» records the message once Simone has sent it.
 */
@Component({
  selector: 'app-request-open',
  imports: [SourceRef, TranslatePipe, TranslatePluralPipe],
  templateUrl: './request-open.html',
  styleUrl: './request-open.css',
})
export class RequestOpen {
  readonly people = input.required<PersonOpen[]>();
  readonly requestDate = input<string | null>(null);
  /** The number of the request, for the R13.3 badges. */
  readonly requestNumber = input<number | null>(null);
  readonly lastPosition = input<number | null>(null);
  /** The ids of the questions being saved as asked: their buttons wait. */
  readonly saving = input(false);
  readonly asked = output<AskedEvent>();

  /** The questions left out of the message, by id: all are in at first. */
  private readonly leftOut = signal<ReadonlySet<string>>(new Set());
  /** The person whose message was just copied. */
  protected readonly copiedFor = signal<string | null>(null);

  protected readonly drafts = computed(() => {
    const out = this.leftOut();
    return new Map(
      this.people().map((p) => {
        const chosen = p.toAsk.filter((o) => !out.has(o.item.id));
        return [
          p.personId,
          {
            chosen,
            text: chosen.length > 0 ? draftMessage(p.personName, chosen, this.requestDate()) : '',
          },
        ];
      }),
    );
  });

  /** «guardato 2 dic» (issue #140): when someone last looked at an awaited item. */
  protected looked(item: OpenItem): string | null {
    return item.lookedAt ? whenText(item.lookedAt, new Date()) : null;
  }

  protected isChosen(item: OpenItem): boolean {
    return !this.leftOut().has(item.item.id);
  }

  protected toggle(item: OpenItem, checked: boolean): void {
    const next = new Set(this.leftOut());
    if (checked) {
      next.delete(item.item.id);
    } else {
      next.add(item.item.id);
    }
    this.leftOut.set(next);
    this.copiedFor.set(null);
  }

  protected async copy(person: PersonOpen): Promise<void> {
    const text = this.drafts().get(person.personId)?.text ?? '';
    try {
      await navigator.clipboard.writeText(text);
      this.copiedFor.set(person.personId);
    } catch {
      this.copiedFor.set(null);
    }
  }

  protected markAsked(person: PersonOpen): void {
    const draft = this.drafts().get(person.personId);
    if (draft && draft.chosen.length > 0) {
      this.asked.emit({ person, items: draft.chosen, body: draft.text });
    }
  }
}
