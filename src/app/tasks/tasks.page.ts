import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import { formatShortDate, projectColor, toIsoDate } from '../all-projects/all-projects.model';
import {
  TasksTreeService,
  type TasksTree as TreeData,
  type TreeTask,
} from '../data/tasks-tree.service';
import { matchesFilters, sourcePeople } from '../filters/filter.model';
import { RequestsService, type RequestSummary } from '../data/requests.service';
import { SectionsService, type SectionTask } from '../data/sections.service';
import { FiltersStore } from '../filters/filters.store';
import { injectRequestFilter, matchesRequest } from '../filters/request-filter';
import { sortTasks } from '../project/requests.model';
import { OriginMark } from '../shared/origin-mark';
import { StatusCounters, type StatusTask } from '../shared/status-counters';
import { TaskFiltersBar, type FilterProject } from '../filters/task-filters';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { CLOCK } from '../shared/clock';
import { sourceShort } from '../shared/source-labels';
import { RequestActions } from '../shared/request-actions';
import { SourceRef } from '../shared/source-ref';
import { TaskDetailNav, afterDetailChanges } from '../task-detail/task-detail-nav';
import { TasksTree } from './tasks-tree';
import { buildTree, projectOf, type TreeGroup, type TreeMode } from './tasks-tree.model';
import { StatusLabel } from '../shared/status-label';
import { TranslatePipe, TranslatePluralPipe, t } from '../i18n/i18n';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * The Tasks section (issue #72, sketch B): on the left the projects with their sections or
 * their requests (Simone's choice of 02/12/2026: both), on the right the tasks of the chosen
 * branch with status, source and due date. The shared filters apply (issue #69). Open tasks
 * only, unless "Anche fatti e annullati" is on. Division, branch and closed tasks are in the
 * address: `?dividi=richieste&ramo=<project>/<request>&chiusi=1`.
 *
 * In Lavoro it is the Elenco mode (issue #134): divided by request unless the address says
 * otherwise (or by person), each request with its counters, its tasks as «.3».
 */
@Component({
  selector: 'app-tasks-page',
  imports: [
    TranslatePluralPipe,
    TranslatePipe,
    OriginMark,
    StatusLabel,
    StatusCounters,
    TaskFiltersBar,
    TasksTree,
    SourceRef,
    RequestActions,
  ],
  templateUrl: './tasks.page.html',
  styleUrl: './tasks.page.css',
})
export class TasksPage {
  private readonly service = inject(TasksTreeService);
  private readonly clock = inject(CLOCK);
  private readonly router = inject(Router);
  private readonly filtersStore = inject(FiltersStore);
  private readonly detail = inject(TaskDetailNav);
  private readonly requestNav = inject(RequestDetailNav);
  private readonly requestsService = inject(RequestsService);
  private readonly sectionsService = inject(SectionsService);
  private readonly requestFilter = injectRequestFilter();
  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap, {
    requireSync: true,
  });

  /** Inside Lavoro (issue #134): the page title is Lavoro's. */
  readonly embedded = input(false);

  /** By request unless the address asks for sections or people (issue #134). */
  protected readonly mode = computed<TreeMode>(() => {
    const value = this.params().get('dividi');
    return value === 'sezioni' || value === 'persone' ? value : 'richieste';
  });
  protected readonly withClosed = computed(() => this.params().get('chiusi') === '1');

  protected readonly state = signal<LoadState>('loading');
  private readonly data = signal<TreeData>({ projects: [], sections: [], requests: [], tasks: [] });
  protected readonly today = signal(toIsoDate(this.clock()));
  private readonly now = signal(this.clock());

  private readonly filtered = computed(() => {
    const filters = this.filtersStore.filters();
    const request = this.requestFilter();
    const now = this.now();
    return this.data().tasks.filter(
      (t) => matchesRequest(t, request) && matchesFilters(t, filters, now),
    );
  });
  protected readonly nodes = computed(() => buildTree(this.data(), this.filtered(), this.mode()));
  protected readonly matchCount = computed(() => this.filtered().length);

  /** The branch in the address if it still shows, else its project, else the first project. */
  protected readonly selected = computed(() => {
    const nodes = this.nodes();
    const wanted = this.params().get('ramo') ?? '';
    const project = nodes.find((n) => n.project.id === projectOf(wanted));
    if (project) {
      return project.project.id === wanted || project.groups.some((g) => g.key === wanted)
        ? wanted
        : project.project.id;
    }
    return nodes[0]?.project.id ?? '';
  });

  /** The right side: the chosen project with its groups, or the one chosen group. */
  protected readonly shown = computed(() => {
    const key = this.selected();
    const node = this.nodes().find((n) => n.project.id === projectOf(key));
    if (!node) {
      return null;
    }
    const group = node.groups.find((g) => g.key === key) ?? null;
    return {
      node,
      group,
      groups: group ? [group] : node.groups,
      count: group ? group.tasks.length : node.count,
    };
  });

  protected readonly filterProjects = computed<FilterProject[]>(() =>
    [...this.data().projects]
      .map((p) => ({ id: p.id, name: p.name, color: p.color, scope: p.scope }))
      .sort((a, b) => a.name.localeCompare(b.name, 'it')),
  );
  protected readonly people = computed(() => sourcePeople(this.data().tasks));
  /** The requests of the tasks, for «+ Richiesta». */
  protected readonly requestIds = computed(() => [
    ...new Set(this.data().tasks.flatMap((t) => (t.requestId ? [t.requestId] : []))),
  ]);

  /** The counts of every request, for the counters on its heading. */
  protected readonly summaries = signal<ReadonlyMap<string, RequestSummary>>(new Map());
  /** The tasks of the requests, in their order, for the counters' row of icons; read on hover. */
  protected readonly requestTasks = signal<ReadonlyMap<string, StatusTask[]>>(new Map());
  private readonly tasksRead = new Set<string>();

  protected readonly projectColor = projectColor;
  protected readonly sourceShort = sourceShort;

  constructor() {
    void this.filtersStore.load();
    effect(() => {
      const withClosed = this.withClosed();
      untracked(() => void this.load(withClosed));
    });
    afterDetailChanges(() => void this.load(this.withClosed(), true));
  }

  protected async load(withClosed = this.withClosed(), quiet = false): Promise<void> {
    if (!quiet) {
      this.state.set('loading');
    }
    try {
      const data = await this.service.load(withClosed);
      const now = this.clock();
      this.data.set(data);
      void this.readSummaries(data.requests.map((r) => r.id));
      this.tasksRead.clear();
      this.requestTasks.set(new Map());
      this.now.set(now);
      this.today.set(toIsoDate(now));
      this.state.set('ready');
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      if (!quiet) {
        this.state.set('error');
      }
    }
  }

  /** Without the counts the headings show the title and the number of tasks only. */
  private async readSummaries(ids: string[]): Promise<void> {
    try {
      this.summaries.set(await this.requestsService.summaries(ids));
    } catch {
      this.summaries.set(new Map());
    }
  }

  /** The first hover on a request's counters reads the tasks of its project. */
  protected async readTasks(projectId: string): Promise<void> {
    if (this.tasksRead.has(projectId)) {
      return;
    }
    this.tasksRead.add(projectId);
    try {
      const byRequest = new Map(this.requestTasks());
      const own = new Map<string, SectionTask[]>();
      for (const task of await this.sectionsService.tasks(projectId)) {
        if (task.requestId) {
          own.set(task.requestId, [...(own.get(task.requestId) ?? []), task]);
        }
      }
      for (const [id, tasks] of own) {
        byRequest.set(id, sortTasks(tasks));
      }
      this.requestTasks.set(byRequest);
    } catch {
      // The counters stay as they are; the next hover tries again.
      this.tasksRead.delete(projectId);
    }
  }

  protected go(params: { dividi?: TreeMode; ramo?: string; chiusi?: boolean }): void {
    const chiusi = params.chiusi ?? this.withClosed();
    void this.router.navigate([], {
      queryParams: {
        dividi: params.dividi ?? this.mode(),
        ramo: params.ramo ?? this.selected(),
        chiusi: chiusi ? '1' : null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected open(task: TreeTask, event: Event): void {
    this.detail.open(task.id, event.currentTarget as HTMLElement);
  }

  /** "Scaduto il 26 nov" for an open task past its date, "Scade il 2 dic" otherwise. */
  protected due(task: TreeTask): { text: string; late: boolean } | null {
    const date = task.effectiveDueDate;
    if (date === null) {
      return null;
    }
    const open = task.status !== 'done' && task.status !== 'cancelled';
    const late = open && date < this.today();
    const when = formatShortDate(date);
    return {
      text: late ? t('Scaduto il {date}', { date: when }) : t('Scade il {date}', { date: when }),
      late,
    };
  }

  /** The highest number of the request of a task: the 10 of «8/10». */
  private readonly lastPositions = computed(
    () => new Map(this.data().requests.map((r) => [r.id, r.lastPosition])),
  );

  protected lastOf(task: TreeTask): number | null {
    return task.requestId ? (this.lastPositions().get(task.requestId) ?? null) : null;
  }

  /** The request popup (issue #110). */
  protected openRequest(id: string, event: Event): void {
    this.requestNav.open(id, event.currentTarget as HTMLElement);
  }

  /** Only the tasks of the request (issue #134). */
  protected showInWork(id: string): void {
    this.requestNav.showInWork(id);
  }

  protected trackGroup(group: TreeGroup): string {
    return group.key;
  }
}
