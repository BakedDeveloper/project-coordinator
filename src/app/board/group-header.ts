import { Component, computed, inject, input, output, signal } from '@angular/core';
import { LucideChevronDown, LucideChevronRight, LucideExternalLink } from '@lucide/angular';

import { projectColor } from '../all-projects/all-projects.model';
import { ChannelIcon } from '../shared/channel-icon';
import { ProjectBadge } from '../shared/project-badge';
import { formatShortDate } from '../all-projects/all-projects.model';
import type { ProjectUpdate } from '../data/project-updates.service';
import { RequestsService, type RequestSummary, type RequestTask } from '../data/requests.service';
import { ProjectUpdatesNav } from '../project-updates/project-updates-nav';
import { agoText, isRecent } from '../project-updates/project-updates.model';
import { changedBy } from '../task-detail/task-detail.model';
import { sortTasks } from '../project/requests.model';
import { StatusCounters } from '../shared/status-counters';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { CHANNEL_LABELS } from '../shared/source-labels';
import { SourceRef } from '../shared/source-ref';
import type { TaskGroup } from './board.model';
import { TranslatePipe, plural } from '../i18n/i18n';

/**
 * The heading of a group in a grouped column (issue #67): the project badge, the channel with
 * its icon or the specific source, and how many tasks it holds. It is a button that opens and
 * closes what is under it; deeper levels are indented.
 */
@Component({
  selector: 'app-group-header',
  imports: [
    TranslatePipe,
    ProjectBadge,
    ChannelIcon,
    StatusCounters,
    SourceRef,
    LucideChevronDown,
    LucideChevronRight,
    LucideExternalLink,
  ],
  templateUrl: './group-header.html',
  styleUrl: './group-header.css',
  host: {
    '[style.--depth]': 'group().depth',
    '[class.has-request]': '!!request()',
    '[class.has-update]': '!!updated()',
  },
})
export class GroupHeader {
  private readonly requestNav = inject(RequestDetailNav);
  private readonly updatesNav = inject(ProjectUpdatesNav);
  private readonly requests = inject(RequestsService);

  readonly group = input.required<TaskGroup>();
  readonly expanded = input(false);
  readonly toggled = output<void>();
  /**
   * The request of a specific-source group (issue #88, sketch "Fonti A"): its title, channel,
   * person and date, and a bar with the progress of the whole request, from the database.
   */
  readonly request = input<RequestSummary | null>(null);
  /**
   * The last update of the project by the Claude accounts (issue #115, sketch B): «↻ 2 ore fa»
   * next to a project heading, highlighted in the last 24 hours; a click opens the updates.
   */
  readonly update = input<ProjectUpdate | null>(null);

  protected readonly updated = computed(() => {
    const u = this.update();
    if (!u || !this.group().project) {
      return null;
    }
    const now = new Date();
    return {
      ago: agoText(u.endedAt, now),
      who: changedBy(u.source),
      recent: isRecent(u.endedAt, now),
    };
  });

  protected readonly projectColor = projectColor;

  /** The popup «Aggiornamenti del progetto» (issue #115), from the pill next to the heading. */
  protected openUpdates(event: Event): void {
    const project = this.group().project;
    if (project) {
      this.updatesNav.open(project.id, event.currentTarget as HTMLElement);
    }
  }

  /** The request popup (issue #110), from the button next to the heading. */
  protected openRequest(id: string, event: Event): void {
    this.requestNav.open(id, event.currentTarget as HTMLElement);
  }
  protected readonly count = computed(() =>
    plural(this.group().tasks.length, '1 task', '{n} task'),
  );
  protected readonly here = computed(() =>
    plural(this.group().tasks.length, '1 task qui', '{n} task qui'),
  );

  protected readonly requestMeta = computed(() => {
    const r = this.request();
    if (!r) {
      return '';
    }
    return [
      r.channel ? CHANNEL_LABELS[r.channel] : null,
      r.person,
      r.date ? formatShortDate(r.date) : null,
    ]
      .filter((part) => part !== null)
      .join(' · ');
  });

  /** Every task of the request, read the first time the pointer is over its counters. */
  protected readonly requestTasks = signal<RequestTask[] | null>(null);
  private loading = false;

  protected async loadTasks(): Promise<void> {
    const r = this.request();
    if (!r || this.loading) {
      return;
    }
    this.loading = true;
    try {
      this.requestTasks.set(sortTasks((await this.requests.detail(r.id)).tasks));
    } catch {
      // The counters stay as they are: no details in the console (CLAUDE.md, Sicurezza).
      this.loading = false;
    }
  }
}
