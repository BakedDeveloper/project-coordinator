import { Component, input } from '@angular/core';

import type { TaskStatus } from '../data/task-detail.service';
import { StatusLabel } from '../shared/status-label';
import { TranslatePipe } from '../i18n/i18n';

/** One line of the history of a task (issue #106): when, who, what. */
export interface HistoryLine {
  when: string;
  who: string;
  /** A status move, drawn with the status labels (issue #116); null when none. */
  move: { from: TaskStatus; to: TaskStatus } | null;
  /** The rest of the change in words; empty when the move says it all. */
  what: string;
}

/** The history of a task in its detail popup, newest first, from `activity_log`. */
@Component({
  selector: 'app-task-history',
  imports: [TranslatePipe, StatusLabel],
  template: `
    <h3 class="label" id="task-detail-history">{{ 'Cronologia' | t }}</h3>
    <ol class="history" aria-labelledby="task-detail-history">
      @for (h of lines(); track $index) {
        <li class="history__item">
          <span class="history__when">{{ h.when }}</span>
          <span class="history__what"
            ><b>{{ h.who }}</b>
            @if (h.move; as m) {
              {{ "l'ha spostato da" | t }} <app-status [status]="m.from" /> {{ 'a' | t }}
              <app-status [status]="m.to" />{{ h.what ? ',' : '' }}
            }
            {{ h.what }}</span
          >
        </li>
      }
    </ol>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
    }
    .label {
      margin: 0;
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .history {
      display: grid;
      gap: 0.375rem;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 0.875rem;
    }
    .history__item {
      display: grid;
      grid-template-columns: 5.5rem 1fr;
      gap: 0.5rem;
    }
    .history__when {
      color: var(--color-text-secondary);
    }
    .history__what {
      line-height: 1.8;
    }
  `,
})
export class TaskHistory {
  readonly lines = input.required<readonly HistoryLine[]>();
}
