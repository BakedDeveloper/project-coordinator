import { Component, computed, inject, signal } from '@angular/core';
import { CdkDrag, CdkDropList, type CdkDragDrop } from '@angular/cdk/drag-drop';

import {
  SCOPE_FILTERS,
  formatShortDate,
  projectColor,
  toIsoDate,
  type ScopeFilter,
} from '../all-projects/all-projects.model';
import { DayPlanService, type TodayData } from '../data/day-plan.service';
import { TranslatePipe, TranslatePluralPipe, locale, t } from '../i18n/i18n';
import { CLOCK } from '../shared/clock';
import { ProjectBadge } from '../shared/project-badge';
import { afterDetailChanges } from '../task-detail/task-detail-nav';
import { TodayGroupView } from './today-group';
import {
  checkpointDays,
  movePlanGroup,
  planGroups,
  planTotals,
  suggestionGroups,
  type TodayGroup,
} from './today.model';

type LoadState = 'loading' | 'ready' | 'error';
type Popup = 'checkpoints' | 'ask' | null;

const EMPTY: TodayData = {
  tasks: new Map(),
  suggestions: [],
  plan: [],
  requests: new Map(),
  checkpoints: [],
  toAsk: [],
  focus: [],
};

/**
 * Oggi (issue #31, canvas board Oggi): on the left the suggestions of the database (levels 1 and
 * 2 of `v_priorities`), on the right the plan of today in the order chosen by hand. Both grouped
 * by request. The order of the plan is a choice of the day: it changes no priority.
 */
@Component({
  selector: 'app-today-page',
  // Esc closes the box of Checkpoint or Da chiedere wherever the focus is.
  host: { '(document:keydown.escape)': 'popup.set(null)' },
  imports: [CdkDrag, CdkDropList, ProjectBadge, TodayGroupView, TranslatePipe, TranslatePluralPipe],
  templateUrl: './today.page.html',
  styleUrl: './today.page.css',
})
export class TodayPage {
  private readonly service = inject(DayPlanService);
  private readonly clock = inject(CLOCK);

  protected readonly scopes = SCOPE_FILTERS;
  protected readonly color = projectColor;
  protected readonly state = signal<LoadState>('loading');
  protected readonly saveFailed = signal(false);
  protected readonly busy = signal(false);
  protected readonly data = signal<TodayData>(EMPTY);
  protected readonly today = signal(toIsoDate(this.clock()));
  protected readonly scope = signal<ScopeFilter>('all');
  protected readonly projectId = signal<string | null>(null);
  protected readonly popup = signal<Popup>(null);
  protected readonly suggestionsHidden = signal(false);
  private readonly closed = signal<ReadonlySet<string>>(new Set());

  protected readonly dateLine = computed(() => {
    const [y, m, d] = this.today().split('-').map(Number);
    return new Intl.DateTimeFormat(locale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(new Date(y, m - 1, d));
  });

  protected readonly suggestions = computed(() =>
    suggestionGroups(this.data(), { scope: this.scope(), projectId: this.projectId() }),
  );
  protected readonly plan = computed(() => planGroups(this.data()));
  protected readonly totals = computed(() => planTotals(this.data()));
  protected readonly suggestedCount = computed(() => this.data().suggestions.length);

  /** The projects with a suggestion in the scope, for the chips. */
  protected readonly projects = computed(() => {
    const seen = new Map<string, { id: string; name: string; color: string }>();
    for (const s of this.data().suggestions) {
      const task = this.data().tasks.get(s.taskId);
      if (task && (this.scope() === 'all' || task.projectScope === this.scope())) {
        seen.set(task.projectId, {
          id: task.projectId,
          name: task.projectName,
          color: projectColor(task.projectId, task.projectColor),
        });
      }
    }
    return [...seen.values()];
  });

  protected readonly checkpoints = computed(() =>
    this.data().checkpoints.map((c) => ({
      ...c,
      ...checkpointDays(c, this.today()),
      date: formatShortDate(c.dueDate),
      color: projectColor(c.projectId, c.projectColor),
    })),
  );
  protected readonly toAskCount = computed(() =>
    this.data().toAsk.reduce((sum, p) => sum + p.toAsk, 0),
  );

  constructor() {
    void this.load();
    afterDetailChanges(() => void this.load());
  }

  protected async load(): Promise<void> {
    if (this.state() !== 'ready') {
      this.state.set('loading');
    }
    try {
      this.data.set(await this.service.load());
      this.today.set(toIsoDate(this.clock()));
      this.state.set('ready');
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.state.set('error');
    }
  }

  protected chooseScope(scope: ScopeFilter): void {
    this.scope.set(scope);
    this.projectId.set(null);
  }

  protected chooseProject(id: string): void {
    this.projectId.set(this.projectId() === id ? null : id);
  }

  protected togglePopup(which: Exclude<Popup, null>): void {
    this.popup.set(this.popup() === which ? null : which);
  }

  protected isClosed(group: TodayGroup, column: string): boolean {
    return this.closed().has(column + group.key);
  }

  protected toggleGroup(group: TodayGroup, column: string): void {
    const key = column + group.key;
    const next = new Set(this.closed());
    if (!next.delete(key)) {
      next.add(key);
    }
    this.closed.set(next);
  }

  protected anyOpen(groups: readonly TodayGroup[], column: string): boolean {
    return groups.some((g) => !this.isClosed(g, column));
  }

  protected allLabel(groups: readonly TodayGroup[], column: string): string {
    return this.anyOpen(groups, column) ? t('Chiudi tutte') : t('Apri tutte');
  }

  protected toggleAll(groups: readonly TodayGroup[], column: string): void {
    const close = this.anyOpen(groups, column);
    const next = new Set(this.closed());
    for (const g of groups) {
      if (close) {
        next.add(column + g.key);
      } else {
        next.delete(column + g.key);
      }
    }
    this.closed.set(next);
  }

  protected add(ids: string[]): void {
    const fresh = ids.filter((id) => !this.data().plan.includes(id));
    void this.save(() => this.service.add(fresh, this.data().plan.length));
  }

  protected remove(ids: string[]): void {
    void this.save(() => this.service.remove(ids));
  }

  protected move(index: number, delta: -1 | 1): void {
    this.reorder(index, index + delta);
  }

  protected dropped(event: CdkDragDrop<unknown>): void {
    this.reorder(event.previousIndex, event.currentIndex);
  }

  private reorder(from: number, to: number): void {
    const groups = this.plan();
    if (from === to || to < 0 || to >= groups.length) {
      return;
    }
    const order = movePlanGroup(groups, from, to);
    // On screen at once; saved behind.
    this.data.set({ ...this.data(), plan: order });
    void this.save(() => this.service.reorder(order));
  }

  private async save(write: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.saveFailed.set(false);
    try {
      await write();
    } catch {
      this.saveFailed.set(true);
    }
    await this.load();
    this.busy.set(false);
  }
}
