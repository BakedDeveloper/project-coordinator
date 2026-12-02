import { Component, computed, input } from '@angular/core';
import { t } from '../i18n/i18n';

/**
 * The reference of a specific source and of a task within it (issue #110, canvas board
 * «Riferimento fonte → task»): one object with two joined parts, `[💬3 | 8/10]`. The source
 * part is filled, with the speech bubble; the task part is outlined. Each place shows only
 * what its context does not already say: a source title only the source part, a task under
 * its source only the task part. Screen readers hear «Fonte 3, task 8 di 10».
 *
 * It is plain text: where it opens the request, the parent wraps it in a button.
 */
@Component({
  selector: 'app-source-ref',
  template: `
    @if (shown()) {
      <span class="ref" [class.ref--large]="large()" aria-hidden="true">
        @if (source() !== null) {
          <span class="ref__source">
            <svg class="ref__bubble" viewBox="0 0 24 22" aria-hidden="true">
              <path d="M3 3h18v12H9l-5 4v-4H3z" /></svg
            >{{ source() }}
          </span>
        }
        @if (task(); as t) {
          <span class="ref__task">{{ t }}</span>
        }
      </span>
      <span class="visually-hidden">{{ spoken() }}</span>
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
      overflow: hidden;
      border: 1.5px solid var(--color-ref-line);
      border-radius: 0.375rem;
      font-size: 0.75rem;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
      line-height: 1;
      vertical-align: middle;
      white-space: nowrap;
    }
    .ref--large {
      border-radius: 0.4375rem;
      font-size: 0.875rem;
    }
    .ref__source,
    .ref__task {
      display: inline-flex;
      align-items: center;
      gap: 0.1875rem;
      padding: 0 0.3125rem;
    }
    .ref__source {
      padding-left: 0.25rem;
      background: var(--color-ref-surface);
      color: var(--color-ref-text);
    }
    .ref__task {
      background: var(--color-surface);
      color: var(--color-text);
    }
    .ref__source + .ref__task {
      border-left: 1.5px solid var(--color-ref-line);
    }
    .ref__bubble {
      width: 0.6875rem;
      height: 0.625rem;
      fill: none;
      stroke: currentColor;
      stroke-width: 3;
      stroke-linejoin: round;
    }
    .ref--large .ref__bubble {
      width: 0.8125rem;
      height: 0.75rem;
      stroke-width: 2.8;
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
  /** The number of the source in its project; null: not shown. */
  readonly source = input<number | null>(null);
  /** The number of the task within the source; null: not shown. */
  readonly position = input<number | null>(null);
  /** The highest number among the tasks of the source: the 10 of "8/10". */
  readonly last = input<number | null>(null);
  /** The size of titles (14 px) instead of cards (12 px). */
  readonly large = input(false);

  protected readonly task = computed(() => {
    const position = this.position();
    if (position === null) {
      return null;
    }
    const last = this.last();
    return last === null ? String(position) : `${position}/${last}`;
  });
  protected readonly shown = computed(() => this.source() !== null || this.task() !== null);
  /** «Fonte 3, task 8 di 10: », read before the text it opens. */
  protected readonly spoken = computed(() => {
    const parts: string[] = [];
    if (this.source() !== null) {
      parts.push(t('Fonte {n}', { n: this.source() ?? '' }));
    }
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
