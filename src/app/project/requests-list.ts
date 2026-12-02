import {
  Component,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { LucideChevronRight } from '@lucide/angular';

import { formatShortDate, toIsoDate } from '../all-projects/all-projects.model';
import {
  RequestsService,
  type RequestDetail,
  type RequestSummary,
  type RequestTask,
} from '../data/requests.service';
import { ProgressBar } from '../shared/progress-bar';
import { SourceRef } from '../shared/source-ref';
import { CHANNEL_LABELS } from '../shared/source-labels';
import {
  GROUP_LABELS,
  GROUP_ORDER,
  doneLabel,
  pendingLabel,
  replyText,
  sortTasks,
  taskNote,
} from './requests.model';
import { TaskDetailNav, afterDetailChanges } from '../task-detail/task-detail-nav';
import { TranslatePipe, TranslatePluralPipe, t } from '../i18n/i18n';

type LoadState = 'loading' | 'ready' | 'error';

/** One opened request: its detail, or where the loading is. */
type Opened =
  | { state: 'loading' }
  | { state: 'error' }
  | { state: 'ready'; detail: RequestDetail; tasks: RequestTask[] };

/** A source text longer than this shows its first lines and "Mostra tutto". */
const LONG_SOURCE = 280;

/**
 * The Richieste tab of a project (issue #88, idea 2): one row per email, meeting or call with
 * the bar of its groups and "3 di 7 fatti". Opened, the source text word for word and every task
 * of the request, closed ones too, with their notes. The requests with something left to do
 * come first, newest first.
 */
@Component({
  selector: 'app-requests-list',
  imports: [TranslatePluralPipe, TranslatePipe, SourceRef, ProgressBar, LucideChevronRight],
  templateUrl: './requests-list.html',
  styleUrl: './requests-list.css',
})
export class RequestsList {
  /** A task title opens its detail (issue #106). */
  protected readonly detail = inject(TaskDetailNav);
  private readonly requests = inject(RequestsService);
  private readonly injector = inject(Injector);

  readonly projectId = input.required<string>();
  /** A request to open at once, from "Apri la richiesta" in a task detail. */
  readonly openId = input<string | null>(null);

  protected readonly state = signal<LoadState>('loading');
  private readonly list = signal<RequestSummary[]>([]);
  /** The opened requests, by id. */
  protected readonly opened = signal<ReadonlyMap<string, Opened>>(new Map());
  /** The requests whose whole source text is shown. */
  protected readonly fullSource = signal<ReadonlySet<string>>(new Set());
  /** "Copiato" or the error, after "Prepara la risposta", by request. */
  protected readonly copied = signal<{ id: string; text: string } | null>(null);

  protected readonly legend = GROUP_ORDER.map((group) => ({ group, label: GROUP_LABELS[group] }));
  protected readonly groupLabels = GROUP_LABELS;

  /** Something left to do first; then as the database gave them, newest first. */
  protected readonly rows = computed(() => {
    const list = this.list();
    const open = (r: RequestSummary) => r.counts.total > r.counts.done;
    return [...list.filter(open), ...list.filter((r) => !open(r))];
  });

  protected readonly taskCount = computed(() =>
    this.list().reduce((sum, r) => sum + r.counts.total, 0),
  );

  constructor() {
    effect(() => {
      const id = this.projectId();
      void this.load(id);
    });
    afterDetailChanges(() => void this.refresh());
  }

  /** After a change in the detail popup: the counts and the open requests read again. */
  private async refresh(): Promise<void> {
    try {
      this.list.set(await this.requests.listForProject(this.projectId()));
      for (const id of this.opened().keys()) {
        void this.loadDetail(id);
      }
    } catch {
      // The list stays as it was; the next load shows the error.
    }
  }

  protected async load(projectId = this.projectId()): Promise<void> {
    this.state.set('loading');
    this.opened.set(new Map());
    try {
      this.list.set(await this.requests.listForProject(projectId));
      this.state.set('ready');
      const open = this.list().find((r) => r.id === this.openId());
      if (open) {
        this.toggle(open);
        afterNextRender(
          () => document.getElementById(`request-${open.id}`)?.scrollIntoView({ block: 'start' }),
          { injector: this.injector },
        );
      }
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.state.set('error');
    }
  }

  protected meta(request: RequestSummary): string {
    return [
      request.channel ? CHANNEL_LABELS[request.channel] : null,
      request.person,
      request.date ? formatShortDate(request.date) : null,
    ]
      .filter((part) => part !== null)
      .join(' · ');
  }

  protected done(request: RequestSummary): string {
    return doneLabel(request.counts);
  }

  protected pending(request: RequestSummary): string | null {
    return pendingLabel(request.counts);
  }

  protected allDone(request: RequestSummary): boolean {
    return request.counts.total > 0 && request.counts.done === request.counts.total;
  }

  protected note(task: RequestTask): string | null {
    return taskNote(task);
  }

  protected isLong(text: string): boolean {
    return text.length > LONG_SOURCE || text.split('\n').length > 4;
  }

  protected toggle(request: RequestSummary): void {
    const opened = new Map(this.opened());
    if (opened.has(request.id)) {
      opened.delete(request.id);
      this.opened.set(opened);
      return;
    }
    this.opened.set(opened.set(request.id, { state: 'loading' }));
    void this.loadDetail(request.id);
  }

  protected async loadDetail(id: string): Promise<void> {
    this.opened.update((o) => new Map(o).set(id, { state: 'loading' }));
    let next: Opened;
    try {
      const detail = await this.requests.detail(id);
      next = { state: 'ready', detail, tasks: sortTasks(detail.tasks) };
    } catch {
      next = { state: 'error' };
    }
    // Closed while loading: stays closed.
    this.opened.update((o) => (o.has(id) ? new Map(o).set(id, next) : o));
  }

  protected showAll(id: string): void {
    this.fullSource.update((s) => new Set(s).add(id));
  }

  protected replyButton(request: RequestSummary): string {
    return request.person
      ? t('Prepara la risposta per {who}', { who: request.person })
      : t('Prepara la risposta');
  }

  /** Copies a summary to paste in the reply: done, in progress, questions. */
  protected async copyReply(request: RequestSummary, tasks: RequestTask[]): Promise<void> {
    try {
      await navigator.clipboard.writeText(replyText(request.title, tasks));
      this.copied.set({ id: request.id, text: 'Riassunto copiato: incollalo nella risposta.' });
    } catch {
      this.copied.set({ id: request.id, text: t('Non sono riuscito a copiare il riassunto.') });
    }
  }

  protected completed(task: RequestTask): string | null {
    return task.completedAt
      ? t('fatto il {date}', { date: formatShortDate(toIsoDate(new Date(task.completedAt))) })
      : null;
  }
}
