import { Component, computed, inject, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { LucideFlag, LucideHourglass } from '@lucide/angular';

import { projectColor } from '../all-projects/all-projects.model';
import type { CalendarItem } from '../data/calendar.service';
import { SourceRef } from '../shared/source-ref';
import { OriginMark } from '../shared/origin-mark';
import { TaskDetailNav } from '../task-detail/task-detail-nav';
import { TranslatePipe } from '../i18n/i18n';

/**
 * One item of the calendar (issue #71): the project's short name in its colour, an icon for a
 * checkpoint or a question to ask, and the title. A task or a question opens the task detail;
 * a checkpoint is plain text. Red when its date has passed.
 */
@Component({
  selector: 'app-calendar-chip',
  imports: [TranslatePipe, NgTemplateOutlet, LucideFlag, LucideHourglass, SourceRef, OriginMark],
  template: `
    @let i = item();
    @if (i.taskId; as taskId) {
      <button
        #opener
        type="button"
        class="chip"
        [class.chip--late]="late()"
        [class.chip--wide]="wide()"
        (click)="detail.open(taskId, opener)"
      >
        <ng-container *ngTemplateOutlet="content" />
      </button>
    } @else {
      <span class="chip" [class.chip--late]="late()" [class.chip--wide]="wide()">
        <ng-container *ngTemplateOutlet="content" />
      </span>
    }
    <ng-template #content>
      <span class="tag" [style.background]="color()">{{ i.projectShort }}</span><span
        class="visually-hidden"
        >:
      </span>
      @if (i.kind === 'checkpoint') {
        <svg lucideFlag class="icon" aria-hidden="true"></svg>
        <span class="visually-hidden">{{ 'Checkpoint:' | t }} </span>
      } @else if (i.kind === 'waiting') {
        <svg lucideHourglass class="icon" aria-hidden="true"></svg>
      }
      <span class="text">
        @if (i.task; as task) {
          <app-origin-mark
            [requested]="task.requested"
            [person]="task.source.person"
            [kind]="task.kind"
            [bare]="true"
          />
        }
        @if (wide() && i.kind === 'task' && i.task?.requestNumber) {
          <app-source-ref [source]="i.task!.requestNumber" [position]="i.task!.requestPosition" />
        }
        {{ i.title }}</span
      >
      @if (late()) {
        <span class="visually-hidden"> {{ '(in ritardo)' | t }}</span>
      }
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .chip {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      width: 100%;
      min-width: 0;
      padding: 0.125rem 0.375rem 0.125rem 0.1875rem;
      border: 1px solid transparent;
      border-radius: 0.25rem;
      background: var(--color-surface-muted);
      color: var(--color-text);
      font: inherit;
      font-size: 0.75rem;
      line-height: 1.25;
      text-align: left;
      cursor: pointer;
    }
    span.chip {
      cursor: default;
    }
    .chip:hover {
      border-color: var(--color-border);
    }
    .chip--late {
      background: var(--color-error-surface);
      color: var(--color-status-blocked);
      font-weight: 700;
    }
    .chip--wide {
      align-items: flex-start;
      min-height: 2.75rem;
      padding: 0.5rem 0.625rem;
      border-color: var(--color-border);
      background: var(--color-surface);
      font-size: 0.875rem;
    }
    .tag {
      flex: none;
      padding: 0 0.25rem;
      border-radius: 0.1875rem;
      color: var(--color-on-project);
      font-size: 0.6875rem;
      font-weight: 700;
      line-height: 1rem;
    }
    .icon {
      flex: none;
      width: 0.75rem;
      height: 0.75rem;
    }
    .text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chip--wide .text {
      white-space: normal;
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
export class CalendarChip {
  protected readonly detail = inject(TaskDetailNav);

  readonly item = input.required<CalendarItem>();
  readonly today = input.required<string>();
  /** Full titles, on more lines: the week and the phone list. */
  readonly wide = input(false);

  protected readonly late = computed(() => this.item().date < this.today());
  protected readonly color = computed(() => projectColor(this.item().projectId, this.item().color));
}
