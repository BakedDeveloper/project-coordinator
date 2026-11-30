import { Component, computed, input, output } from '@angular/core';
import { LucideChevronDown, LucideChevronRight } from '@lucide/angular';

import { projectColor } from '../all-projects/all-projects.model';
import { ChannelIcon } from '../shared/channel-icon';
import { ProjectBadge } from '../shared/project-badge';
import type { TaskGroup } from './board.model';

/**
 * The heading of a group in a grouped column (issue #67): the project badge, the channel with
 * its icon or the specific source, and how many tasks it holds. It is a button that opens and
 * closes what is under it; deeper levels are indented.
 */
@Component({
  selector: 'app-group-header',
  imports: [ProjectBadge, ChannelIcon, LucideChevronDown, LucideChevronRight],
  templateUrl: './group-header.html',
  styleUrl: './group-header.css',
  host: { '[style.--depth]': 'group().depth' },
})
export class GroupHeader {
  readonly group = input.required<TaskGroup>();
  readonly expanded = input(false);
  readonly toggled = output<void>();

  protected readonly projectColor = projectColor;
  protected readonly count = computed(() => `${this.group().tasks.length} task`);
}
