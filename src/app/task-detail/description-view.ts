import { Component, computed, input, signal } from '@angular/core';

import { TranslatePipe, TranslatePluralPipe } from '../i18n/i18n';
import type { DescriptionParts } from './description.model';

/**
 * The description of a task in parts (issue #138, canvas board T1, variant B «In breve, poi
 * apri»): Cosa and Dove siamo on top, a chip with how many things are still to clarify and the
 * date of the last update; Cosa manca, Fonte e dettagli and the diary in closed sections; then
 * the last diary entry. It only reads: editing changes the whole text, in the detail.
 */
@Component({
  selector: 'app-description-view',
  imports: [TranslatePipe, TranslatePluralPipe],
  template: `
    @let p = parts();
    @if (p.intro) {
      <p class="text" [textContent]="p.intro"></p>
    }
    @if (p.what) {
      <h4 class="label">{{ 'Cosa' | t }}</h4>
      <p class="text text--strong" [textContent]="p.what"></p>
    }
    @if (p.where) {
      <h4 class="label">{{ 'Dove siamo' | t }}</h4>
      <p class="text" [textContent]="p.where"></p>
    }
    @if (p.missingItems.length > 0 || last()) {
      <p class="chips">
        @if (p.missingItems.length > 0) {
          <button type="button" class="chip chip--warn" (click)="missingOpen.set(true)">
            {{ p.missingItems.length | tp: '1 cosa da chiarire' : '{n} cose da chiarire' }}
          </button>
        }
        @if (last(); as l) {
          <span class="chip">{{ 'aggiornato {when}' | t: { when: l.when } }}</span>
        }
      </p>
    }
    @if (p.missing) {
      <details class="part" [open]="missingOpen()" (toggle)="toggled($event)">
        <summary>{{ 'Cosa manca' | t }} · {{ p.missingItems.length }}</summary>
        <ul class="list">
          @for (item of p.missingItems; track $index) {
            <li [textContent]="item"></li>
          }
        </ul>
      </details>
    }
    @if (p.source || p.details || p.others.length > 0) {
      <details class="part">
        <summary>{{ 'Fonte e dettagli' | t }}</summary>
        @if (p.source) {
          <h5 class="label">{{ 'Fonte' | t }}</h5>
          <p class="text" [textContent]="p.source"></p>
        }
        @if (p.details) {
          <h5 class="label">{{ 'Dettagli' | t }}</h5>
          <p class="text" [textContent]="p.details"></p>
        }
        @for (o of p.others; track $index) {
          <h5 class="label" [textContent]="o.label"></h5>
          <p class="text" [textContent]="o.text"></p>
        }
      </details>
    }
    @if (p.diary.length > 0) {
      <details class="part">
        <summary>{{ 'Diario' | t }} · {{ p.diary.length }}</summary>
        <ol class="list list--diary">
          @for (e of p.diary; track $index) {
            <li>
              <b class="when">{{ e.when }}</b>
              <span class="text" [textContent]="e.text"></span>
            </li>
          }
        </ol>
      </details>
    }
    @if (last(); as l) {
      <div class="last">
        <h4 class="label">{{ 'Ultimo aggiornamento · {when}' | t: { when: l.when } }}</h4>
        <p class="text" [textContent]="l.text"></p>
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .label {
      margin: 0.25rem 0 0;
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .text {
      margin: 0;
      line-height: 1.5;
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .text--strong {
      font-weight: 600;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
      margin: 0.25rem 0;
    }
    .chip {
      padding: 0.1875rem 0.625rem;
      border: 1px solid var(--color-border);
      border-radius: 999px;
      background: var(--color-surface-muted);
      color: var(--color-text);
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 700;
    }
    .chip--warn {
      border-color: var(--color-status-in-progress-text);
      color: var(--color-status-in-progress-text);
      cursor: pointer;
    }
    .part {
      border: 1px solid var(--color-border);
      border-radius: 0.5rem;
      padding: 0.5rem 0.75rem;
    }
    .part[open] {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
    }
    summary {
      font-weight: 700;
      cursor: pointer;
    }
    .list {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      margin: 0.25rem 0 0;
      padding-left: 1.25rem;
    }
    .list--diary {
      padding-left: 0;
      list-style: none;
    }
    .list--diary li {
      display: grid;
      grid-template-columns: 6.5rem minmax(0, 1fr);
      gap: 0.5rem;
    }
    .when {
      font-variant-numeric: tabular-nums;
    }
    .last {
      padding: 0.625rem 0.75rem;
      border-left: 3px solid var(--color-ref-line);
      border-radius: 0 0.5rem 0.5rem 0;
      background: var(--color-surface-muted);
    }
    @media (max-width: 30rem) {
      .list--diary li {
        grid-template-columns: minmax(0, 1fr);
        gap: 0;
      }
    }
  `,
})
export class DescriptionView {
  readonly parts = input.required<DescriptionParts>();

  /** The chip «N cose da chiarire» opens Cosa manca. */
  protected readonly missingOpen = signal(false);

  protected readonly last = computed(() => this.parts().diary[0] ?? null);

  protected toggled(event: Event): void {
    this.missingOpen.set((event.target as HTMLDetailsElement).open);
  }
}
