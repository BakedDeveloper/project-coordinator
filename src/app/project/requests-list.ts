import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { LucideArrowRight } from '@lucide/angular';

import { formatShortDate } from '../all-projects/all-projects.model';
import { ConversationService, type WaitingItem } from '../data/conversation.service';
import { RequestsService, type RequestSummary, type RequestTask } from '../data/requests.service';
import { SectionsService } from '../data/sections.service';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { StatusCounters, type StatusTask } from '../shared/status-counters';
import { SourceRef } from '../shared/source-ref';
import { CHANNEL_LABELS } from '../shared/source-labels';
import { openWithLabel, questionsLabel, sortTasks } from './requests.model';
import { afterDetailChanges } from '../task-detail/task-detail-nav';
import { TranslatePipe, TranslatePluralPipe } from '../i18n/i18n';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * The Richieste tab of a project (issue #88, idea 2): one row per email, meeting or call with its
 * counters and what is still open with people, «4 aperte con Marco». Since issue #132 a row does
 * not open here: the text, the conversation and the tasks of a request are only in its popup,
 * which the whole row opens. The requests with something left to do come first, newest first.
 */
@Component({
  selector: 'app-requests-list',
  imports: [TranslatePluralPipe, TranslatePipe, SourceRef, StatusCounters, LucideArrowRight],
  templateUrl: './requests-list.html',
  styleUrl: './requests-list.css',
})
export class RequestsList {
  protected readonly nav = inject(RequestDetailNav);
  private readonly requests = inject(RequestsService);
  private readonly sections = inject(SectionsService);
  private readonly conversation = inject(ConversationService);

  readonly projectId = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  private readonly list = signal<RequestSummary[]>([]);

  /** The tasks of every request of the project, in the request's order, for the counters' row. */
  protected readonly tasksByRequest = signal<ReadonlyMap<string, StatusTask[]>>(new Map());
  /** «4 aperte con Marco», by request: the questions and materials not answered yet. */
  protected readonly openWith = signal<ReadonlyMap<string, string>>(new Map());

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

  /** After a change in a popup: the counts, the tasks and what is open read again. */
  private async refresh(): Promise<void> {
    try {
      this.list.set(await this.requests.listForProject(this.projectId()));
      await this.loadTasks(this.projectId());
    } catch {
      // The list stays as it was; the next load shows the error.
    }
  }

  protected async load(projectId = this.projectId()): Promise<void> {
    this.state.set('loading');
    try {
      this.list.set(await this.requests.listForProject(projectId));
      this.state.set('ready');
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.state.set('error');
      return;
    }
    try {
      await this.loadTasks(projectId);
    } catch {
      // The rows stay without the open questions and the row of icons.
    }
  }

  /** The tasks by request, then the questions still open for them, by request. */
  private async loadTasks(projectId: string): Promise<void> {
    const byRequest = new Map<string, RequestTask[]>();
    const requestOf = new Map<string, string>();
    for (const task of await this.sections.tasks(projectId)) {
      if (task.requestId !== null) {
        byRequest.set(task.requestId, [...(byRequest.get(task.requestId) ?? []), task]);
        requestOf.set(task.id, task.requestId);
      }
    }
    if (this.projectId() !== projectId) {
      return;
    }
    this.tasksByRequest.set(new Map([...byRequest].map(([id, tasks]) => [id, sortTasks(tasks)])));

    const items = await this.conversation.openItems([...requestOf.keys()]);
    const itemsByRequest = new Map<string, WaitingItem[]>();
    for (const item of items) {
      const id = requestOf.get(item.taskId);
      if (id !== undefined) {
        itemsByRequest.set(id, [...(itemsByRequest.get(id) ?? []), item]);
      }
    }
    if (this.projectId() !== projectId) {
      return;
    }
    this.openWith.set(
      new Map(
        [...itemsByRequest].flatMap(([id, list]) => {
          const label = openWithLabel(list);
          return label === null ? [] : [[id, label] as const];
        }),
      ),
    );
  }

  /** The request popup (issue #110): text, conversation and tasks. */
  protected open(id: string, event: Event): void {
    this.nav.open(id, event.currentTarget as HTMLElement);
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

  protected pending(request: RequestSummary): string | null {
    return questionsLabel(request.counts);
  }
}
