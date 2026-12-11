import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { LucideArrowRight } from '@lucide/angular';

import { formatShortDate } from '../all-projects/all-projects.model';
import { ConversationService } from '../data/conversation.service';
import { RequestsService, type RequestSummary, type RequestTask } from '../data/requests.service';
import { GROUP_LABELS, openWithLabel, sortTasks } from '../project/requests.model';
import { GroupIcon } from '../shared/group-icon';
import { TaskDetailNav } from '../task-detail/task-detail-nav';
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
      /** «2 aperte con Marco»; null when nothing is awaited. */
      openWith: string | null;
    };

/** «Email · Marco · 10 dic»: where the request comes from. */
export function requestMeta(summary: RequestSummary): string {
  return [
    summary.channel ? CHANNEL_LABELS[summary.channel] : null,
    summary.person,
    summary.date ? formatShortDate(summary.date) : null,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

/**
 * The request card of the task detail (issue #138, canvas board T2, variant A): «Richiesta ·
 * task 2 di 6», R13 with the title of the request, where it comes from and what is still open
 * with people, then every task of the request in order, this one highlighted. A task opens its
 * own detail in place of this one; «Apri la richiesta» opens the request popup (issue #110).
 * The text and the conversation of a request are only there.
 */
@Component({
  selector: 'app-same-request',
  imports: [TranslatePipe, GroupIcon, SourceRef, LucideArrowRight],
  templateUrl: './same-request.html',
  styleUrl: './same-request.css',
})
export class SameRequest {
  private readonly requests = inject(RequestsService);
  private readonly requestNav = inject(RequestDetailNav);
  private readonly taskNav = inject(TaskDetailNav);
  private readonly conversation = inject(ConversationService);

  readonly requestId = input.required<string>();
  readonly taskId = input.required<string>();
  /** The request once read: the detail shows its reference before the title (issue #110). */
  readonly loaded = output<RequestSummary>();

  protected readonly state = signal<State>({ kind: 'none' });
  protected readonly groupLabels = GROUP_LABELS;
  protected readonly meta = requestMeta;

  /** «Richiesta · task 2 di 6», or «Richiesta» when this task has no number. */
  protected readonly heading = computed(() => {
    const state = this.state();
    const id = this.taskId();
    const position =
      state.kind === 'ready' ? (state.tasks.find((task) => task.id === id)?.position ?? null) : null;
    if (state.kind !== 'ready' || position === null) {
      return t('Richiesta');
    }
    return t('Richiesta · task {n} di {last}', {
      n: position,
      last: state.summary.lastPosition ?? state.tasks.length,
    });
  });

  constructor() {
    effect(() => {
      const id = this.requestId();
      untracked(() => void this.load(id));
    });
  }

  protected async load(id = this.requestId()): Promise<void> {
    // Another task of the same request: the card stays, only the highlight moves.
    if (this.state().kind !== 'ready') {
      this.state.set({ kind: 'loading' });
    }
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
      // What is still open with people: without it the card is still useful.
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

  /** Another task of the request: its detail in place of this one. */
  protected openTask(id: string): void {
    if (id !== this.taskId()) {
      this.taskNav.open(id);
    }
  }

  /** «Apri la richiesta»: the request popup (issue #110), over the task detail's page. */
  protected openRequest(id: string, event: Event): void {
    this.requestNav.open(id, event.currentTarget as HTMLElement);
  }
}
