import { Component, computed, input } from '@angular/core';
import { t } from '../i18n/i18n';

/**
 * The badge of a request and of a task within it (issue #128, canvas boards D2 and D3): a solid
 * «R», then the number on a light background, **R13** for request 13 and **R13.3** for its third
 * task. The task always carries its request number, so the same badge reads the same everywhere
 * and can be searched. Screen readers hear «Richiesta 13, task 3 di 10».
 *
 * It is plain text: where it opens the request, the parent wraps it in a button.
 *
 * Under the heading of its request (board, issue #130) the task keeps only its part, **.3**: the
 * «R13» is written right above it. Screen readers still hear the whole reference.
 */
@Component({
  selector: 'app-source-ref',
  template: `
    @if (number(); as n) {
      <span class="ref" [class.ref--large]="large()" aria-hidden="true">
        @if (short()) {
          <span class="ref__number ref__number--short">{{ n }}</span>
        } @else {
          <span class="ref__r">R</span><span class="ref__number">{{ n }}</span>
        }
      </span><span class="visually-hidden">{{ spoken() }}</span>
    }
  `,
  styles: `
    :host {
      display: inline;
    }
    .ref {
      display: inline-flex;
      align-items: stretch;
      box-sizing: border-box;
      height: 1.25em;
      margin-right: 0.4375rem;
      font-size: 0.75rem;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
      line-height: 1;
      vertical-align: middle;
      white-space: nowrap;
    }
    .ref--large {
      font-size: 0.875rem;
    }
    .ref__r,
    .ref__number {
      display: inline-flex;
      align-items: center;
    }
    .ref__r {
      padding: 0 0.25rem;
      border-radius: 0.3125rem 0 0 0.3125rem;
      background: var(--color-ref-line);
      color: var(--color-on-accent);
    }
    .ref__number {
      padding: 0 0.3125rem;
      border: 1.5px solid var(--color-ref-line);
      border-left: 0;
      border-radius: 0 0.3125rem 0.3125rem 0;
      background: var(--color-ref-surface);
      color: var(--color-ref-text);
    }
    .ref__number--short {
      border-left: 1.5px solid var(--color-ref-line);
      border-radius: 0.3125rem;
    }
    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
})
export class SourceRef {
  /** The number of the request in its project; null: no request, nothing shown. */
  readonly source = input<number | null>(null);
  /** The number of the task within the request; null: the badge of the request alone. */
  readonly position = input<number | null>(null);
  /** The highest number among the tasks of the request: the 10 of «task 3 di 10». */
  readonly last = input<number | null>(null);
  /** The size of titles (14 px) instead of cards (12 px). */
  readonly large = input(false);
  /** Under the heading of its request: «.3» instead of «R13.3» (issue #130). */
  readonly short = input(false);

  /** «13», «13.3», or «.3» when short; null without a request number. */
  protected readonly number = computed(() => {
    const source = this.source();
    if (source === null) {
      return null;
    }
    const position = this.position();
    if (position === null) {
      return String(source);
    }
    return this.short() ? `.${position}` : `${source}.${position}`;
  });

  /** «Richiesta 13, task 3 di 10: », read before the text it opens. */
  protected readonly spoken = computed(() => {
    const parts = [t('Richiesta {n}', { n: this.source() ?? '' })];
    const position = this.position();
    if (position !== null) {
      const last = this.last();
      parts.push(
        last === null
          ? t('task {n}', { n: position })
          : t('task {n} di {last}', { n: position, last }),
      );
    }
    return `${parts.join(', ')}: `;
  });
}
