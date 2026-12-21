import { Component, computed, inject, input, output, signal } from '@angular/core';
import { CdkDragHandle } from '@angular/cdk/drag-drop';

import { projectColor } from '../all-projects/all-projects.model';
import { TranslatePipe, TranslatePluralPipe, plural, t } from '../i18n/i18n';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { ProjectBadge } from '../shared/project-badge';
import { SourceRef } from '../shared/source-ref';
import { StatusLabel } from '../shared/status-label';
import { TaskDetailNav } from '../task-detail/task-detail-nav';
import { TodayRing } from './today-ring';
import { notPlanned, reasonText, type TodayGroup, type TodayRow } from './today.model';

/**
 * A request of the Oggi page with its tasks (canvas board Oggi): in «Suggeriti» the suggested
 * tasks with why and «+ Aggiungi», in «Piano di oggi» the picked ones with their state and «×».
 * Under both, «Tutti i N task della richiesta» lists every task to add the others too.
 */
@Component({
  selector: 'app-today-group',
  imports: [
    CdkDragHandle,
    ProjectBadge,
    SourceRef,
    StatusLabel,
    TodayRing,
    TranslatePipe,
    TranslatePluralPipe,
  ],
  templateUrl: './today-group.html',
  styleUrl: './today-group.css',
})
export class TodayGroupView {
  private readonly taskNav = inject(TaskDetailNav);
  private readonly requestNav = inject(RequestDetailNav);

  readonly group = input.required<TodayGroup>();
  readonly mode = input.required<'suggestions' | 'plan'>();
  readonly today = input.required<string>();
  readonly closed = input(false);
  /** In the plan: where the group is, to offer Su and Giù. */
  readonly index = input(0);
  readonly count = input(1);
  /** A change is being saved: the buttons wait. */
  readonly busy = input(false);

  readonly toggleClosed = output();
  readonly add = output<string[]>();
  readonly remove = output<string[]>();
  readonly move = output<-1 | 1>();

  protected readonly allOpen = signal(false);
  protected readonly color = projectColor;

  protected readonly title = computed(() => this.group().request?.title ?? t('Senza richiesta'));
  protected readonly suggestedRows = computed(() =>
    this.group().all.filter((r) => r.suggestion !== null),
  );
  /** In «Suggeriti»: the suggested tasks of the request still to add. */
  protected readonly toAdd = computed(() => notPlanned(this.group().rows));
  protected readonly allIn = computed(
    () => this.group().rows.length > 0 && this.group().rows.every((r) => r.planned),
  );
  /** The open tasks of the request not suggested and not planned: «+ Tutti gli altri aperti». */
  protected readonly rest = computed(() =>
    notPlanned(this.group().all.filter((r) => r.suggestion === null)),
  );
  protected readonly extraRows = computed(() =>
    this.group().all.filter(
      (r) => r.suggestion === null && (r.task.status !== 'done' || r.planned),
    ),
  );

  protected readonly spokenLeft = computed(() => {
    const c = this.group().counts;
    return t('{open} di {total} da fare nella richiesta', { open: c.open, total: c.total });
  });
  protected readonly spokenPlan = computed(() => {
    const c = this.group().counts;
    return t('{n} di {total} da fare oggi: {a} suggeriti e {b} aggiuntivi', {
      n: c.suggestedToday + c.additionalToday,
      total: c.pickable,
      a: c.suggestedToday,
      b: c.additionalToday,
    });
  });
  protected readonly spokenDone = computed(() => {
    const c = this.group().counts;
    return t('{done} di {n} fatti oggi', { done: c.doneToday, n: c.planned });
  });

  protected reason(row: TodayRow): string {
    return row.suggestion ? reasonText(row.suggestion, this.today()) : '';
  }

  protected addSuggested(): void {
    if (this.allIn()) {
      this.remove.emit(this.group().rows.map((r) => r.task.id));
    } else {
      this.add.emit(this.toAdd());
    }
  }

  protected toggle(row: TodayRow): void {
    if (row.planned) {
      this.remove.emit([row.task.id]);
    } else {
      this.add.emit([row.task.id]);
    }
  }

  protected allLabel(): string {
    const n = this.group().rows.length;
    return this.allIn()
      ? plural(n, '✓ Il task suggerito è nel piano', '✓ I {n} task suggeriti sono nel piano')
      : plural(
          n,
          '☆ Aggiungi al piano il task suggerito',
          '☆ Aggiungi al piano i {n} task suggeriti',
        );
  }

  protected planned(rows: readonly TodayRow[]): number {
    return rows.filter((r) => r.planned).length;
  }

  protected openTask(id: string, event: Event): void {
    this.taskNav.open(id, event.currentTarget as HTMLElement);
  }

  protected openRequest(event: Event): void {
    const request = this.group().request;
    if (request) {
      this.requestNav.open(request.id, event.currentTarget as HTMLElement);
    }
  }
}
