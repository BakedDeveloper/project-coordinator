import { Component, computed, inject, input, output } from '@angular/core';
import { LucideChevronDown, LucideChevronRight, LucideExternalLink } from '@lucide/angular';

import { projectColor } from '../all-projects/all-projects.model';
import { ChannelIcon } from '../shared/channel-icon';
import { ProjectBadge } from '../shared/project-badge';
import { formatShortDate } from '../all-projects/all-projects.model';
import type { RequestSummary } from '../data/requests.service';
import { doneLabel } from '../project/requests.model';
import { ProgressBar } from '../shared/progress-bar';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { CHANNEL_LABELS } from '../shared/source-labels';
import { SourceRef } from '../shared/source-ref';
import type { TaskGroup } from './board.model';

/**
 * The heading of a group in a grouped column (issue #67): the project badge, the channel with
 * its icon or the specific source, and how many tasks it holds. It is a button that opens and
 * closes what is under it; deeper levels are indented.
 */
@Component({
  selector: 'app-group-header',
  imports: [
    ProjectBadge,
    ChannelIcon,
    ProgressBar,
    SourceRef,
    LucideChevronDown,
    LucideChevronRight,
    LucideExternalLink,
  ],
  templateUrl: './group-header.html',
  styleUrl: './group-header.css',
  host: { '[style.--depth]': 'group().depth', '[class.has-request]': '!!request()' },
})
export class GroupHeader {
  private readonly requestNav = inject(RequestDetailNav);

  readonly group = input.required<TaskGroup>();
  readonly expanded = input(false);
  readonly toggled = output<void>();
  /**
   * The request of a specific-source group (issue #88, sketch "Fonti A"): its title, channel,
   * person and date, and a bar with the progress of the whole request, from the database.
   */
  readonly request = input<RequestSummary | null>(null);

  protected readonly projectColor = projectColor;

  /** The request popup (issue #110), from the button next to the heading. */
  protected openRequest(id: string, event: Event): void {
    this.requestNav.open(id, event.currentTarget as HTMLElement);
  }
  protected readonly count = computed(() => `${this.group().tasks.length} task`);
  protected readonly here = computed(() => `${this.group().tasks.length} task qui`);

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

  protected readonly requestDone = computed(() => {
    const r = this.request();
    return r ? doneLabel(r.counts) : '';
  });
}
