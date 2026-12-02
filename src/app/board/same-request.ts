import { Component, computed, effect, inject, input, output, signal } from '@angular/core';

import { formatShortDate, toIsoDate } from '../all-projects/all-projects.model';
import { RequestsService, type RequestSummary, type RequestTask } from '../data/requests.service';
import { GROUP_LABELS, doneLabel, sortTasks } from '../project/requests.model';
import { ProgressBar } from '../shared/progress-bar';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { CHANNEL_LABELS } from '../shared/source-labels';
import { SourceRef } from '../shared/source-ref';
import { TranslatePipe, t } from '../i18n/i18n';

type State =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; summary: RequestSummary; tasks: RequestTask[] };

/**
 * In the task detail (issue #88, idea 4): the sentence of the source the task comes from, word
 * for word, and "Stessa richiesta": the request with its bar and every one of its tasks, closed
 * ones too, this one highlighted. The other tasks open their own detail.
 */
@Component({
  selector: 'app-same-request',
  imports: [TranslatePipe, ProgressBar, SourceRef],
  templateUrl: './same-request.html',
  styleUrl: './same-request.css',
})
export class SameRequest {
  private readonly requests = inject(RequestsService);
  private readonly requestNav = inject(RequestDetailNav);

  readonly requestId = input<string | null>(null);
  readonly taskId = input.required<string>();
  readonly projectId = input.required<string>();
  /** The exact sentence of the source, from the task. */
  readonly quote = input<string | null>(null);
  /** The tasks that can open their detail; null: all of them (issue #106). */
  readonly openable = input<ReadonlySet<string> | null>(null);
  readonly openTask = output<string>();
  /** The request once read: the detail shows its reference before the title (issue #110). */
  readonly loaded = output<RequestSummary>();

  protected readonly state = signal<State>({ kind: 'none' });

  protected readonly caption = computed(() => {
    const state = this.state();
    if (state.kind !== 'ready') {
      return t('Dalla fonte del task');
    }
    const meta = this.meta(state.summary);
    return meta ? `Da «${state.summary.title}» · ${meta}` : `Da «${state.summary.title}»`;
  });

  constructor() {
    effect(() => {
      const id = this.requestId();
      void this.load(id);
    });
  }

  protected async load(id = this.requestId()): Promise<void> {
    if (id === null) {
      this.state.set({ kind: 'none' });
      return;
    }
    this.state.set({ kind: 'loading' });
    try {
      const [summaries, detail] = await Promise.all([
        this.requests.summaries([id]),
        this.requests.detail(id),
      ]);
      const summary = summaries.get(id);
      if (this.requestId() !== id) {
        return;
      }
      this.state.set(
        summary ? { kind: 'ready', summary, tasks: sortTasks(detail.tasks) } : { kind: 'error' },
      );
      if (summary) {
        this.loaded.emit(summary);
      }
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      if (this.requestId() === id) {
        this.state.set({ kind: 'error' });
      }
    }
  }

  /** «Apri la richiesta»: the request popup (issue #110), over the task detail's page. */
  protected openRequest(id: string, event: Event): void {
    this.requestNav.open(id, event.currentTarget as HTMLElement);
  }

  protected meta(summary: RequestSummary): string {
    return [
      summary.channel ? CHANNEL_LABELS[summary.channel] : null,
      summary.person,
      summary.date ? formatShortDate(summary.date) : null,
    ]
      .filter((part) => part !== null)
      .join(' · ');
  }

  protected done(summary: RequestSummary): string {
    return doneLabel(summary.counts);
  }

  /** "fatto il 20 nov · domanda aperta", "questo · si può fare", "aspetta una risposta"… */
  protected stateOf(task: RequestTask): string {
    const parts: string[] = [];
    if (task.id === this.taskId()) {
      parts.push('questo');
    }
    if (task.group === 'done') {
      parts.push(
        task.completedAt
          ? t('fatto il {date}', { date: formatShortDate(toIsoDate(new Date(task.completedAt))) })
          : t('fatto'),
      );
      if (task.hasOpenQuestions) {
        parts.push(t('domanda aperta'));
      }
    } else {
      parts.push(GROUP_LABELS[task.group].toLowerCase());
    }
    return parts.join(' · ');
  }

  protected canOpen(task: RequestTask): boolean {
    const openable = this.openable();
    return task.id !== this.taskId() && (openable === null || openable.has(task.id));
  }
}
