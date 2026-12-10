import { Component, computed, input, output } from '@angular/core';

import type { GroupCounts } from '../data/requests.service';
import { plural, t } from '../i18n/i18n';
import { GROUP_ORDER, groupCount, groupCountLabel } from '../project/requests.model';
import { GroupIcon } from '../shared/group-icon';
import type { StatusTask } from '../shared/status-counters';

/** The colour of the ring by how many tasks are left (issue #130). */
export type RingTone = 'none' | 'few' | 'some' | 'many';

/** 0 left: green; 1–2: blue; 3–5: amber; 6 or more: red. */
export function ringTone(counts: Pick<GroupCounts, 'total' | 'done'>): RingTone {
  const left = Math.max(counts.total - counts.done, 0);
  if (left === 0) {
    return 'none';
  }
  if (left <= 2) {
    return 'few';
  }
  return left <= 5 ? 'some' : 'many';
}

/** Length of the circle (r = 7) drawn by the ring. */
const CIRCLE = 2 * Math.PI * 7;

/**
 * The state of a request on the board (issue #130, canvas board E2, variant A): a small ring that
 * fills with the done tasks of the whole request, «2/8», at the end of the line under its title
 * (in a narrow column the title keeps the whole width). Its colour says
 * how many tasks are left.
 *
 * On hover, or when the heading around it has the keyboard focus, a box opens over the board with
 * the counters in words and one icon per task: nothing under it moves. The ring sits inside the
 * heading button, so it is not a control itself; without tasks it asks for them (`wanted`).
 */
@Component({
  selector: 'app-request-ring',
  imports: [GroupIcon],
  host: { '(mouseenter)': 'ask()', '[attr.data-tone]': 'tone()' },
  template: `
    <span class="ring" aria-hidden="true"
      ><svg viewBox="0 0 18 18">
        <circle class="ring__track" cx="9" cy="9" r="7" />
        <circle class="ring__fill" cx="9" cy="9" r="7" [attr.stroke-dasharray]="dash()" /></svg
      >{{ counts().done }}/{{ counts().total }}</span
    >
    <span class="visually-hidden">{{ spoken() }}</span>
    <span class="pop" aria-hidden="true">
      <strong class="pop__head">{{ head() }}</strong>
      @for (c of counters(); track c.group) {
        <span class="pop__counter"
          ><app-group-icon [group]="c.group" /><strong>{{ c.n }}</strong> {{ c.word }}</span
        >
      }
      @if (tasks(); as list) {
        @if (list.length > 0) {
          <span class="pop__row">
            @for (task of list; track task.id) {
              <span class="cell" [title]="task.title"
                ><app-group-icon [group]="task.group" /><span class="cell__number">{{
                  task.position === null ? '' : '.' + task.position
                }}</span></span
              >
            }
          </span>
        }
      }
    </span>
  `,
  styles: `
    /* Not positioned: the box opens under the whole heading around it, which is, so it stays
       inside the column wherever the ring wraps to. */
    :host {
      --tone: var(--color-status-todo);
      display: inline-flex;
      flex: none;
      font-size: 0.8125rem;
      font-weight: 700;
      line-height: 1.2;
    }
    :host([data-tone='none']) {
      --tone: var(--color-status-done);
    }
    :host([data-tone='some']) {
      --tone: var(--color-status-in-progress);
    }
    :host([data-tone='many']) {
      --tone: var(--color-status-blocked);
    }
    .ring {
      display: inline-flex;
      align-items: center;
      gap: 0.3125rem;
      padding: 0.125rem 0.4375rem 0.125rem 0.25rem;
      border: 1px solid var(--color-border);
      border-radius: 999px;
      background: var(--color-surface);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    svg {
      width: 1.125rem;
      height: 1.125rem;
      transform: rotate(-90deg);
    }
    circle {
      fill: none;
      stroke-width: 3;
    }
    .ring__track {
      stroke: var(--color-status-track);
    }
    .ring__fill {
      stroke: var(--tone);
    }
    .pop {
      position: absolute;
      z-index: 5;
      top: calc(100% - 0.25rem);
      right: 0;
      left: 0;
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      padding: 0.625rem 0.75rem;
      border: 1px solid var(--color-border);
      border-radius: 0.625rem;
      background: var(--color-surface);
      box-shadow: 0 0.375rem 1.125rem var(--color-shadow);
      font-weight: 500;
      visibility: hidden;
    }
    :host(:hover) .pop,
    :host-context(button:focus-visible) .pop {
      visibility: visible;
    }
    :host(:hover) .ring,
    :host-context(button:focus-visible) .ring {
      border-color: var(--color-accent);
    }
    .pop__head {
      font-weight: 700;
    }
    .pop__counter {
      display: inline-flex;
      align-items: center;
      gap: 0.3125rem;
    }
    .pop__counter strong {
      font-weight: 800;
    }
    .pop__row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.125rem;
      padding-top: 0.375rem;
      border-top: 1px solid var(--color-border);
    }
    .cell {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      gap: 1px;
      width: 1.375rem;
    }
    .cell__number {
      font-size: 0.5625rem;
      font-weight: 700;
      color: var(--color-text-secondary);
    }
    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
})
export class RequestRing {
  readonly counts = input.required<GroupCounts>();
  /** The number of the request, for the spoken text «R13: …». */
  readonly number = input<number | null>(null);
  /** The tasks in the request's order, for the row of icons; null: not loaded yet. */
  readonly tasks = input<readonly StatusTask[] | null>(null);
  /** The pointer is over the ring and there are no tasks to show yet. */
  readonly wanted = output<void>();

  protected readonly tone = computed(() => ringTone(this.counts()));

  protected readonly dash = computed(() => {
    const { done, total } = this.counts();
    const filled = total > 0 ? (Math.min(done, total) / total) * CIRCLE : 0;
    return `${filled.toFixed(2)} ${CIRCLE.toFixed(2)}`;
  });

  private readonly left = computed(() => {
    const left = Math.max(this.counts().total - this.counts().done, 0);
    return plural(left, 'ne manca 1', 'ne mancano {n}');
  });

  /** «2 di 8 fatti · ne mancano 6», or «tutto fatto». */
  protected readonly head = computed(() => {
    const { done, total } = this.counts();
    if (total > 0 && done >= total) {
      return t('tutto fatto');
    }
    return `${t('{done} di {total} fatti', { done, total })} · ${this.left()}`;
  });

  protected readonly spoken = computed(() => {
    const n = this.number();
    const prefix = n === null ? '' : `R${n}: `;
    return `${prefix}${this.head().replace(' · ', ', ')}`;
  });

  protected readonly counters = computed(() =>
    GROUP_ORDER.map((group) => ({ group, n: groupCount(this.counts(), group) }))
      .filter((c) => c.n > 0)
      .map((c) => ({ ...c, word: groupCountLabel(c.group, c.n).replace(/^\d+\s*/, '') })),
  );

  protected ask(): void {
    if (this.tasks() === null) {
      this.wanted.emit();
    }
  }
}
