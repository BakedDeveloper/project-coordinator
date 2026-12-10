import { Component, input } from '@angular/core';

import type { RequestSummary } from '../data/requests.service';
import { SourceRef } from '../shared/source-ref';

/**
 * What follows the pointer while a request heading is dragged (issue #136): its badge, its
 * title and how many of its tasks move with it.
 */
@Component({
  selector: 'app-request-drag-preview',
  imports: [SourceRef],
  template: `
    @if (request(); as r) {
      <app-source-ref [source]="r.number" [large]="true" /><span
        class="title"
        [textContent]="r.title"
      ></span>
    }
    <span class="count">{{ count() }}</span>
  `,
  styles: `
    :host {
      position: relative;
      display: flex;
      align-items: center;
      max-width: 18rem;
      padding: 0.625rem 0.875rem;
      border: 1px solid var(--color-accent);
      border-radius: 0.5rem;
      background: var(--color-surface);
      color: var(--color-text);
      box-shadow: 0 0.375rem 1.125rem var(--color-shadow);
      font-weight: 700;
    }
    .title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .count {
      position: absolute;
      top: -0.5rem;
      right: -0.5rem;
      min-width: 1.5rem;
      padding: 0 0.375rem;
      border-radius: 999px;
      background: var(--color-accent);
      color: var(--color-on-accent);
      line-height: 1.5rem;
      text-align: center;
    }
  `,
})
export class RequestDragPreview {
  readonly request = input<RequestSummary | null>(null);
  readonly count = input(0);
}
