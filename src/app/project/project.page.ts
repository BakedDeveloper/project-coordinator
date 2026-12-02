import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { formatShortDate, projectColor, toIsoDate } from '../all-projects/all-projects.model';
import { TaskCard } from '../all-projects/task-card';
import { BoardColumns } from '../board/board-columns';
import { NewTask } from '../board/new-task';
import { ProjectBadge } from '../shared/project-badge';
import { RequestsList } from './requests-list';
import { SectionsMap } from './sections-map';
import { CrossTable } from './cross-table';
import {
  buildColumns,
  doneSince,
  projectBoardTasks,
  type BoardFilter,
  type ColumnKey,
} from '../board/board.model';
import { matchesFilters, sourcePeople, withoutProjectFilters } from '../filters/filter.model';
import { FiltersStore } from '../filters/filters.store';
import { TaskFiltersBar } from '../filters/task-filters';
import { ProjectService, type ProjectDetail } from '../data/project.service';
import { CLOCK } from '../shared/clock';
import {
  COLUMNS,
  SCOPE_LABELS,
  STATUS_LABELS,
  buildTimeline,
  columnOf,
  hasTasks,
  nextToStart,
  undatedCells,
} from './project.model';
import { afterDetailChanges } from '../task-detail/task-detail-nav';
import { ProjectUpdatesService, type ProjectUpdate } from '../data/project-updates.service';
import { ProjectUpdatesNav } from '../project-updates/project-updates-nav';
import { agoText } from '../project-updates/project-updates.model';
import { changedBy } from '../task-detail/task-detail.model';
import { TranslatePipe, t } from '../i18n/i18n';

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';
/** The tab of the project page, from the `vista` query parameter. */
export type ProjectTab = 'board' | 'cronologia' | 'sezioni' | 'richieste' | 'incroci';

const APP_NAME = 'Coordinatore';

const TABS: readonly ProjectTab[] = ['board', 'cronologia', 'sezioni', 'richieste', 'incroci'];

const ALL: BoardFilter = { scope: 'all', projectId: null };

/**
 * One project (docs/viste.md): its board, the Cronologia tab with the open tasks by date
 * (former view G), and the Sezioni, Richieste and Incroci tabs with the progress of its sections
 * and requests (issue #88).
 */
@Component({
  selector: 'app-project-page',
  imports: [
    TranslatePipe,
    TaskCard,
    BoardColumns,
    NewTask,
    RouterLink,
    ProjectBadge,
    TaskFiltersBar,
    RequestsList,
    SectionsMap,
    CrossTable,
  ],
  templateUrl: './project.page.html',
  styleUrl: './project.page.css',
  host: { '[class.narrow]': "tab() !== 'board'" },
})
export class ProjectPage {
  private readonly projects = inject(ProjectService);
  private readonly clock = inject(CLOCK);
  private readonly title = inject(Title);
  private readonly filtersStore = inject(FiltersStore);
  private readonly updatesService = inject(ProjectUpdatesService);
  private readonly updatesNav = inject(ProjectUpdatesNav);

  /** The last update of the project by the Claude accounts (issue #115); null when none. */
  private readonly lastUpdate = signal<ProjectUpdate | null>(null);
  protected readonly updated = computed(() => {
    const u = this.lastUpdate();
    return u
      ? t('Aggiornato {ago} da {who}', {
          ago: agoText(u.endedAt, this.now()),
          who: changedBy(u.source),
        })
      : null;
  });

  private readonly route = inject(ActivatedRoute);
  private readonly id = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('id') ?? '')),
    { initialValue: '' },
  );
  protected readonly tab = toSignal(
    this.route.queryParamMap.pipe(
      map((params): ProjectTab => {
        const tab = params.get('vista');
        return TABS.includes(tab as ProjectTab) ? (tab as ProjectTab) : 'board';
      }),
    ),
    { initialValue: 'board' as ProjectTab },
  );

  /** The request to open in the Richieste tab (`?richiesta=`), from a task detail. */
  protected readonly openRequest = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('richiesta'))),
    { initialValue: null },
  );

  protected readonly columns = COLUMNS;
  protected readonly state = signal<LoadState>('loading');
  protected readonly today = signal(toIsoDate(this.clock()));
  protected readonly detail = signal<ProjectDetail | null>(null);
  private readonly since = signal(doneSince(this.clock()));
  /** The time the filters compare with: the last load. */
  private readonly now = signal(this.clock());

  protected readonly project = computed(() => this.detail()?.project ?? null);
  protected readonly color = computed(() => {
    const p = this.project();
    return p ? projectColor(p.id, p.color) : '';
  });
  protected readonly meta = computed(() => {
    const p = this.project();
    return p ? `${SCOPE_LABELS[p.scope]} · ${STATUS_LABELS[p.status]}` : '';
  });
  protected readonly unprioritized = computed(() => {
    const status = this.project()?.status;
    return status === 'paused' || status === 'closed';
  });
  /** Suspending or resuming is being written. */
  protected readonly statusBusy = signal(false);
  protected readonly statusError = signal<string | null>(null);

  protected readonly hasPlan = computed(() => (this.project()?.weeklyHours ?? null) !== null);

  private readonly tasks = computed(() => this.detail()?.tasks ?? []);
  protected readonly timeline = computed(() =>
    buildTimeline(this.tasks(), this.detail()?.checkpoints ?? [], this.today()),
  );
  protected readonly undated = computed(() => undatedCells(this.tasks()));
  protected readonly hasUndated = computed(() => hasTasks(this.undated()));
  protected readonly nothingInProgress = computed(
    () => !this.tasks().some((t) => columnOf(t) === 'in_progress'),
  );
  protected readonly next = computed(() => nextToStart(this.tasks()));
  protected readonly todayLabel = computed(() => formatShortDate(this.today()));

  private readonly boardTasks = computed(() => {
    const detail = this.detail();
    return detail ? projectBoardTasks(detail) : [];
  });
  /**
   * The board within the filters of issue #69, without the project and scope ones: the
   * project is this one.
   */
  protected readonly boardColumns = computed(() => {
    const filters = withoutProjectFilters(this.filtersStore.filters());
    const now = this.now();
    return buildColumns(
      this.boardTasks().filter((t) => matchesFilters(t, filters, now)),
      ALL,
      this.since(),
    );
  });
  /** The column counts before the filters, for "5 di 18 task". */
  protected readonly totals = computed(() => {
    const totals: Partial<Record<ColumnKey, number>> = {};
    for (const column of buildColumns(this.boardTasks(), ALL, this.since())) {
      totals[column.key] = column.tasks.length;
    }
    return totals;
  });
  protected readonly matchCount = computed(() =>
    this.boardColumns().reduce((sum, column) => sum + column.tasks.length, 0),
  );
  protected readonly people = computed(() => sourcePeople(this.boardTasks()));

  /** Counts the loads, so a slow answer for a previous project is dropped. */
  private loadCount = 0;

  constructor() {
    void this.filtersStore.load();
    effect(() => {
      void this.load(this.id());
    });
    // The board tab reloads through its board; Cronologia here (issue #106).
    afterDetailChanges(() => {
      if (this.tab() === 'cronologia') {
        void this.refresh();
      }
    });
  }

  protected retry(): void {
    void this.load(this.id());
  }

  /** After a move: reads again without the loading message, so the board stays in place. */
  protected async refresh(): Promise<void> {
    const id = this.id();
    const current = ++this.loadCount;
    const now = this.clock();
    try {
      const detail = await this.projects.load(id, doneSince(now));
      if (current === this.loadCount && detail !== null) {
        this.detail.set(detail);
        this.today.set(toIsoDate(now));
        this.since.set(doneSince(now));
        this.now.set(now);
      }
    } catch {
      // The move is saved; the board keeps the moved card until the next load.
    }
  }

  /** Suspends an active project, or resumes a paused one; the tasks stay as they are. */
  protected async toggleStatus(): Promise<void> {
    const p = this.project();
    if (!p || p.status === 'closed' || this.statusBusy()) {
      return;
    }
    this.statusBusy.set(true);
    this.statusError.set(null);
    try {
      await this.projects.setStatus(p.id, p.status === 'active' ? 'paused' : 'active');
      await this.refresh();
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.statusError.set(
        p.status === 'active'
          ? t('Non sono riuscito a sospendere il progetto. Riprova.')
          : t('Non sono riuscito a riprendere il progetto. Riprova.'),
      );
    } finally {
      this.statusBusy.set(false);
    }
  }

  /** The popup «Aggiornamenti del progetto» (issue #115). */
  protected openUpdates(event: Event): void {
    this.updatesNav.open(this.id(), event.currentTarget as HTMLElement);
  }

  private readUpdate(id: string): void {
    this.lastUpdate.set(null);
    void this.updatesService.list(id, 1).then(
      (updates) => {
        if (id === this.id()) {
          this.lastUpdate.set(updates[0] ?? null);
        }
      },
      // Without it the page just does not say when the project was updated.
      () => undefined,
    );
  }

  protected shortDate(isoDate: string): string {
    return formatShortDate(isoDate);
  }

  private async load(id: string): Promise<void> {
    const current = ++this.loadCount;
    this.readUpdate(id);
    this.state.set('loading');
    this.detail.set(null);
    const now = this.clock();
    try {
      const detail = await this.projects.load(id, doneSince(now));
      if (current !== this.loadCount) {
        return;
      }
      this.today.set(toIsoDate(now));
      this.since.set(doneSince(now));
      this.now.set(now);
      if (detail === null) {
        this.title.setTitle(t('Progetto non trovato · {app}', { app: t(APP_NAME) }));
        this.state.set('not-found');
        return;
      }
      this.detail.set(detail);
      this.title.setTitle(`${detail.project.name} · ${t(APP_NAME)}`);
      this.state.set('ready');
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      if (current === this.loadCount) {
        this.state.set('error');
      }
    }
  }
}
