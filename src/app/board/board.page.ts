import { Component, computed, inject, input, signal } from '@angular/core';

import { toIsoDate } from '../all-projects/all-projects.model';
import { BoardService, type BoardTask, type PausedProject } from '../data/board.service';
import { matchesFilters, sourcePeople } from '../filters/filter.model';
import { FiltersStore } from '../filters/filters.store';
import { injectRequestFilter, matchesRequest } from '../filters/request-filter';
import { TaskFiltersBar, type FilterProject } from '../filters/task-filters';
import { CLOCK } from '../shared/clock';
import { BoardColumns } from './board-columns';
import { NewTask } from './new-task';
import { buildColumns, doneSince, type BoardFilter, type ColumnKey } from './board.model';
import { TranslatePipe } from '../i18n/i18n';

type LoadState = 'loading' | 'ready' | 'error';

const ALL: BoardFilter = { scope: 'all', projectId: null };

/**
 * Shared board of docs/viste.md: every task of every active project, by status, within the
 * filters of issue #69 (shared with the other views and saved).
 */
@Component({
  selector: 'app-board-page',
  imports: [TranslatePipe, BoardColumns, NewTask, TaskFiltersBar],
  templateUrl: './board.page.html',
  styleUrl: './board.page.css',
})
export class BoardPage {
  private readonly board = inject(BoardService);
  private readonly clock = inject(CLOCK);
  private readonly filtersStore = inject(FiltersStore);
  private readonly requestFilter = injectRequestFilter();

  /** Inside Lavoro (issue #134): the page title is Lavoro's. */
  readonly embedded = input(false);

  protected readonly state = signal<LoadState>('loading');
  protected readonly today = signal(toIsoDate(this.clock()));

  private readonly tasks = signal<BoardTask[]>([]);
  private readonly paused = signal<PausedProject[]>([]);
  private readonly since = signal(doneSince(this.clock()));
  /** The time the filters compare with: the last load. */
  private readonly now = signal(this.clock());

  private readonly allColumns = computed(() => buildColumns(this.tasks(), ALL, this.since()));
  protected readonly columns = computed(() => {
    const filters = this.filtersStore.filters();
    const request = this.requestFilter();
    const now = this.now();
    return buildColumns(
      this.tasks().filter((t) => matchesRequest(t, request) && matchesFilters(t, filters, now)),
      ALL,
      this.since(),
    );
  });
  /** The column counts before the filters, for "5 di 18 task". */
  protected readonly totals = computed(() => {
    const totals: Partial<Record<ColumnKey, number>> = {};
    for (const column of this.allColumns()) {
      totals[column.key] = column.tasks.length;
    }
    return totals;
  });
  protected readonly matchCount = computed(() =>
    this.columns().reduce((sum, column) => sum + column.tasks.length, 0),
  );

  /** Every project with tasks on the board, and the suspended ones, by name. */
  protected readonly filterProjects = computed(() => {
    const byId = new Map<string, FilterProject>();
    for (const t of this.tasks()) {
      byId.set(t.projectId, {
        id: t.projectId,
        name: t.projectName,
        color: t.projectColor,
        scope: t.projectScope,
      });
    }
    for (const p of this.paused()) {
      byId.set(p.id, { id: p.id, name: p.name, color: p.color, scope: p.scope });
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'it'));
  });
  protected readonly people = computed(() => sourcePeople(this.tasks()));
  /** The requests of the tasks on the board, for «+ Richiesta». */
  protected readonly requestIds = computed(() => [
    ...new Set(this.tasks().flatMap((t) => (t.requestId ? [t.requestId] : []))),
  ]);

  /** The suspended projects within the project and scope filters, for the top of Sospeso. */
  protected readonly pausedProjects = computed(() => {
    // A suspended project is not part of a request: with the request filter it does not show.
    if (this.requestFilter() !== null) {
      return [];
    }
    const { projects, scope } = this.filtersStore.filters();
    return this.paused().filter(
      (p) => (!scope || p.scope === scope) && (!projects || projects.includes(p.id)),
    );
  });

  constructor() {
    void this.filtersStore.load();
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      await this.read();
      this.state.set('ready');
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.state.set('error');
    }
  }

  /** After a move: reads again without the loading message, so the board stays in place. */
  protected async refresh(): Promise<void> {
    try {
      await this.read();
    } catch {
      // The move is saved; the board keeps the moved card until the next load.
    }
  }

  private async read(): Promise<void> {
    const now = this.clock();
    const [tasks, paused] = await Promise.all([this.board.load(doneSince(now)), this.readPaused()]);
    this.tasks.set(tasks);
    this.paused.set(paused);
    this.today.set(toIsoDate(now));
    this.since.set(doneSince(now));
    this.now.set(now);
  }

  /** Without the suspended projects the board still works: they just do not show. */
  private readPaused(): Promise<PausedProject[]> {
    return this.board.pausedProjects().catch(() => []);
  }
}
