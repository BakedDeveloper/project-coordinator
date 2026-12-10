import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import { BoardPage } from '../board/board.page';
import { CalendarPage } from '../calendar/calendar.page';
import { TasksPage } from '../tasks/tasks.page';
import { TranslatePipe, labels } from '../i18n/i18n';

/** The three ways to look at the work. */
export type WorkMode = 'board' | 'elenco' | 'calendario';

export const WORK_MODES: readonly WorkMode[] = ['board', 'elenco', 'calendario'];

const MODE_LABELS: Readonly<Record<WorkMode, string>> = labels({
  board: 'Board',
  elenco: 'Elenco',
  calendario: 'Calendario',
});

/**
 * Lavoro (issue #134, canvas board «Lavoro»): Board, Elenco and Calendario as three modes of one
 * page. The mode is in the address (`?modo=elenco`); the board when it says nothing. The same
 * filters apply in the three, saved ones and the request filter (`?filtro-richiesta=`).
 */
@Component({
  selector: 'app-work-page',
  imports: [TranslatePipe, BoardPage, TasksPage, CalendarPage],
  template: `
    <div class="head">
      <h1 class="head__title">{{ 'Lavoro' | t }}</h1>
      <span class="modes" role="group" [attr.aria-label]="'Modo' | t">
        @for (m of modes; track m) {
          <button type="button" [attr.aria-pressed]="mode() === m" (click)="choose(m)">
            {{ modeLabels[m] }}
          </button>
        }
      </span>
    </div>
    @switch (mode()) {
      @case ('elenco') {
        <app-tasks-page [embedded]="true" />
      }
      @case ('calendario') {
        <app-calendar-page [embedded]="true" />
      }
      @default {
        <app-board-page [embedded]="true" />
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.75rem 1rem;
      margin-bottom: 1.5rem;
    }
    .head__title {
      margin: 0;
      font-size: 1.5rem;
    }
    .modes {
      display: inline-flex;
      padding: 0.1875rem;
      border-radius: 0.625rem;
      background: var(--color-surface-muted);
    }
    .modes button {
      min-height: 2.5rem;
      padding: 0.25rem 1rem;
      border: 0;
      border-radius: 0.5rem;
      background: transparent;
      color: var(--color-text-secondary);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .modes button[aria-pressed='true'] {
      background: var(--color-surface);
      color: var(--color-text);
      box-shadow: 0 1px 2px var(--color-shadow);
    }
  `,
})
export class WorkPage {
  private readonly router = inject(Router);
  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap, {
    requireSync: true,
  });

  protected readonly modes = WORK_MODES;
  protected readonly modeLabels = MODE_LABELS;
  protected readonly mode = computed<WorkMode>(() => {
    const value = this.params().get('modo');
    return value === 'elenco' || value === 'calendario' ? value : 'board';
  });

  /** Another mode: the filters, the request filter and the rest of the address stay. */
  protected choose(mode: WorkMode): void {
    void this.router.navigate([], {
      queryParams: { modo: mode === 'board' ? null : mode },
      queryParamsHandling: 'merge',
    });
  }
}
