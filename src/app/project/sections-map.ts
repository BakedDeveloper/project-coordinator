import { Component, computed, effect, inject, input, signal } from '@angular/core';

import {
  SectionsService,
  type ProjectProgress,
  type SectionSummary,
  type SectionTask,
} from '../data/sections.service';
import { ProgressBar } from '../shared/progress-bar';
import {
  GROUP_LABELS,
  GROUP_ORDER,
  groupCount,
  groupCountLabel,
  remainingLabel,
  taskNote,
} from './requests.model';
import { TaskDetailNav, afterDetailChanges } from '../task-detail/task-detail-nav';
import { TranslatePipe, TranslatePluralPipe, plural, t } from '../i18n/i18n';

type LoadState = 'loading' | 'ready' | 'error';

/** How many tasks waiting for an answer or blocked a tile lists. */
const PENDING_SHOWN = 3;

/**
 * The Sezioni tab of a project (issue #88, idea 1, sketch "Mappa delle sezioni"): how much of
 * the whole project is done, then one tile per section, as large as its tasks, with its bar and
 * what is waiting for an answer or blocked. A click on a tile lists its tasks. The tasks without
 * a section have a dashed tile of their own. Counts and percentages come from the database.
 */
@Component({
  selector: 'app-sections-map',
  imports: [TranslatePluralPipe, TranslatePipe, ProgressBar],
  templateUrl: './sections-map.html',
  styleUrl: './sections-map.css',
})
export class SectionsMap {
  /** A task title opens its detail (issue #106). */
  protected readonly detail = inject(TaskDetailNav);
  private readonly sections = inject(SectionsService);

  readonly projectId = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly progress = signal<ProjectProgress | null>(null);
  private readonly tasks = signal<SectionTask[]>([]);
  /** The open tile: a feature id, '' for "no section", null for none. */
  protected readonly openKey = signal<string | null>(null);

  protected readonly groupLabels = GROUP_LABELS;

  /** The legend of the project bar: "16 fatti", "10 si possono fare"… */
  protected readonly legend = computed(() => {
    const progress = this.progress();
    if (!progress) {
      return [];
    }
    return GROUP_ORDER.filter((g) => groupCount(progress.project, g) > 0).map((group) => ({
      group,
      text: groupCountLabel(group, groupCount(progress.project, group)),
    }));
  });

  protected readonly openSection = computed(() => {
    const key = this.openKey();
    return key === null
      ? null
      : (this.progress()?.sections.find((s) => this.key(s) === key) ?? null);
  });

  /** The tasks of the open tile: by group, then by request and number. */
  protected readonly openTasks = computed(() => {
    const section = this.openSection();
    if (!section) {
      return [];
    }
    return this.tasksOf(section).sort(
      (a, b) =>
        GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) ||
        (a.requestTitle ?? '').localeCompare(b.requestTitle ?? '') ||
        (a.position ?? 0) - (b.position ?? 0),
    );
  });

  constructor() {
    effect(() => {
      const id = this.projectId();
      void this.load(id);
    });
    afterDetailChanges(() => void this.refresh());
  }

  /** After a change in the detail popup: reads again, the open tile stays open. */
  private async refresh(): Promise<void> {
    try {
      const id = this.projectId();
      const [progress, tasks] = await Promise.all([
        this.sections.progress(id),
        this.sections.tasks(id),
      ]);
      this.progress.set(progress);
      this.tasks.set(tasks);
    } catch {
      // The map stays as it was; the next load shows the error.
    }
  }

  protected async load(projectId = this.projectId()): Promise<void> {
    this.state.set('loading');
    this.openKey.set(null);
    try {
      const [progress, tasks] = await Promise.all([
        this.sections.progress(projectId),
        this.sections.tasks(projectId),
      ]);
      this.progress.set(progress);
      this.tasks.set(tasks);
      this.state.set('ready');
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.state.set('error');
    }
  }

  protected key(section: SectionSummary): string {
    return section.featureId ?? '';
  }

  protected name(section: SectionSummary): string {
    return section.featureId === null ? t('Senza sezione') : (section.name ?? '');
  }

  protected meta(section: SectionSummary): string {
    const tasks = plural(section.counts.total, '1 task', '{n} task');
    if (section.requests === 0) {
      return tasks;
    }
    return `${tasks} · ${plural(section.requests, '1 richiesta', '{n} richieste')}`;
  }

  protected percent(section: SectionSummary): string {
    return section.counts.donePercent === null ? '–' : `${section.counts.donePercent}%`;
  }

  protected remaining(section: SectionSummary): string {
    return remainingLabel(section.counts);
  }

  /** Up to three tasks waiting for an answer or blocked, for the tile. */
  protected pending(section: SectionSummary): SectionTask[] {
    return this.tasksOf(section)
      .filter((t) => t.group === 'needs_answer' || t.group === 'blocked')
      .slice(0, PENDING_SHOWN);
  }

  protected note(task: SectionTask): string | null {
    return taskNote(task);
  }

  protected toggle(section: SectionSummary): void {
    const key = this.key(section);
    this.openKey.set(this.openKey() === key ? null : key);
  }

  protected requestLabel(task: SectionTask): string | null {
    if (!task.requestTitle) {
      return null;
    }
    return task.position === null
      ? task.requestTitle
      : t('{title} · n.{n}', { title: task.requestTitle ?? '', n: task.position });
  }

  private tasksOf(section: SectionSummary): SectionTask[] {
    return this.tasks().filter((t) => t.featureId === section.featureId);
  }
}
