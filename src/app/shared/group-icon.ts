import { Component, computed, input } from '@angular/core';

import type { ProgressGroup } from '../data/requests.service';

/** The mark inside the circle of each group, as in the status icons of the app. */
const MARKS: Readonly<Record<ProgressGroup, string>> = {
  done: 'M5.3 8.2l1.8 1.8 3.6-3.8',
  ready: '',
  needs_answer: 'M6.5 6.6a1.5 1.5 0 1 1 2.2 1.3c-.5.3-.7.6-.7 1.1 M8 10.8v.2',
  blocked: 'M5.7 7.7h4.6v3H5.7Z M6.7 7.7V6.6a1.3 1.3 0 0 1 2.6 0v1.1',
  on_hold: 'M6.6 5.7v4.6 M9.4 5.7v4.6',
};

/**
 * The icon of a progress group (issue #128): a circle in the group's colour with its mark, a
 * check for done, a question mark for waiting for an answer, a lock for blocked, a pause for on
 * hold, nothing for ready. It is decorative: the group is always said in words next to it.
 */
@Component({
  selector: 'app-group-icon',
  host: { '[attr.data-group]': 'group()', 'aria-hidden': 'true' },
  template: `<svg viewBox="0 0 16 16">
    <circle cx="8" cy="8" r="6.2" />
    @if (mark(); as d) {
      <path [attr.d]="d" />
    }
  </svg>`,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      width: 1rem;
      height: 1rem;
    }
    svg {
      width: 100%;
      height: 100%;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    :host([data-group='done']) {
      color: var(--color-status-done);
    }
    :host([data-group='ready']) {
      color: var(--color-status-todo);
    }
    :host([data-group='needs_answer']) {
      color: var(--color-status-in-progress-text);
    }
    :host([data-group='blocked']) {
      color: var(--color-status-blocked);
    }
    :host([data-group='on_hold']) {
      color: var(--color-status-on-hold);
    }
  `,
})
export class GroupIcon {
  readonly group = input.required<ProgressGroup>();

  protected readonly mark = computed(() => MARKS[this.group()]);
}
