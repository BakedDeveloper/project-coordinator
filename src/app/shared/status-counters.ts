import { Component, computed, input, output } from '@angular/core';

import type { GroupCounts, ProgressGroup } from '../data/requests.service';
import { TranslatePipe, t } from '../i18n/i18n';
import { GroupIcon } from './group-icon';
import { GROUP_ORDER, barLabel, groupCount, groupCountLabel } from '../project/requests.model';

/** One task in the row of icons: its number in the request and its group. */
export interface StatusTask {
  id: string;
  position: number | null;
  group: ProgressGroup;
  title: string;
}

/** The tasks of one request in the project row: «R13», «R14», «altri». */
export interface StatusTaskGroup {
  key: string;
  label: string;
  tasks: readonly StatusTask[];
}

/**
 * The state of a request, a section or a project (issue #128, canvas board D3): the total, then
 * one counter per progress group with at least one task, each with its icon. The groups come from
 * the database (`v_task_groups`); nothing is recomputed here.
 *
 * On hover, or when the button around it has the keyboard focus, the counters turn into one icon
 * per task, in the request's order, in **exactly the same space**: the row is drawn over the
 * counters, so nothing around it moves. A project gives its tasks grouped by request.
 *
 * It sits inside the button that opens the request or the section, so it is not a control
 * itself; without tasks it asks for them (`wanted`) the first time the pointer is over it.
 */
@Component({
  selector: 'app-status-counters',
  host: { '(mouseenter)': 'ask()' },
  template: `
    <span class="total" aria-hidden="true"
      ><strong>{{ counts().total }}</strong
      ><span class="total__word">{{ 'task' | t }}</span></span
    >
    <span class="stack" [class.stack--hover]="hasRow()" aria-hidden="true">
      <span class="base">
        @if (allDone()) {
          <span class="all-done"
            ><svg class="solid" viewBox="0 0 16 16">
              <circle cx="8" cy="8" r="7" />
              <path d="M4.8 8.3l2.1 2.1 4.3-4.5" /></svg
            >{{ 'tutto fatto' | t }}</span
          >
        } @else {
          @for (c of counters(); track c.group) {
            <span class="counter"
              ><app-group-icon [group]="c.group" /><strong>{{ c.n }}</strong> {{ c.word }}</span
            >
          }
        }
      </span>
      @if (hasRow()) {
        <span class="row">
          @if (groups(); as list) {
            @for (g of list; track g.key) {
              <span class="row__group" [style.flex-grow]="g.tasks.length">
                <span class="row__label">{{ g.label }}</span>
                <span class="row__icons">
                  @for (task of g.tasks; track task.id) {
                    <span class="cell" [title]="task.title"
                      ><app-group-icon [group]="task.group"
                    /></span>
                  }
                </span>
              </span>
            }
          } @else {
            @for (task of tasks(); track task.id) {
              <span class="cell" [title]="task.title"
                ><app-group-icon [group]="task.group" /><span class="cell__number">{{
                  task.position === null ? '' : '.' + task.position
                }}</span></span
              >
            }
          }
        </span>
      }
    </span>
    <span class="visually-hidden">{{ spoken() }}</span>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.625rem;
      max-width: 100%;
      font-size: 0.8125rem;
      line-height: 1.2;
    }
    .total {
      display: inline-flex;
      flex-direction: column;
      align-items: flex-start;
      padding-right: 0.625rem;
      border-right: 1px solid var(--color-border);
      line-height: 1.05;
    }
    .total strong {
      font-size: 1rem;
    }
    .total__word {
      font-size: 0.6875rem;
      color: var(--color-text-secondary);
    }
    .stack {
      position: relative;
      display: inline-flex;
      align-items: center;
      min-width: 0;
      min-height: 2.125rem;
    }
    .base {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem 0.75rem;
    }
    .counter,
    .all-done {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      font-weight: 600;
      white-space: nowrap;
    }
    .counter strong {
      font-weight: 800;
    }
    .all-done {
      color: var(--color-status-done);
      font-weight: 800;
    }
    .solid {
      flex: none;
      width: 1.375rem;
      height: 1.375rem;
    }
    .solid circle {
      fill: var(--color-status-done);
    }
    .solid path {
      fill: none;
      stroke: var(--color-on-status);
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .row {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      gap: 0.125rem;
      visibility: hidden;
    }
    .stack--hover:hover .row,
    :host-context(button:focus-visible) .stack--hover .row {
      visibility: visible;
    }
    .stack--hover:hover .base,
    :host-context(button:focus-visible) .stack--hover .base {
      visibility: hidden;
    }
    .cell {
      flex: 1 1 0;
      min-width: 0;
      max-width: 1.375rem;
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      gap: 1px;
    }
    .cell app-group-icon {
      width: 100%;
      max-width: 1.125rem;
      height: auto;
      aspect-ratio: 1;
    }
    .cell__number {
      max-width: 100%;
      overflow: hidden;
      font-size: 0.5625rem;
      font-weight: 700;
      color: var(--color-text-secondary);
    }
    .row__group {
      flex-basis: 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding-left: 0.25rem;
      border-left: 2px solid var(--color-border);
    }
    .row__label {
      overflow: hidden;
      font-size: 0.625rem;
      font-weight: 800;
      color: var(--color-ref-text);
      white-space: nowrap;
    }
    .row__icons {
      display: flex;
      gap: 1px;
    }
    .row__icons .cell {
      max-width: 1rem;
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
  imports: [TranslatePipe, GroupIcon],
})
export class StatusCounters {
  readonly counts = input.required<GroupCounts>();
  /** The tasks in the request's order, for the row of icons; null: not loaded yet. */
  readonly tasks = input<readonly StatusTask[] | null>(null);
  /** The tasks grouped by request, for a project or a section; it wins over `tasks`. */
  readonly groups = input<readonly StatusTaskGroup[] | null>(null);
  /** The pointer is over the counters and there are no tasks to show yet. */
  readonly wanted = output<void>();

  protected readonly allDone = computed(
    () => this.counts().total > 0 && this.counts().done === this.counts().total,
  );

  protected readonly counters = computed(() =>
    GROUP_ORDER.map((group) => ({ group, n: groupCount(this.counts(), group) }))
      .filter((c) => c.n > 0)
      .map((c) => ({
        ...c,
        word: groupCountLabel(c.group, c.n).replace(/^\d+\s*/, ''),
      })),
  );

  protected readonly hasRow = computed(
    () => (this.groups()?.length ?? 0) > 0 || (this.tasks()?.length ?? 0) > 0,
  );

  /** «10 task: 2 fatti, 4 si possono fare»: what the counters say, for screen readers. */
  protected readonly spoken = computed(() =>
    this.counts().total === 0
      ? barLabel(this.counts())
      : `${this.counts().total} ${t('task')}: ${barLabel(this.counts())}`,
  );

  protected ask(): void {
    if (this.groups() === null && this.tasks() === null) {
      this.wanted.emit();
    }
  }
}
