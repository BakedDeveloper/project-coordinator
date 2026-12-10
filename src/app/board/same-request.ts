import { Component, computed, effect, inject, input, output, signal } from '@angular/core';

import { LucideArrowRight } from '@lucide/angular';

import { formatShortDate } from '../all-projects/all-projects.model';
import { ConversationService } from '../data/conversation.service';
import { RequestsService, type RequestSummary, type RequestTask } from '../data/requests.service';
import { openWithLabel, sortTasks } from '../project/requests.model';
import { StatusCounters } from '../shared/status-counters';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { CHANNEL_LABELS } from '../shared/source-labels';
import { SourceRef } from '../shared/source-ref';
import { TranslatePipe, t } from '../i18n/i18n';

type State =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'error' }
  | {
      kind: 'ready';
      summary: RequestSummary;
      tasks: RequestTask[];
      /** The number of this task within the request: the 3 of R13.3. */
      position: number | null;
      /** «2 aperte con Marco»; null when nothing is awaited. */
      openWith: string | null;
    };

/**
 * In the task detail (issue #88, idea 4): the sentence of the source the task comes from, word
 * for word, and "Stessa richiesta". Since issue #132 that is one row, a reference to the request
 * and not a copy of it: R13.3, the title of the request, what is still open with people, its
 * counters (hover shows one icon per task) and «Apri la richiesta», which opens its popup. The
 * text, the conversation and the tasks of a request are only there.
 */
@Component({
  selector: 'app-same-request',
  imports: [TranslatePipe, StatusCounters, SourceRef, LucideArrowRight],
  templateUrl: './same-request.html',
  styleUrl: './same-request.css',
})
export class SameRequest {
  private readonly requests = inject(RequestsService);
  private readonly requestNav = inject(RequestDetailNav);
  private readonly conversation = inject(ConversationService);

  readonly requestId = input<string | null>(null);
  readonly taskId = input.required<string>();
  readonly projectId = input.required<string>();
  /** The exact sentence of the source, from the task. */
  readonly quote = input<string | null>(null);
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
      if (!summary) {
        this.state.set({ kind: 'error' });
        return;
      }
      const tasks = sortTasks(detail.tasks);
      // What is still open with people: without it the row is still useful.
      const open = await this.conversation
        .openItems(tasks.map((task) => task.id))
        .catch(() => []);
      if (this.requestId() !== id) {
        return;
      }
      this.state.set({
        kind: 'ready',
        summary,
        tasks,
        position: tasks.find((task) => task.id === this.taskId())?.position ?? null,
        openWith: openWithLabel(open),
      });
      this.loaded.emit(summary);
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
}
