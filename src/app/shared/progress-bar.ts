import { Component, computed, input } from '@angular/core';

import type { GroupCounts } from '../data/requests.service';
import { GROUP_ORDER, barLabel, groupCount } from '../project/requests.model';

/**
 * The bar of a request or a section (issue #88): one segment per group, as wide as its tasks.
 * The counts come from the database; the bar only draws them. Read aloud as a sentence.
 */
@Component({
  selector: 'app-progress-bar',
  template: `
    <span class="bar" role="img" [attr.aria-label]="label()">
      @for (segment of segments(); track segment.group) {
        <span
          class="bar__segment"
          [class]="'bar__segment group--' + segment.group"
          [style.flex-grow]="segment.count"
        ></span>
      }
    </span>
  `,
  styles: `
    :host {
      display: block;
    }
    .bar {
      display: flex;
      height: 0.625rem;
      overflow: hidden;
      border-radius: 999px;
      background: var(--color-surface-muted);
    }
    .bar__segment {
      flex-basis: 0;
    }
    .group--done {
      background: var(--color-status-done);
    }
    .group--ready {
      background: var(--color-status-todo);
    }
    .group--needs_answer {
      background: var(--color-status-in-progress-text);
    }
    .group--blocked {
      background: var(--color-status-blocked);
    }
    .group--on_hold {
      background: var(--color-status-on-hold);
    }
  `,
})
export class ProgressBar {
  readonly counts = input.required<GroupCounts>();

  protected readonly segments = computed(() =>
    GROUP_ORDER.map((group) => ({ group, count: groupCount(this.counts(), group) })).filter(
      (s) => s.count > 0,
    ),
  );

  protected readonly label = computed(() => barLabel(this.counts()));
}
