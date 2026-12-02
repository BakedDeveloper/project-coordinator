import { Component, computed, effect, inject, input, signal } from '@angular/core';

import { formatShortDate } from '../all-projects/all-projects.model';
import { RequestsService, type RequestSummary } from '../data/requests.service';
import {
  SectionsService,
  type ProjectProgress,
  type SectionSummary,
  type SectionTask,
} from '../data/sections.service';
import { CHANNEL_LABELS } from '../shared/source-labels';
import { SourceRef } from '../shared/source-ref';
import { GROUP_LABELS, GROUP_ORDER, groupCountLabel, taskNote } from './requests.model';
import { TaskDetailNav, afterDetailChanges } from '../task-detail/task-detail-nav';
import { TranslatePipe, t } from '../i18n/i18n';

type LoadState = 'loading' | 'ready' | 'error';

/** A column of the table: a request, or the tasks without one (`id` null). */
interface Column {
  id: string | null;
  title: string;
  meta: string;
  /** From `v_request_progress`; null for the tasks without a request. */
  percent: number | null;
  /** The number of the request in its project (issue #110); null without a request. */
  number: number | null;
  /** The highest number among its tasks: the 10 of «8/10». */
  lastPosition: number | null;
}

/** The open cell: a section (feature id, '' for none) and a column (request id, '' for none). */
interface CellKey {
  section: string;
  request: string;
}

/**
 * The Incroci tab of a project (issue #88, idea 3, sketch "Sezioni × richieste"): the sections
 * in rows, the requests in columns, one square per task in the colour of its group. It shows
 * whether a request touches half the project or one section, and where the missing answers
 * pile up. A cell is a button that lists its tasks. Groups and percentages come from the
 * database.
 */
@Component({
  selector: 'app-cross-table',
  imports: [TranslatePipe, SourceRef],
  templateUrl: './cross-table.html',
  styleUrl: './cross-table.css',
})
export class CrossTable {
  /** A task title opens its detail (issue #106). */
  protected readonly detail = inject(TaskDetailNav);
  private readonly sections = inject(SectionsService);
  private readonly requests = inject(RequestsService);

  readonly projectId = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly progress = signal<ProjectProgress | null>(null);
  private readonly requestList = signal<RequestSummary[]>([]);
  private readonly tasks = signal<SectionTask[]>([]);
  protected readonly open = signal<CellKey | null>(null);

  protected readonly legend = GROUP_ORDER.map((group) => ({ group, label: GROUP_LABELS[group] }));
  protected readonly groupLabels = GROUP_LABELS;

  /** The requests with tasks, newest first, then the tasks without a request if any. */
  protected readonly columns = computed<Column[]>(() => {
    const withTasks = new Set(this.tasks().map((t) => t.requestId));
    const columns: Column[] = this.requestList()
      .filter((r) => withTasks.has(r.id))
      .map((r) => ({
        id: r.id,
        title: r.title,
        meta: this.meta(r),
        percent: r.counts.donePercent,
        number: r.number,
        lastPosition: r.lastPosition,
      }));
    if (withTasks.has(null)) {
      columns.push({
        id: null,
        title: t('Senza richiesta'),
        meta: t('task senza fonte collegata'),
        percent: null,
        number: null,
        lastPosition: null,
      });
    }
    return columns;
  });

  /** The sections with tasks; "no section" last. */
  protected readonly rows = computed(
    () => this.progress()?.sections.filter((s) => s.counts.total > 0) ?? [],
  );

  protected readonly hasRequests = computed(() => this.columns().some((c) => c.id !== null));

  protected readonly openTasks = computed(() => {
    const key = this.open();
    return key === null ? [] : this.cell(key.section, key.request);
  });

  /** The request column of the open cell: its number is the source part of the reference. */
  protected readonly openColumn = computed(() => {
    const key = this.open();
    return key === null ? null : (this.columns().find((c) => (c.id ?? '') === key.request) ?? null);
  });

  protected readonly openTitle = computed(() => {
    const key = this.open();
    if (key === null) {
      return '';
    }
    const row = this.rows().find((s) => this.sectionKey(s) === key.section);
    const column = this.columns().find((c) => (c.id ?? '') === key.request);
    return `${row ? this.rowName(row) : ''} × ${column?.title ?? ''}`;
  });

  constructor() {
    effect(() => {
      const id = this.projectId();
      void this.load(id);
    });
    afterDetailChanges(() => void this.refresh());
  }

  /** After a change in the detail popup: reads again, the open cell stays open. */
  private async refresh(): Promise<void> {
    try {
      const id = this.projectId();
      const [progress, tasks, requests] = await Promise.all([
        this.sections.progress(id),
        this.sections.tasks(id),
        this.requests.listForProject(id),
      ]);
      this.progress.set(progress);
      this.tasks.set(tasks);
      this.requestList.set(requests);
    } catch {
      // The table stays as it was; the next load shows the error.
    }
  }

  protected async load(projectId = this.projectId()): Promise<void> {
    this.state.set('loading');
    this.open.set(null);
    try {
      const [progress, tasks, requests] = await Promise.all([
        this.sections.progress(projectId),
        this.sections.tasks(projectId),
        this.requests.listForProject(projectId),
      ]);
      this.progress.set(progress);
      this.tasks.set(tasks);
      this.requestList.set(requests);
      this.state.set('ready');
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.state.set('error');
    }
  }

  protected sectionKey(section: SectionSummary): string {
    return section.featureId ?? '';
  }

  protected rowName(section: SectionSummary): string {
    return section.featureId === null ? t('Senza sezione') : (section.name ?? '');
  }

  /** The tasks of a cell, in the order of the groups, then by number. */
  protected cell(section: string, request: string): SectionTask[] {
    return this.tasks()
      .filter((t) => (t.featureId ?? '') === section && (t.requestId ?? '') === request)
      .sort(
        (a, b) =>
          GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) ||
          (a.position ?? 0) - (b.position ?? 0),
      );
  }

  /** The cell read aloud: "Export, Mail di Alfredo: 3 fatti, 1 si può fare". */
  protected cellLabel(section: SectionSummary, column: Column, tasks: SectionTask[]): string {
    const groups = GROUP_ORDER.flatMap((g) => {
      const n = tasks.filter((t) => t.group === g).length;
      return n > 0 ? [groupCountLabel(g, n)] : [];
    });
    return `${this.rowName(section)}, ${column.title}: ${groups.join(', ')}`;
  }

  protected waits(tasks: SectionTask[]): boolean {
    return tasks.some((t) => t.group === 'needs_answer');
  }

  protected isOpen(section: SectionSummary, column: Column): boolean {
    const key = this.open();
    return key?.section === this.sectionKey(section) && key.request === (column.id ?? '');
  }

  protected toggle(section: SectionSummary, column: Column): void {
    this.open.set(
      this.isOpen(section, column)
        ? null
        : { section: this.sectionKey(section), request: column.id ?? '' },
    );
  }

  protected percent(value: number | null): string {
    return value === null ? '–' : `${value}%`;
  }

  protected note(task: SectionTask): string | null {
    return taskNote(task);
  }

  private meta(request: RequestSummary): string {
    return [
      request.channel ? CHANNEL_LABELS[request.channel] : null,
      request.person,
      request.date ? formatShortDate(request.date) : null,
    ]
      .filter((part) => part !== null)
      .join(' · ');
  }
}
