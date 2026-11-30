import { Component, computed, input } from '@angular/core';
import {
  LucideDynamicIcon,
  LucideEllipsis,
  LucideMail,
  LucideMessageSquare,
  LucidePhone,
  LucideUser,
  LucideUsers,
} from '@lucide/angular';

import type { SourceChannel } from '../data/request-source';

const ICONS = {
  email: LucideMail,
  teams: LucideMessageSquare,
  call: LucidePhone,
  meeting: LucideUsers,
  in_person: LucideUser,
  other: LucideEllipsis,
} as const;

/** The icon of a request channel (issue #67). Decorative: the label is always next to it. */
@Component({
  selector: 'app-channel-icon',
  imports: [LucideDynamicIcon],
  template: `<svg [lucideIcon]="icon()" class="channel-icon" aria-hidden="true"></svg>`,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    .channel-icon {
      width: 1em;
      height: 1em;
    }
  `,
})
export class ChannelIcon {
  readonly channel = input.required<SourceChannel>();
  protected readonly icon = computed(() => ICONS[this.channel()]);
}
